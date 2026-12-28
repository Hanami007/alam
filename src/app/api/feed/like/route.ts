import { feedDbService } from '@/modules/feed/services/feed.service';
import { targetFromBody } from '@/modules/feed/feed-target';
import { publicErrorMessage } from '@/lib/api-error';
import { getCurrentUser } from '@/lib/auth';
import { NextResponse } from 'next/server';

/** รายชื่อคนที่ส่งความรักโพสต์/โพล — GET ?postId=… หรือ ?pollId=… (เฉพาะสมาชิกที่ล็อกอิน) */
export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 401 });
    }
    const sp = new URL(req.url).searchParams;
    const target = targetFromBody({ postId: sp.get('postId'), pollId: sp.get('pollId') });
    if (!target) {
      return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
    }
    const result = await feedDbService.getLikers(target);
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    // ข้อความภาษาไทยที่ service ตั้งใจ throw (เช่น ไม่พบโพสต์) = 404, นอกนั้น 500
    const message = publicErrorMessage(err);
    const expected = err instanceof Error && message === err.message;
    if (!expected) console.error('[feed/like GET]', err);
    return NextResponse.json({ error: message }, { status: expected ? 404 : 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อนกดถูกใจ' }, { status: 401 });
    }
    const target = targetFromBody(await req.json()); // { postId } หรือ { pollId }
    if (!target) {
      return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
    }
    // ใช้ user.id จาก session เสมอ — ห้ามเชื่อ userId ที่ client ส่งมา (กันกดถูกใจแทนคนอื่น)
    const result = await feedDbService.toggleLike(target, user.id);
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    return NextResponse.json({ error: publicErrorMessage(err) }, { status: 500 });
  }
}
