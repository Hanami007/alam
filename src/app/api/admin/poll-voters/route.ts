import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { feedDbService } from '@/modules/feed/services/feed.service';
import { NextResponse } from 'next/server';

/**
 * GET /api/admin/poll-voters?pollId= — ใครโหวตข้อไหนในโพล (แอดมินเท่านั้น)
 * สมาชิกทั่วไปเห็นแค่ยอดรวม — ห้ามเปิด route นี้ให้ role อื่น
 */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  const pollId = Number(new URL(req.url).searchParams.get('pollId'));
  if (!Number.isInteger(pollId) || pollId <= 0) {
    return NextResponse.json({ success: false, error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
  }

  try {
    const result = await feedDbService.listPollVoters(pollId);
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: publicErrorMessage(err) }, { status: 500 });
  }
}
