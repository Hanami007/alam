// ชนิดข้อมูลที่ GET /api/shop ส่งมา (ดู shop.service.ts → getOverview)

export type StickerRarity = 'common' | 'rare' | 'legendary';

/**
 * ชื่อและสีประจำระดับ: R = เงิน, SR = ม่วงลาเวนเดอร์, SSR = ทอง (ใช้ทั้งป้าย ขอบการ์ดอัลบั้ม และหน้าแอดมิน)
 * ป้ายแบบพื้นอ่อน + เส้นขอบใน (ring-inset) — เดิมเป็นพื้นทึบสีจัด (ส้ม/ม่วงเข้ม) เจ้าของเว็บบอกว่าสีไม่สวย (28 ธ.ค. 2569)
 * SSR ไล่ทองอ่อนให้ดูพิเศษกว่าระดับอื่น · ข้อความผ่าน 4.5:1 ทั้งโหมดสว่าง/มืด (amber-800 บน amber-50 ≈ 7:1)
 */
export const RARITY_STYLE: Record<StickerRarity, { label: string; badge: string; frame: string }> = {
  common: {
    label: 'R',
    badge: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-300 dark:bg-slate-400/10 dark:text-slate-300 dark:ring-slate-400/30',
    frame: 'border-line bg-surface-2',
  },
  rare: {
    label: 'SR',
    badge: 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-300 dark:bg-violet-400/15 dark:text-violet-200 dark:ring-violet-400/40',
    frame: 'border-violet-300 bg-violet-50 dark:border-violet-400/40 dark:bg-violet-400/10',
  },
  legendary: {
    label: 'SSR',
    badge:
      'bg-linear-to-r from-amber-50 via-yellow-100 to-amber-100 text-amber-800 ring-1 ring-inset ring-amber-300 dark:from-amber-400/20 dark:via-yellow-300/25 dark:to-amber-400/20 dark:text-amber-200 dark:ring-amber-300/40',
    frame: 'border-amber-300 bg-amber-50 dark:border-amber-300/40 dark:bg-amber-400/10',
  },
};

export interface ShopSticker {
  id: number;
  name: string;
  imageUrl: string | null;
  emoji: string | null;
  rarity: StickerRarity;
}

export interface ShopTitle {
  id: number;
  label: string;
  status: 'pending' | 'active';
  isFeatured: boolean;
  voteCount: number;
  createdByName: string | null;
  createdByMe: boolean;
  votedByMe: boolean;
  /** คนที่เห็นด้วย เรียงตามลำดับที่กด (แถบเสียงแบบรูปเพื่อน) */
  voters: { userId: number; name: string; avatarUrl: string | null }[];
  value: number;
}

export interface StickerPlacement extends ShopSticker {
  placementId: number;
  fromUserId: number;
  fromName: string | null;
}

export interface ShopQuote {
  userId: number;
  name: string;
  avatarUrl: string | null;
  generation: string | null;
  quote: string;
  isMine: boolean;
  totalStars: number;
  starredToday: boolean;
  titles: ShopTitle[];
  stickers: (ShopSticker & { count: number })[];
  /** สติกเกอร์ทีละชิ้น ใหม่สุดก่อน พร้อมคนแปะ (ป๊อปอัปแปะรอบการ์ด / เจ้าของลบออกได้) */
  placements: StickerPlacement[];
}

export interface PointHistoryItem {
  id: number;
  points: number;
  reason: string;
  createdAt: string;
}

export interface ShopOverview {
  wallet: { balance: number; lifetime: number };
  history: PointHistoryItem[];
  prices: {
    star: number;
    starReward: number;
    titleCreate: number;
    titleAgree: number;
    titleVotesToActivate: number;
    stickerDraw: number;
    stickerDuplicateRefund: number;
    stickerRemove: number;
    stickerRemoveRefund: number;
  };
  odds: Record<StickerRarity, number>;
  quotes: ShopQuote[];
  ranking: { rank: number; userId: number; name: string; avatarUrl: string | null; generation: string | null; stars: number }[];
  /**
   * owned = เคยสุ่มได้ (นับว่าสะสมแล้วในอัลบั้ม แม้ใช้หมด) · quantity = ชิ้นที่เหลือใช้ได้
   * ใช้ 1 ชิ้นต่อการคอมเมนต์/แปะ 1 ครั้ง (migration 053)
   */
  album: (ShopSticker & { active: boolean; owned: boolean; quantity: number })[];
}
