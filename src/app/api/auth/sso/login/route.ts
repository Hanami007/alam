import { NextRequest, NextResponse } from 'next/server';
import { ssoClientId, ssoSigninUrl } from '@/lib/sso';

/** GET /api/auth/sso/login — ปุ่ม "เข้าสู่ระบบด้วย MJU SSO" ส่งมาที่นี่ แล้ว redirect ไปหน้าล็อกอินของมหาวิทยาลัย */
export async function GET(req: NextRequest) {
  const clientId = ssoClientId();
  if (!clientId) {
    return NextResponse.redirect(new URL('/login?sso_error=not_configured', req.url));
  }
  return NextResponse.redirect(ssoSigninUrl(clientId));
}
