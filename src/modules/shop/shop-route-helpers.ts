import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { ShopError } from '@/modules/shop/services/shop.service';

/** ผู้ใช้ที่อนุมัติแล้วเท่านั้นที่ใช้ร้านละลายแต้มได้ */
export async function requireShopUser() {
  const user = await getCurrentUser();
  if (!user) return { error: NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 }) };
  if (user.status !== 'approved') {
    return { error: NextResponse.json({ error: 'บัญชียังไม่ได้รับการอนุมัติ' }, { status: 403 }) };
  }
  return { user };
}

/** ShopError = ข้อความที่ตั้งใจให้ผู้ใช้อ่าน (แต้มไม่พอ, ซ้ำ ฯลฯ) → 400 ที่เหลือ → 500 */
export function shopErrorResponse(err: unknown) {
  if (err instanceof ShopError) return NextResponse.json({ error: err.message }, { status: 400 });
  console.error('[shop]', err);
  return NextResponse.json({ error: publicErrorMessage(err) }, { status: 500 });
}
