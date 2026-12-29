import { feedDbService } from '@/modules/feed/services/feed.service';
import { publicErrorMessage } from '@/lib/api-error';
import { getCurrentUser } from '@/lib/auth';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อนส่งคำอวยพร' }, { status: 401 });
    }
    const body = await req.json().catch(() => null);
    const recipientId = Number(body?.recipientId);
    if (!Number.isInteger(recipientId) || recipientId <= 0) {
      return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
    }
    // ใช้ user.id จาก session เสมอ — ห้ามเชื่อ senderId ที่ client ส่งมา
    const result = await feedDbService.sendBirthdayWish(user.id, recipientId);
    return NextResponse.json({ success: true, ...result, pointsAwarded: result.alreadySent ? 0 : 1 });
  } catch (err: any) {
    // ข้อความภาษาไทยที่ service ตั้งใจ throw (อวยพรตัวเอง / วันนี้ไม่ใช่วันเกิด) = คำขอไม่ถูกต้อง ไม่ใช่ระบบพัง
    const userMessage = publicErrorMessage(err, '');
    if (userMessage) {
      return NextResponse.json({ error: userMessage }, { status: 400 });
    }
    console.error('Error sending birthday wish:', err);
    return NextResponse.json({ error: 'เกิดข้อผิดพลาดในการส่งคำอวยพร' }, { status: 500 });
  }
}
