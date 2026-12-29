import { adminDbService } from '@/modules/admin/services/admin.service';
import { hofDbService } from '@/modules/hall-of-fame/services/hof.service';
import { feedDbService } from '@/modules/feed/services/feed.service';
import { getCurrentUser } from '@/lib/auth';
import { NextResponse } from 'next/server';

/** GET /api/wall-widgets — ข้อมูลสาธารณะสำหรับวิดเจ็ตหน้าวอลล์ (เซียมซี/วันเกิด/อันดับกิจกรรม) */
export async function GET() {
  try {
    // แยก Promise.allSettled แทน Promise.all — ถ้าคอลัมน์/ตารางใดยังไม่มี (เช่น migration
    // ที่เพิ่งเพิ่มยังไม่ได้รันบนเซิร์ฟเวอร์จริง) วิดเจ็ตอื่นที่ยังใช้งานได้จะไม่พังไปด้วย
    const user = await getCurrentUser();
    const [fortunesRes, birthdaysRes, hofRes, statsRes, wishedRes] = await Promise.allSettled([
      adminDbService.getWallFortunes(),
      adminDbService.getTodaysBirthdays(),
      hofDbService.getCandidates(),
      adminDbService.getOverviewStats(),
      user ? feedDbService.getBirthdayWishedIds(user.id) : Promise.resolve([] as number[]),
    ]);
    // ต่อผู้ใช้: อวยพรใครไปแล้ววันนี้ (ปุ่มขึ้น "ส่งแล้ว" หลังรีเฟรช) และแถวไหนเป็นวันเกิดของตัวเอง
    const wishedIds = new Set(wishedRes.status === 'fulfilled' ? wishedRes.value : []);

    if (birthdaysRes.status === 'rejected') {
      console.error('[API /api/wall-widgets] getTodaysBirthdays failed:', birthdaysRes.reason);
    }
    if (fortunesRes.status === 'rejected') {
      console.error('[API /api/wall-widgets] getWallFortunes failed:', fortunesRes.reason);
    }

    const hofCandidates = hofRes.status === 'fulfilled' ? hofRes.value : [];
    // อันดับกิจกรรม = Top 3 ศิษย์เก่าดีเด่น (Hall of Fame) เรียงตามคะแนนโหวตสะสมจริง
    const leaderboard = hofCandidates.slice(0, 3).map((c) => ({
      id: c.id,
      name: c.name,
      generation: c.generation || null,
      points: c.hofPoints,
      avatar: c.avatarUrl || null,
    }));

    return NextResponse.json({
      fortunes: fortunesRes.status === 'fulfilled' ? fortunesRes.value : [],
      birthdays:
        birthdaysRes.status === 'fulfilled'
          ? birthdaysRes.value.map((b) => ({ ...b, wished: wishedIds.has(b.id), isSelf: user?.id === b.id }))
          : [],
      leaderboard,
      // ตัวเลขสาธารณะสำหรับวิดเจ็ตสถิติ (เดิมหน้าฟีดเรียก /api/admin/overview ซึ่งสมาชิกได้ 403 จึงขึ้น 0 ตลอด)
      stats:
        statsRes.status === 'fulfilled'
          ? { totalAlumni: statsRes.value.totalAlumni, outstandingAlumni: statsRes.value.outstandingAlumni }
          : null,
    });
  } catch (err: any) {
    console.error('[API /api/wall-widgets] Error:', err);
    return NextResponse.json({ fortunes: [], birthdays: [], leaderboard: [] }, { status: 500 });
  }
}
