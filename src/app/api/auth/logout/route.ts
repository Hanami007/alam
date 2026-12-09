import { deleteSession, getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { ssoClientId, ssoSignoutUrl } from '@/lib/sso';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export async function POST() {
  try {
    const cookieStore = await cookies();
    const sessionId = cookieStore.get('session_id')?.value;

    // อาจารย์เข้าผ่าน MJU SSO → ต้องออกจาก SSO ของมหาวิทยาลัยด้วย (หน้าเว็บพาไปที่ redirectTo)
    const user = sessionId ? await getCurrentUser().catch(() => null) : null;
    const clientId = ssoClientId();
    const redirectTo = user?.role === 'teacher' && clientId ? ssoSignoutUrl(clientId) : null;

    if (sessionId) {
      await deleteSession(sessionId);
    }

    cookieStore.delete('session_id');

    return NextResponse.json({ success: true, message: 'ออกจากระบบสำเร็จ', redirectTo });
  } catch (err: any) {
    console.error('Logout error:', err);
    return NextResponse.json({ error: publicErrorMessage(err) }, { status: 500 });
  }
}
