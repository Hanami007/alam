import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { weeklyTopService } from '@/modules/feed/services/weekly-top.service';
import { NextResponse } from 'next/server';

/**
 * GET /api/feed/weekly-top — อันดับโพสต์ยอดนิยมสัปดาห์นี้ (สด) + ผู้ชนะสัปดาห์ที่แล้ว + สิทธิ์โบนัสโพสต์แรกของผู้ใช้
 * คำขอแรกหลังสิ้นสัปดาห์จะปิดรอบเก่าและแจกแต้ม (weekly-top.service — เว็บไม่มี cron)
 */
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
    return NextResponse.json(await weeklyTopService.getBoard({ id: user.id, role: user.role }));
  } catch (err) {
    console.error('[API /api/feed/weekly-top] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'ไม่สามารถโหลดอันดับประจำสัปดาห์ได้') }, { status: 500 });
  }
}
