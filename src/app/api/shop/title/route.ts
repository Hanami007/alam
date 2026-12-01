import { NextResponse } from 'next/server';
import { bannedWordsResponse, findBannedWords } from '@/lib/content-filter';
import { shopService } from '@/modules/shop/services/shop.service';
import { requireShopUser, shopErrorResponse } from '@/modules/shop/shop-route-helpers';

/**
 * POST /api/shop/title
 *   { action: 'create', ownerId, label } — ตั้งฉายาให้เพื่อน 3 แต้ม
 *   { action: 'agree', titleId }         — เห็นด้วย 1 แต้ม (ครบ 3 คนติดตัว)
 *   { action: 'remove', titleId }        — เจ้าของลบ จ่ายเท่ามูลค่าฉายา
 *   { action: 'feature', titleId|null }  — เจ้าของเลือกฉายาที่จะโชว์บนการ์ด
 */
export async function POST(req: Request) {
  const { user, error } = await requireShopUser();
  if (error) return error;
  try {
    const body = await req.json();
    switch (body.action) {
      case 'create': {
        if (!body.ownerId || typeof body.label !== 'string') {
          return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
        }
        const banned = await findBannedWords([body.label]);
        if (banned.length > 0) return bannedWordsResponse(banned, 'ฉายา');
        return NextResponse.json({ success: true, ...(await shopService.createTitle(user.id, Number(body.ownerId), body.label)) });
      }
      case 'agree':
        return NextResponse.json({ success: true, ...(await shopService.agreeTitle(user.id, Number(body.titleId))) });
      case 'remove':
        return NextResponse.json({ success: true, ...(await shopService.removeTitle(user.id, Number(body.titleId))) });
      case 'feature':
        return NextResponse.json({
          success: true,
          ...(await shopService.featureTitle(user.id, body.titleId ? Number(body.titleId) : null)),
        });
      default:
        return NextResponse.json({ error: 'action ไม่ถูกต้อง' }, { status: 400 });
    }
  } catch (err) {
    return shopErrorResponse(err);
  }
}
