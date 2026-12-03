import { NextResponse } from 'next/server';
import { shopService } from '@/modules/shop/services/shop.service';
import { requireShopUser, shopErrorResponse } from '@/modules/shop/shop-route-helpers';

/** GET /api/shop/sticker — สติกเกอร์ที่ยังเหลือใช้ได้ (กล่องเลือกสติกเกอร์ตอนคอมเมนต์) */
export async function GET() {
  const { user, error } = await requireShopUser();
  if (error) return error;
  try {
    return NextResponse.json({ stickers: await shopService.getMyUsableStickers(user.id) });
  } catch (err) {
    return shopErrorResponse(err);
  }
}

/**
 * POST /api/shop/sticker
 *   { action: 'draw' }                     — สุ่ม 5 แต้ม (ได้ซ้ำคืน 1 แต้ม)
 *   { action: 'stick', stickerId, toUserId } — แปะบนคำคมของเพื่อน ไม่เสียแต้ม (แต่ละแบบแปะได้คนเดียว)
 */
export async function POST(req: Request) {
  const { user, error } = await requireShopUser();
  if (error) return error;
  try {
    const body = await req.json();
    if (body.action === 'draw') {
      return NextResponse.json({ success: true, ...(await shopService.drawSticker(user.id)) });
    }
    if (body.action === 'stick') {
      if (!body.stickerId || !body.toUserId) return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
      return NextResponse.json({
        success: true,
        ...(await shopService.stickOnQuote(user.id, Number(body.toUserId), Number(body.stickerId))),
      });
    }
    return NextResponse.json({ error: 'action ไม่ถูกต้อง' }, { status: 400 });
  } catch (err) {
    return shopErrorResponse(err);
  }
}
