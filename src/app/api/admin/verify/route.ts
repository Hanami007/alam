import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { adminDbService } from '@/modules/admin/services/admin.service';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { userId, decision, remark } = await req.json();
    if (!userId || !['approved', 'rejected'].includes(decision)) {
      return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วนหรือไม่ถูกต้อง' }, { status: 400 });
    }

    // ปฏิเสธ = ลบบัญชีผู้สมัคร (adminDbService.rejectApplicant) — ลบไม่ได้ เช่น อนุมัติไปแล้ว ตอบ 409
    if (decision === 'rejected') {
      const rejected = await adminDbService.rejectApplicant(Number(userId), user.id, remark);
      if (!rejected.success) return NextResponse.json({ error: rejected.error }, { status: 409 });
      return NextResponse.json({ success: true, result: { id: Number(userId), deleted: true } });
    }

    const result = await adminDbService.decideUserVerification(Number(userId), user.id, decision, remark);
    return NextResponse.json({ success: true, result });
  } catch (err: any) {
    console.error('[API /api/admin/verify] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'Error processing verification') }, { status: 500 });
  }
}
