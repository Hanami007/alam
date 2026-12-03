import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { createSession, SESSION_MAX_AGE_SECONDS } from '@/lib/auth';
import { pool } from '@/lib/db';
import { FIELD_LIMITS } from '@/lib/field-limits';
import { createSsoPending, exchangeSsoCode, ssoClientId } from '@/lib/sso';
import { parseStudentId } from '@/lib/student-id';
import { notificationDbService } from '@/modules/notifications/services/notification.service';

/**
 * GET /api/auth/sso/callback?ac=<code> — MJU SSO ส่งผู้ใช้กลับมาที่นี่หลังล็อกอินสำเร็จ
 * (URL นี้ต้องลงทะเบียนไว้กับ SSO_CLIENT_ID ที่ระบบลงทะเบียน SSO ของมหาวิทยาลัย)
 *
 * นักศึกษา (studentID):
 *   - มีบัญชีแล้ว (จับคู่ด้วยรหัสนักศึกษา) → เข้าสู่ระบบ / บัญชีที่รอยืนยันตัวตนถือว่ายืนยันแล้ว (มหาวิทยาลัยยืนยันให้)
 *   - ยังไม่มีบัญชี → ไปหน้าสมัคร กรอกรหัส/ชื่อให้ล่วงหน้า และอนุมัติทันทีเมื่อสมัครเสร็จ (ดู /api/auth/register)
 * อาจารย์/บุคลากร (personID ไม่มี studentID):
 *   - ครั้งแรกสร้างบัญชี role 'teacher' สถานะ pending ให้แอดมินอนุมัติ (SSO ยืนยันว่าเป็นบุคลากร ม.แม่โจ้
 *     แต่ไม่ได้บอกว่าสังกัดสาขาไหน จึงให้แอดมินเป็นคนตัดสิน) อนุมัติแล้วล็อกอินผ่าน SSO ได้เลย
 */
export async function GET(req: NextRequest) {
  const to = (path: string) => NextResponse.redirect(new URL(path, req.url));

  const clientId = ssoClientId();
  if (!clientId) return to('/login?sso_error=not_configured');

  const code = req.nextUrl.searchParams.get('ac');
  if (!code || code.length > 512) return to('/login?sso_error=failed');

  const identity = await exchangeSsoCode(clientId, code);
  if (!identity) return to('/login?sso_error=failed');

  try {
    if (identity.studentId) {
      const { rows } = await pool.query(`SELECT id, status FROM ms_users WHERE student_id = $1`, [identity.studentId]);

      if (rows.length === 0) {
        if (!parseStudentId(identity.studentId)) return to('/login?sso_error=unsupported_id');
        await createSsoPending(identity.studentId, identity.name);
        return to('/register?sso=1');
      }

      const user = rows[0];
      if (user.status === 'rejected') return to('/login?sso_error=rejected');
      if (user.status === 'pending') {
        await pool.query(
          `UPDATE ms_users SET status = 'approved', updated_at = now() WHERE id = $1 AND status = 'pending'`,
          [user.id]
        );
        await auditSsoVerified(user.id, 'student');
      }
      await startSession(user.id);
      return to('/feed');
    }

    // ─── อาจารย์/บุคลากร ────────────────────────────────────────────
    const personId = identity.personId!;
    const { rows } = await pool.query(`SELECT id, status FROM ms_users WHERE sso_person_id = $1`, [personId]);

    if (rows.length === 0) {
      const name = (identity.name || 'อาจารย์').slice(0, FIELD_LIMITS.name);
      const { rows: created } = await pool.query(
        `INSERT INTO ms_users (name, role, status, student_status, sso_person_id)
         VALUES ($1, 'teacher', 'pending', 'alumni', $2)
         RETURNING id`,
        [name, personId]
      );
      try {
        await notificationDbService.notifyAdminNewRegistration(created[0].id, name, 'อาจารย์ (MJU SSO)');
      } catch (e) {
        console.error('[sso] notify admin failed:', e);
      }
      return to('/login?sso=teacher_pending');
    }

    const user = rows[0];
    if (user.status === 'pending') return to('/login?sso=teacher_pending');
    if (user.status === 'rejected') return to('/login?sso_error=rejected');
    await startSession(user.id);
    return to('/feed');
  } catch (err) {
    console.error('[API /api/auth/sso/callback] Error:', err);
    return to('/login?sso_error=failed');
  }
}

async function startSession(userId: number) {
  const sessionId = await createSession(userId);
  const store = await cookies();
  store.set('session_id', sessionId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

async function auditSsoVerified(userId: number, kind: 'student') {
  try {
    await pool.query(
      `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
       VALUES ($1, 'sso_verified', 'user', $1, $2)`,
      [userId, JSON.stringify({ via: 'mju_sso', kind })]
    );
  } catch (e) {
    console.error('[sso] audit log failed:', e);
  }
}
