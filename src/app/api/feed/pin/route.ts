import { feedDbService } from '@/modules/feed/services/feed.service';
import { targetFromBody } from '@/modules/feed/feed-target';
import { publicErrorMessage } from '@/lib/api-error';
import { getCurrentUser } from '@/lib/auth';
import { NextResponse } from 'next/server';

/** POST /api/feed/pin { postId | pollId, pinned } — แอดมินปักหมุด/เลิกปักหมุดโพสต์หรือโพลในฟีด */
export async function POST(req: Request) {
  try {
    // ตรวจสิทธิ์จาก session เท่านั้น (เหมือน /api/feed/delete)
    const user = await getCurrentUser();
    if (!user || user.role !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'เฉพาะผู้ดูแลระบบเท่านั้นที่ปักหมุดโพสต์ได้' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { pinned } = body;
    const target = targetFromBody(body);
    if (!target || typeof pinned !== 'boolean') {
      return NextResponse.json({ success: false, error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
    }

    const updated = await feedDbService.setPinned(target, pinned, user.id);
    if (!updated) {
      return NextResponse.json({ success: false, error: 'ไม่พบโพสต์นี้ในฟีด' }, { status: 404 });
    }
    return NextResponse.json({ success: true, pinned });
  } catch (err: any) {
    console.error('[API /api/feed/pin] Error:', err);
    return NextResponse.json({ success: false, error: publicErrorMessage(err) }, { status: 500 });
  }
}
