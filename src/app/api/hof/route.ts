import { getCurrentUser } from '@/lib/auth';
import { hofDbService } from '@/modules/hall-of-fame/services/hof.service';
import { publicErrorMessage } from '@/lib/api-error';
import { NextResponse } from 'next/server';

/**
 * GET /api/hof — ข้อมูลหน้าโหวต Hall of Fame
 * candidates + แคมเปญปัจจุบัน + me (ตั๋วโหวตของคนที่ล็อกอินอยู่ ใช้ไปกับใครแล้ว) + จำนวนคนร่วมโหวต
 */
export async function GET() {
  try {
    const [candidates, campaign, user] = await Promise.all([
      hofDbService.getCandidates(),
      hofDbService.getCampaignStatus(),
      getCurrentUser(),
    ]);
    const context = campaign && user ? await hofDbService.getVotingContext(user.id, campaign.id) : null;
    return NextResponse.json({
      candidates,
      campaign,
      me: context?.me ?? null,
      voterCount: context?.voterCount ?? 0,
      // คงไว้ให้ client รุ่นเก่า
      campaignStatus: campaign?.status ?? 'closed',
      campaignTitle: campaign?.title ?? null,
    });
  } catch (err) {
    console.error('[API /api/hof] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'ไม่สามารถโหลดข้อมูลศิษย์เก่าดีเด่นได้') }, { status: 500 });
  }
}
