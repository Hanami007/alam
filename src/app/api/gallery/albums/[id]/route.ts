import { getCurrentUser } from '@/lib/auth';
import { bannedWordsResponse, findBannedWords } from '@/lib/content-filter';
import { AlbumError, albumErrorResponse, albumService } from '@/modules/gallery/services/album.service';
import { NextResponse } from 'next/server';

const UNAUTHORIZED = { success: false, error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' };

/** PATCH /api/gallery/albums/<id> — แก้ชื่อ/คำอธิบาย { name?, description? } */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json(UNAUTHORIZED, { status: 401 });

    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new AlbumError(400, 'ข้อมูลที่ส่งมาไม่ถูกต้อง');

    const banned = await findBannedWords([body.name, body.description].filter((v) => typeof v === 'string'));
    if (banned.length > 0) return bannedWordsResponse(banned, 'ชื่ออัลบั้ม');

    const album = await albumService.updateAlbum(user, Number(id), {
      name: body.name,
      description: body.description,
    });
    return NextResponse.json({ success: true, album });
  } catch (err) {
    return albumErrorResponse(err);
  }
}

/** DELETE /api/gallery/albums/<id> — ลบอัลบั้มพร้อมรูปข้างใน */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json(UNAUTHORIZED, { status: 401 });

    const { id } = await params;
    await albumService.deleteAlbum(user, Number(id));
    return NextResponse.json({ success: true });
  } catch (err) {
    return albumErrorResponse(err);
  }
}
