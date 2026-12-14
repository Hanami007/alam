import { getCurrentUser } from '@/lib/auth';
import { researchService } from '@/modules/research/services/research.service';
import { NextResponse } from 'next/server';

/**
 * POST /api/events/visit — บันทึก "เข้าใช้ระบบ" ทุกครั้งที่เปิดระบบ (ResearchTracker ใน AppShell เรียก)
 * เปิดซ้ำภายใน 30 นาทีนับครั้งเดียว
 */
export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return NextResponse.json({ logged: await researchService.logVisit(user.id) });
  } catch (err) {
    console.error('[API /api/events/visit] Error:', err);
    return NextResponse.json({ error: 'บันทึกไม่สำเร็จ' }, { status: 500 });
  }
}
