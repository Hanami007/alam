import { cookies } from 'next/headers';
import { pool } from '@/lib/db';

/**
 * MJU SSO (sso.mju.ac.th) — แปลงมาจาก sso.php ที่อาจารย์ให้มา
 *
 * ลำดับ:
 *   1. /api/auth/sso/login → redirect ไป signin.aspx?cid=<SSO_CLIENT_ID>
 *   2. ผู้ใช้ล็อกอินกับมหาวิทยาลัย → SSO redirect กลับมาที่ "URL ที่ลงทะเบียนไว้กับ clientID" พร้อม ?ac=<code>
 *      URL นั้นต้องเป็น https://<โดเมนเว็บ>/api/auth/sso/callback (ตั้งที่ระบบลงทะเบียน SSO ไม่ได้ส่งไปจากเรา)
 *   3. /api/auth/sso/callback แลก code ที่ token.aspx ได้ { studentID | personID, name, pictureUrl, ... }
 *
 * ไม่อ่าน/เก็บ/log citizenID และ humanID ที่ SSO ส่งมา (ข้อมูลอ่อนไหวตาม PDPA ระบบไม่ได้ใช้)
 */

const SSO_BASE_URL = process.env.SSO_BASE_URL || 'https://sso.mju.ac.th';
const TOKEN_TIMEOUT_MS = 10_000;

export const SSO_PENDING_COOKIE = 'sso_pending';
const SSO_PENDING_MAX_AGE_SECONDS = 15 * 60;

export function ssoClientId(): string | null {
  const id = process.env.SSO_CLIENT_ID?.trim();
  return id ? id : null;
}

export function ssoSigninUrl(clientId: string): string {
  return `${SSO_BASE_URL}/signin.aspx?cid=${encodeURIComponent(clientId)}`;
}

export interface SsoIdentity {
  /** รหัสนักศึกษา (ตัวเลข) — มีเมื่อเป็นนักศึกษา */
  studentId: string | null;
  /** รหัสบุคลากร (ตัวเลข) — มีเมื่อเป็นอาจารย์/บุคลากร */
  personId: string | null;
  name: string;
}

function numericOrNull(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return /^\d{1,30}$/.test(s) ? s : null;
}

/** แลก code (?ac=) เป็นข้อมูลผู้ใช้ — คืน null ถ้า SSO ปฏิเสธ/ติดต่อไม่ได้ */
export async function exchangeSsoCode(clientId: string, code: string): Promise<SsoIdentity | null> {
  try {
    const res = await fetch(`${SSO_BASE_URL}/token.aspx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientID: clientId, code }),
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!res.ok) {
      console.error('[sso] token exchange failed: HTTP', res.status);
      return null;
    }
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data) return null;

    const identity: SsoIdentity = {
      studentId: numericOrNull(data.studentID),
      personId: numericOrNull(data.personID),
      name: typeof data.name === 'string' ? data.name.trim().slice(0, 100) : '',
    };
    if (!identity.studentId && !identity.personId) return null;
    return identity;
  } catch (err) {
    console.error('[sso] token exchange error:', err instanceof Error ? err.message : err);
    return null;
  }
}

// ─── นักศึกษาที่ยังไม่มีบัญชี: เก็บตัวตนที่ SSO ยืนยันแล้วไว้ให้หน้าสมัคร ──────────────────

export async function createSsoPending(studentId: string, name: string): Promise<void> {
  const token = crypto.randomUUID();
  await pool.query(`DELETE FROM sys_sso_pending WHERE expires_at < now()`);
  await pool.query(
    `INSERT INTO sys_sso_pending (token, student_id, name, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4))`,
    [token, studentId, name || null, SSO_PENDING_MAX_AGE_SECONDS]
  );
  const store = await cookies();
  store.set(SSO_PENDING_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SSO_PENDING_MAX_AGE_SECONDS,
  });
}

export interface SsoPending {
  token: string;
  studentId: string;
  name: string | null;
}

export async function readSsoPending(): Promise<SsoPending | null> {
  const store = await cookies();
  const token = store.get(SSO_PENDING_COOKIE)?.value;
  if (!token) return null;
  const { rows } = await pool.query(
    `SELECT token, student_id, name FROM sys_sso_pending WHERE token = $1 AND expires_at > now()`,
    [token]
  );
  if (rows.length === 0) return null;
  return { token: rows[0].token, studentId: rows[0].student_id, name: rows[0].name };
}

export async function clearSsoPending(token?: string): Promise<void> {
  if (token) await pool.query(`DELETE FROM sys_sso_pending WHERE token = $1`, [token]);
  const store = await cookies();
  store.delete(SSO_PENDING_COOKIE);
}
