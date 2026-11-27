import { alumniAggregator } from '@/services/aggregator/alumni.aggregator';
import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { NextResponse } from 'next/server';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const query = searchParams.get('q') || undefined;
    const generation = searchParams.get('generation') || undefined;
    const province = searchParams.get('province') || undefined;
    const careerType = searchParams.get('careerType') || undefined;

    const viewer = await getCurrentUser();
    const list = await alumniAggregator.getUnifiedAlumniList({
      query,
      generation,
      province,
      careerType,
    }, viewer);

    return NextResponse.json(list);
  } catch (err: any) {
    console.error('[API /api/alumni] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'ไม่สามารถโหลดข้อมูลศิษย์เก่าได้') }, { status: 500 });
  }
}
