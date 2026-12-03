import { NextResponse } from 'next/server';
import { readSsoPending } from '@/lib/sso';

/**
 * GET /api/auth/sso/pending — หน้าสมัครถามว่ามีตัวตนจาก MJU SSO รออยู่ไหม (หลัง /api/auth/sso/callback
 * ส่งมาที่ /register?sso=1) ถ้ามี ใช้กรอกรหัสนักศึกษา/ชื่อให้ล่วงหน้า และล็อกรหัสไม่ให้แก้
 * อ่านจาก cookie httpOnly ของผู้ใช้เองเท่านั้น จึงไม่เปิดเผยข้อมูลของคนอื่น
 */
export async function GET() {
  try {
    const pending = await readSsoPending();
    if (!pending) return NextResponse.json({ pending: null });
    return NextResponse.json({ pending: { studentId: pending.studentId, name: pending.name } });
  } catch (err) {
    console.error('[API /api/auth/sso/pending] Error:', err);
    return NextResponse.json({ pending: null });
  }
}
