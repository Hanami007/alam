import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { adminDbService, type DualRoleExpected } from '@/modules/admin/services/admin.service';
import { NextRequest, NextResponse } from 'next/server';

/**
 * คำขอบทบาทที่สอง (อาจารย์/บุคลากร · ศิษย์เก่า) — แอดมินเท่านั้น
 *   GET    → PendingDualRole[] (คำขอที่รอยืนยัน)
 *   PATCH  { userId, decision: 'approved' | 'rejected', expected: { staffPosition, pendingStudentId } } → { success }
 *          expected = ค่าที่แอดมินเห็นในคิว (สมาชิกแก้คำขอหลังจากนั้น = 400 ให้โหลดใหม่)
 *   DELETE ?userId=N → ถอนบทบาทที่สองที่ยืนยันแล้ว → { success }
 */

/** string | null เท่านั้น — ขาด key หรือเป็นชนิดอื่น = คำขอไม่สมบูรณ์ */
function readExpected(value: unknown): DualRoleExpected | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const ok = (x: unknown) => x === null || typeof x === 'string';
  if (!('staffPosition' in v) || !('pendingStudentId' in v) || !ok(v.staffPosition) || !ok(v.pendingStudentId)) {
    return null;
  }
  return { staffPosition: v.staffPosition as string | null, pendingStudentId: v.pendingStudentId as string | null };
}
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json(await adminDbService.getPendingDualRoles());
  } catch (err) {
    console.error('[API /api/admin/dual-roles] GET Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'โหลดคำขอบทบาทที่สองไม่สำเร็จ') }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const body = await request.json().catch(() => ({}));
    const userId = Number(body?.userId);
    const decision = body?.decision;
    if (!Number.isInteger(userId) || userId <= 0) {
      return NextResponse.json({ error: 'ไม่พบรหัสสมาชิก' }, { status: 400 });
    }
    if (decision !== 'approved' && decision !== 'rejected') {
      return NextResponse.json({ error: 'ผลการตัดสินไม่ถูกต้อง' }, { status: 400 });
    }
    const expected = readExpected(body?.expected);
    if (!expected) {
      return NextResponse.json(
        { error: 'ไม่พบข้อมูลคำขอที่คุณตรวจ — โหลดรายการใหม่แล้วลองอีกครั้ง' },
        { status: 400 }
      );
    }

    const result = await adminDbService.decideDualRole(userId, decision === 'approved', user.id, expected);
    if (!result.success) {
      return NextResponse.json({ error: result.error || 'บันทึกผลไม่สำเร็จ' }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[API /api/admin/dual-roles] PATCH Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'บันทึกผลไม่สำเร็จ') }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
    if (user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const raw = request.nextUrl.searchParams.get('userId') ?? '';
    const userId = /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return NextResponse.json({ error: 'ไม่พบรหัสสมาชิก' }, { status: 400 });
    }

    const result = await adminDbService.revokeDualRole(user.id, userId);
    if (!result.success) {
      return NextResponse.json({ error: result.error || 'ถอนบทบาทที่สองไม่สำเร็จ' }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[API /api/admin/dual-roles] DELETE Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'ถอนบทบาทที่สองไม่สำเร็จ') }, { status: 500 });
  }
}
