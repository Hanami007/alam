import { getCurrentUser } from '@/lib/auth';
import { bannedWordsResponse, findBannedWords } from '@/lib/content-filter';
import { AlbumError, albumErrorResponse, albumService } from '@/modules/gallery/services/album.service';
import { NextResponse } from 'next/server';

const UNAUTHORIZED = { success: false, error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' };

/** GET /api/gallery/albums?gen=<gen_number> — อัลบั้มของรุ่น (ไม่ส่ง gen = รุ่นเริ่มต้นของผู้ใช้) */
export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json(UNAUTHORIZED, { status: 401 });

    const gen = new URL(req.url).searchParams.get('gen');
    const result = await albumService.listForGeneration(user, gen === null ? null : Number(gen));
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return albumErrorResponse(err);
  }
}

/** POST /api/gallery/albums — สร้างอัลบั้ม { genNumber, name, description? } */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json(UNAUTHORIZED, { status: 401 });

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new AlbumError(400, 'ข้อมูลที่ส่งมาไม่ถูกต้อง');

    const banned = await findBannedWords([body.name, body.description].filter((v) => typeof v === 'string'));
    if (banned.length > 0) return bannedWordsResponse(banned, 'ชื่ออัลบั้ม');

    const album = await albumService.createAlbum(user, {
      genNumber: body.genNumber,
      name: body.name,
      description: body.description,
    });
    return NextResponse.json({ success: true, album }, { status: 201 });
  } catch (err) {
    return albumErrorResponse(err);
  }
}
