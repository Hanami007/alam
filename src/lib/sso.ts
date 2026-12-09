/**
 * MJU SSO (sso.mju.ac.th) สำหรับอาจารย์/บุคลากรเท่านั้น — แปลงมาจาก sso.php ที่อาจารย์ให้มา
 *
 * นักศึกษา/ศิษย์เก่าไม่ใช้ SSO: มหาวิทยาลัยลบบัญชี SSO ของนักศึกษาหลังจบการศึกษา ศิษย์เก่าจึงต้องมีบัญชี
 * ของเว็บเอง (สมัครสมาชิก + รหัสผ่าน) ไม่งั้นจบแล้วจะเข้าเว็บไม่ได้อีก
 *
 * ลำดับ:
 *   1. /api/auth/sso/login → redirect ไป signin.aspx?cid=<SSO_CLIENT_ID>
 *   2. อาจารย์ล็อกอินกับมหาวิทยาลัย → SSO redirect กลับมาที่ "URL ที่ลงทะเบียนไว้กับ clientID" พร้อม ?ac=<code>
 *      URL นั้นต้องเป็น https://<โดเมนเว็บ>/api/auth/sso/callback (ตั้งที่ระบบลงทะเบียน SSO ไม่ได้ส่งไปจากเรา)
 *   3. /api/auth/sso/callback แลก code ที่ token.aspx ได้ { personID | studentID, name, ... }
 *
 * ไม่อ่าน/เก็บ/log citizenID และ humanID ที่ SSO ส่งมา (ข้อมูลอ่อนไหวตาม PDPA ระบบไม่ได้ใช้)
 */

import { NextResponse } from 'next/server';

const SSO_BASE_URL = process.env.SSO_BASE_URL || 'https://sso.mju.ac.th';

/**
 * redirect ไปหน้าในเว็บเดียวกันด้วย path แบบ relative (Location: /feed)
 *
 * ห้ามใช้ new URL(path, req.url): บนเซิร์ฟเวอร์จริง Next.js (standalone) รันหลัง Cloudflare Tunnel
 * req.url ใน route handler จึงเป็น https://0.0.0.0:3000/... ไม่ใช่ https://alumni.csmju.com/...
 * (พบ 4 ธ.ค. 2569: SSO พาอาจารย์ไป 0.0.0.0:3000 ซึ่งเบราว์เซอร์เปิดไม่ได้) เบราว์เซอร์แปลง relative path
 * เทียบกับโดเมนที่ผู้ใช้เปิดอยู่เอง จึงถูกเสมอ — cookie ที่ตั้งผ่าน cookies() ยังติดไปกับ response นี้ตามปกติ
 */
export function redirectWithinSite(path: string): NextResponse {
  if (!path.startsWith('/') || path.startsWith('//')) throw new Error('redirectWithinSite: path ต้องขึ้นต้นด้วย / เดียว');
  return new NextResponse(null, { status: 307, headers: { Location: path } });
}
const TOKEN_TIMEOUT_MS = 10_000;

export function ssoClientId(): string | null {
  const id = process.env.SSO_CLIENT_ID?.trim();
  return id ? id : null;
}

export function ssoSigninUrl(clientId: string): string {
  return `${SSO_BASE_URL}/signin.aspx?cid=${encodeURIComponent(clientId)}`;
}

/**
 * ออกจาก SSO ของมหาวิทยาลัยด้วย (ไม่งั้นคนที่ใช้เครื่องต่อกดปุ่ม SSO แล้วเข้าบัญชีอาจารย์ได้ทันทีโดยไม่ต้องใส่รหัส)
 * SSO ส่งกลับมาที่ URL ที่ลงทะเบียนไว้กับ clientID (ตรวจแล้ว 4 ธ.ค. 2569: https://alumni.csmju.com/login)
 */
export function ssoSignoutUrl(clientId: string): string {
  return `${SSO_BASE_URL}/signout.aspx?cid=${encodeURIComponent(clientId)}`;
}

export interface SsoIdentity {
  /** รหัสบุคลากร (ตัวเลข) — มีเมื่อเป็นอาจารย์/บุคลากร */
  personId: string | null;
  /** รหัสนักศึกษา — ใช้แค่รู้ว่าเป็นนักศึกษา (ไม่รองรับการล็อกอินแบบนักศึกษา) */
  studentId: string | null;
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
      personId: numericOrNull(data.personID),
      studentId: numericOrNull(data.studentID),
      name: typeof data.name === 'string' ? data.name.trim().slice(0, 100) : '',
    };
    if (!identity.personId && !identity.studentId) return null;
    return identity;
  } catch (err) {
    console.error('[sso] token exchange error:', err instanceof Error ? err.message : err);
    return null;
  }
}
