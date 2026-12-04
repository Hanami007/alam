import { NextResponse } from 'next/server';
import { redirectWithinSite, ssoClientId, ssoSigninUrl } from '@/lib/sso';

/** GET /api/auth/sso/login — ปุ่ม "อาจารย์ เข้าสู่ระบบด้วย MJU SSO" ส่งมาที่นี่ แล้ว redirect ไปหน้าล็อกอินของมหาวิทยาลัย */
export async function GET() {
  const clientId = ssoClientId();
  if (!clientId) return redirectWithinSite('/login?sso_error=not_configured');
  return NextResponse.redirect(ssoSigninUrl(clientId));
}
