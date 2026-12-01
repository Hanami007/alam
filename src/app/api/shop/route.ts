import { NextResponse } from 'next/server';
import { shopService } from '@/modules/shop/services/shop.service';
import { requireShopUser, shopErrorResponse } from '@/modules/shop/shop-route-helpers';

/** GET /api/shop — กระเป๋าแต้ม คำคม ฉายา อันดับดาว และอัลบั้มสติกเกอร์ ในครั้งเดียว */
export async function GET() {
  const { user, error } = await requireShopUser();
  if (error) return error;
  try {
    return NextResponse.json(await shopService.getOverview(user.id));
  } catch (err) {
    return shopErrorResponse(err);
  }
}
