import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { researchService } from '@/modules/research/services/research.service';
import { NextResponse } from 'next/server';

/** GET /api/admin/research?from=YYYY-MM-DD&to=YYYY-MM-DD — เช็กความพร้อม + ยอดรายวัน (แอดมินเท่านั้น) */
export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const url = new URL(req.url);
    return NextResponse.json(await researchService.getOverview(url.searchParams.get('from'), url.searchParams.get('to')));
  } catch (err) {
    console.error('[API /api/admin/research] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'โหลดข้อมูลวิจัยไม่สำเร็จ') }, { status: 500 });
  }
}
