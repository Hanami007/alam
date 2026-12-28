import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { feedDbService } from '@/modules/feed/services/feed.service';
import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    const sp = request.nextUrl.searchParams;
    const category = sp.get('category') || undefined;
    // ?limit=&offset= สำหรับปุ่ม "โหลดเพิ่ม" (ไม่ส่ง = 50 รายการแรกเหมือนเดิม)
    const limit = sp.has('limit') ? Number(sp.get('limit')) : undefined;
    const offset = sp.has('offset') ? Number(sp.get('offset')) : undefined;
    const posts = await feedDbService.getPosts(user?.id, category, { limit, offset });
    return NextResponse.json(posts);
  } catch (err: any) {
    console.error('[API /api/feed] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'ไม่สามารถโหลดฟีดได้') }, { status: 500 });
  }
}
