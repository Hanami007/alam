import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { memberDetailService } from '@/modules/admin/services/member-detail.service';
import { buildMembersWorkbook } from '@/modules/admin/services/member-export';
import { NextRequest, NextResponse } from 'next/server';

/** กันคำขอใหญ่ผิดปกติ (สมาชิกทั้งระบบยังห่างจากเลขนี้มาก) */
const MAX_IDS = 20000;

/**
 * POST /api/admin/users/export  body: { ids: number[] } — รายชื่อสมาชิกเป็น Excel (แอดมินเท่านั้น)
 * ids = รายชื่อที่กรอง/เรียงอยู่บนจอ (ไฟล์เรียงตามลำดับนี้) · แทนการดาวน์โหลด CSV เดิม
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  const raw: unknown[] = Array.isArray(body?.ids) ? body.ids : [];
  const ids = [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (ids.length === 0) {
    return NextResponse.json({ error: 'ไม่มีรายชื่อให้ส่งออก' }, { status: 400 });
  }
  if (ids.length > MAX_IDS) {
    return NextResponse.json({ error: 'รายชื่อมากเกินไป' }, { status: 400 });
  }

  try {
    const details = await memberDetailService.getDetails(ids);
    const ordered = ids.map((id) => details.get(id)).filter((m) => m !== undefined);
    const now = new Date();
    const buffer = await buildMembersWorkbook(ordered, { exportedBy: user.name, exportedAt: now });
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(now);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="members-${day}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[API /api/admin/users/export] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'ส่งออก Excel ไม่สำเร็จ') }, { status: 500 });
  }
}
