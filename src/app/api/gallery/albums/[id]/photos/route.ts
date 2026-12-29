import { getCurrentUser } from '@/lib/auth';
import { AlbumError, albumErrorResponse, albumService } from '@/modules/gallery/services/album.service';
import { NextResponse } from 'next/server';

const UNAUTHORIZED = { success: false, error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' };

/** GET /api/gallery/albums/<id>/photos?page=1 — รูปในอัลบั้ม หน้าละ 60 รูป */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json(UNAUTHORIZED, { status: 401 });

    const { id } = await params;
    const page = new URL(req.url).searchParams.get('page');
    const result = await albumService.listPhotos(user, Number(id), page === null ? 1 : Number(page));
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return albumErrorResponse(err);
  }
}

/** POST /api/gallery/albums/<id>/photos — เพิ่มรูปทีละใบ { image: data URL } */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json(UNAUTHORIZED, { status: 401 });

    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new AlbumError(400, 'ข้อมูลที่ส่งมาไม่ถูกต้อง');

    const image = typeof body.image === 'string' ? body.image : '';
    const photo = await albumService.addPhoto(user, Number(id), image);
    return NextResponse.json({ success: true, photo }, { status: 201 });
  } catch (err) {
    return albumErrorResponse(err);
  }
}
