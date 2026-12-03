// ชนิดข้อมูลที่ GET /api/shop ส่งมา (ดู shop.service.ts → getOverview)

export type StickerRarity = 'common' | 'rare' | 'legendary';

export const RARITY_STYLE: Record<StickerRarity, { label: string; badge: string; frame: string }> = {
  common: { label: 'ธรรมดา', badge: 'bg-slate-100 text-slate-600', frame: 'border-slate-200 bg-white' },
  rare: { label: 'หายาก', badge: 'bg-sky-100 text-sky-700', frame: 'border-sky-200 bg-sky-50/60' },
  legendary: { label: 'ตำนาน', badge: 'bg-amber-100 text-amber-700', frame: 'border-amber-300 bg-gradient-to-br from-amber-50 to-pink-50' },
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
  value: number;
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
  };
  odds: Record<StickerRarity, number>;
  quotes: ShopQuote[];
  ranking: { rank: number; userId: number; name: string; avatarUrl: string | null; generation: string | null; stars: number }[];
  album: (ShopSticker & { active: boolean; quantity: number; collected: boolean })[];
}
