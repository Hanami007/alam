// ชนิดข้อมูลที่ GET /api/shop ส่งมา (ดู shop.service.ts → getOverview)

export type StickerRarity = 'common' | 'rare' | 'legendary';

/** ชื่อและสีประจำระดับ: R = เงิน, SR = ม่วง, SSR = ทอง (ใช้ทั้งป้าย ขอบการ์ดอัลบั้ม และหน้าแอดมิน) */
export const RARITY_STYLE: Record<StickerRarity, { label: string; badge: string; frame: string }> = {
  common: { label: 'R', badge: 'bg-slate-200 text-slate-700', frame: 'border-slate-300 bg-gradient-to-br from-white to-slate-100' },
  rare: { label: 'SR', badge: 'bg-violet-500 text-white', frame: 'border-violet-400 bg-gradient-to-br from-violet-50 to-fuchsia-50' },
  legendary: {
    label: 'SSR',
    badge: 'bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-500 text-amber-950',
    frame: 'border-yellow-400 bg-gradient-to-br from-yellow-50 via-amber-100 to-yellow-200',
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
