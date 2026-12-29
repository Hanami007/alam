import { getCurrentUser } from '@/lib/auth';
import { albumErrorResponse, albumService } from '@/modules/gallery/services/album.service';
import { NextResponse } from 'next/server';

const UNAUTHORIZED = { success: false, error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' };

/** DELETE /api/gallery/album-photos/<photoId> — ลบรูป (คนอัปโหลด / Head ของรุ่น / แอดมิน) */
export async function DELETE(_req: Request, { params }: { params: Promise<{ photoId: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json(UNAUTHORIZED, { status: 401 });

    const { photoId } = await params;
    await albumService.deletePhoto(user, Number(photoId));
    return NextResponse.json({ success: true });
  } catch (err) {
    return albumErrorResponse(err);
  }
}
