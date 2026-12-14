import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { adminStatsService } from '@/modules/admin/services/stats.service';
import { buildStatsWorkbook } from '@/modules/admin/services/stats-export';
import { researchService } from '@/modules/research/services/research.service';
import { NextResponse } from 'next/server';

/**
 * GET /api/admin/stats/export?hideNames=1 — รายงานสถิติระบบเป็นไฟล์ Excel (แอดมินเท่านั้น)
 * hideNames: แผ่นแต้มสะสม/ข้อมูลดิบ แสดงรหัสผู้ใช้แทนชื่อจริง (รหัสเดียวกับไฟล์ข้อมูลวิจัย)
 */
export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const hideNames = new URL(req.url).searchParams.get('hideNames') === '1';
    const stats = await adminStatsService.getStats();
    const code = hideNames ? await researchService.pseudonymizer(stats.topContributors.map((c) => c.id)) : null;
    const buffer = await buildStatsWorkbook(stats, { hideNames, codeFor: code ? (id) => code(id) : undefined });
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date(stats.generatedAt));
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="alumni-stats-${day}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[API /api/admin/stats/export] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'ส่งออกรายงานไม่สำเร็จ') }, { status: 500 });
  }
}
