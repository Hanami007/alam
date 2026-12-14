import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { normalizeRange, researchService } from '@/modules/research/services/research.service';
import { buildResearchWorkbook } from '@/modules/research/services/research-export';
import { NextResponse } from 'next/server';

/**
 * GET /api/admin/research/export?from=YYYY-MM-DD&to=YYYY-MM-DD — ไฟล์ Excel ข้อมูลวิจัยแบบไม่ระบุตัวตน
 * แอดมินเท่านั้น · บันทึกประวัติการส่งออกทุกครั้ง (export_research_data)
 */
export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const url = new URL(req.url);
    const { from, to } = normalizeRange(url.searchParams.get('from'), url.searchParams.get('to'));
    const { buffer, eventCount } = await buildResearchWorkbook(from, to);
    await researchService.logExport(user.id, from, to, eventCount);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="research-data_${from}_${to}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[API /api/admin/research/export] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'ส่งออกข้อมูลไม่สำเร็จ') }, { status: 500 });
  }
}
