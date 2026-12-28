import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { memberDetailService } from '@/modules/admin/services/member-detail.service';
import { NextRequest, NextResponse } from 'next/server';

/**
 * GET /api/admin/users/detail?id= — ข้อมูลสมาชิกแบบละเอียด (แอดมินเท่านั้น)
 * ทุกฟิลด์ที่ไม่ใช่ความลับ + กิจกรรม + แต้มล่าสุด + ประวัติระบบล่าสุด — ไม่มีรหัสผ่าน/session
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const id = Number(request.nextUrl.searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'ไม่พบรหัสสมาชิก' }, { status: 400 });
  }
  try {
    const detail = await memberDetailService.getDetail(id);
    if (!detail) return NextResponse.json({ error: 'ไม่พบสมาชิกนี้' }, { status: 404 });
    return NextResponse.json({ success: true, member: detail });
  } catch (err) {
    console.error('[API /api/admin/users/detail] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'โหลดข้อมูลสมาชิกไม่สำเร็จ') }, { status: 500 });
  }
}
