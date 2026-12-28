import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { dualRoleService } from '@/modules/profile/services/dual-role.service';
import { NextResponse } from 'next/server';

/**
 * บทบาทที่สองของตัวเอง (หน้าโปรไฟล์) — ใช้ user.id จาก session เสมอ ห้ามเชื่อ id ที่ client ส่งมา
 *   POST   { staffPosition?: 'teacher' | 'staff', studentId?: string } → { success, state }
 *   DELETE → ศิษย์เก่า: ถอนคำขอ/เอาป้ายออก · อาจารย์: ยกเลิกคำขอผูกรหัสที่รออยู่ → { success, state }
 * กติกาดู src/modules/profile/services/dual-role.service.ts
 */

/** ข้อความภาษาไทยที่ service ตั้งใจ throw = 400 · ที่เหลือ (DB/บั๊ก) publicErrorMessage ซ่อนรายละเอียด = 500 */
function errorResponse(err: unknown, fallback: string) {
  const message = publicErrorMessage(err, fallback);
  const isValidationError = err instanceof Error && message === err.message;
  return NextResponse.json({ error: message }, { status: isValidationError ? 400 : 500 });
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const state = await dualRoleService.request(user.id, {
      staffPosition: body?.staffPosition,
      studentId: body?.studentId,
    });
    return NextResponse.json({ success: true, state });
  } catch (err) {
    console.error('[API POST /api/user/dual-role] Error:', err);
    return errorResponse(err, 'บันทึกคำขอไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
  }
}

export async function DELETE() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
    const state = await dualRoleService.cancel(user.id);
    return NextResponse.json({ success: true, state });
  } catch (err) {
    console.error('[API DELETE /api/user/dual-role] Error:', err);
    return errorResponse(err, 'ยกเลิกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
  }
}
