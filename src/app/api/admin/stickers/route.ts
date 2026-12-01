import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { stickerAdminService } from '@/modules/shop/services/shop.service';
import { shopErrorResponse } from '@/modules/shop/shop-route-helpers';

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  return { user };
}

/** GET /api/admin/stickers — สติกเกอร์ทั้งหมดพร้อมจำนวนที่ถูกสุ่ม */
export async function GET() {
  const { error } = await requireAdmin();
  if (error) return error;
  try {
    return NextResponse.json({ stickers: await stickerAdminService.list() });
  } catch (err) {
    return shopErrorResponse(err);
  }
}

/** POST { name, rarity, image?: dataUrl, emoji? } — เพิ่มสติกเกอร์ */
export async function POST(req: Request) {
  const { user, error } = await requireAdmin();
  if (error) return error;
  try {
    const body = await req.json();
    const result = await stickerAdminService.create(user.id, {
      name: String(body.name ?? ''),
      rarity: String(body.rarity ?? ''),
      image: typeof body.image === 'string' ? body.image : undefined,
      emoji: typeof body.emoji === 'string' ? body.emoji : undefined,
    });
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return shopErrorResponse(err);
  }
}

/** PATCH { id, name?, rarity?, isActive?, image? } — แก้ไข / เปิด-ปิดการสุ่ม */
export async function PATCH(req: Request) {
  const { user, error } = await requireAdmin();
  if (error) return error;
  try {
    const body = await req.json();
    if (!body.id) return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
    const result = await stickerAdminService.update(user.id, Number(body.id), {
      name: typeof body.name === 'string' ? body.name : undefined,
      rarity: typeof body.rarity === 'string' ? body.rarity : undefined,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : undefined,
      image: typeof body.image === 'string' ? body.image : undefined,
    });
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return shopErrorResponse(err);
  }
}

/** DELETE { id } — ลบได้เฉพาะที่ยังไม่มีใครสุ่มได้ */
export async function DELETE(req: Request) {
  const { user, error } = await requireAdmin();
  if (error) return error;
  try {
    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
    return NextResponse.json({ success: true, ...(await stickerAdminService.remove(user.id, Number(id))) });
  } catch (err) {
    return shopErrorResponse(err);
  }
}
