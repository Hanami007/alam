import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { createSession, SESSION_MAX_AGE_SECONDS } from '@/lib/auth';
import { pool } from '@/lib/db';
import { FIELD_LIMITS } from '@/lib/field-limits';
import { exchangeSsoCode, ssoClientId } from '@/lib/sso';
import { notificationDbService } from '@/modules/notifications/services/notification.service';

/**
 * GET /api/auth/sso/callback?ac=<code> — MJU SSO ส่งผู้ใช้กลับมาที่นี่หลังล็อกอินสำเร็จ
 * (URL นี้ต้องลงทะเบียนไว้กับ SSO_CLIENT_ID ที่ระบบลงทะเบียน SSO ของมหาวิทยาลัย)
 *
 * ใช้ได้เฉพาะอาจารย์/บุคลากร (SSO ส่ง personID มา):
 *   - ครั้งแรกสร้างบัญชี role 'teacher' สถานะ pending ให้แอดมินอนุมัติ (SSO ยืนยันว่าเป็นบุคลากร ม.แม่โจ้
 *     แต่ไม่ได้บอกว่าสังกัดสาขาไหน จึงให้แอดมินเป็นคนตัดสิน) อนุมัติแล้วล็อกอินผ่าน SSO ได้ทันที
 *
 * นักศึกษา (studentID อย่างเดียว) ไม่รองรับ: มหาวิทยาลัยลบบัญชี SSO หลังจบการศึกษา ให้สมัครสมาชิกของเว็บแทน
 */
export async function GET(req: NextRequest) {
  const to = (path: string) => NextResponse.redirect(new URL(path, req.url));

  const clientId = ssoClientId();
  if (!clientId) return to('/login?sso_error=not_configured');

  const code = req.nextUrl.searchParams.get('ac');
  if (!code || code.length > 512) return to('/login?sso_error=failed');

  const identity = await exchangeSsoCode(clientId, code);
  if (!identity) return to('/login?sso_error=failed');
  if (!identity.personId) return to('/login?sso_error=students_use_password');

  try {
    const { rows } = await pool.query(`SELECT id, status FROM ms_users WHERE sso_person_id = $1`, [
      identity.personId,
    ]);

    if (rows.length === 0) {
      const name = (identity.name || 'อาจารย์').slice(0, FIELD_LIMITS.name);
      const { rows: created } = await pool.query(
        `INSERT INTO ms_users (name, role, status, student_status, sso_person_id)
         VALUES ($1, 'teacher', 'pending', 'alumni', $2)
         RETURNING id`,
        [name, identity.personId]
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

    const sessionId = await createSession(user.id);
    (await cookies()).set('session_id', sessionId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return to('/feed');
  } catch (err) {
    console.error('[API /api/auth/sso/callback] Error:', err);
    return to('/login?sso_error=failed');
  }
}
