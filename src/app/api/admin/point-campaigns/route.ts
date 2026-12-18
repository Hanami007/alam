import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { parseCampaignInput, pointCampaignService } from '@/modules/admin/services/point-campaign.service';

/**
 * แจกแต้มให้สมาชิก (รอบแจก) — แอดมินเท่านั้น
 * GET   → รายการรอบแจก + จำนวนสมาชิกที่จะได้ทันทีถ้าสร้างรอบใหม่
 * POST  { title, message, points, endsAt } → สร้างรอบและแจกทันที
 * PATCH { id, action: 'cancel' } → หยุดรอบแจก
 */

async function requireAdmin() {
  const user = await getCurrentUser();
  return user && user.role === 'admin' ? user : null;
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const [campaigns, eligibleNow] = await Promise.all([pointCampaignService.list(), pointCampaignService.eligibleNow()]);
    return NextResponse.json({ success: true, campaigns, eligibleNow });
  } catch (err) {
    console.error('[API /api/admin/point-campaigns GET]', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'โหลดรอบแจกแต้มไม่สำเร็จ') }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const parsed = parseCampaignInput(await req.json().catch(() => null));
    if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const result = await pointCampaignService.create(parsed.input, admin.id);
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error('[API /api/admin/point-campaigns POST]', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'แจกแต้มไม่สำเร็จ') }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const body = await req.json().catch(() => null);
    const id = Number(body?.id);
    if (!Number.isInteger(id) || body?.action !== 'cancel') {
      return NextResponse.json({ error: 'คำขอไม่ถูกต้อง' }, { status: 400 });
    }
    const ok = await pointCampaignService.cancel(id, admin.id);
    if (!ok) return NextResponse.json({ error: 'รอบนี้หยุดหรือสิ้นสุดไปแล้ว' }, { status: 409 });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[API /api/admin/point-campaigns PATCH]', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'หยุดรอบแจกไม่สำเร็จ') }, { status: 500 });
  }
}
