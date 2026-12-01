import { NextResponse } from 'next/server';
import { shopService } from '@/modules/shop/services/shop.service';
import { requireShopUser, shopErrorResponse } from '@/modules/shop/shop-route-helpers';

/** POST /api/shop/star { receiverId } — ให้ดาวคำคม 2 แต้ม (คำคมเดียวกันวันละ 1 ดวง) */
export async function POST(req: Request) {
  const { user, error } = await requireShopUser();
  if (error) return error;
  try {
    const { receiverId } = await req.json();
    if (!receiverId) {
      return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
    }
    const result = await shopService.giveStar(user.id, Number(receiverId));
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return shopErrorResponse(err);
  }
}
