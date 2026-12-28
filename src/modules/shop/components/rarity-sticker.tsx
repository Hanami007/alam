import type { CSSProperties } from 'react';
import { RARITY_STYLE, type ShopSticker, type StickerRarity } from '@/modules/shop/types';
import { StickerFace } from './shop-parts';

/**
 * สติกเกอร์พร้อมดาววิบวับตามระดับ — ใช้ในคอมเมนต์ให้แยกออกจากรูปที่แนบได้ทันที
 *   R   (common)    ดาวเงิน 2 ดวง ช้าๆ
 *   SR  (rare)      ดาวม่วง 4 ดวง + ออร่าม่วงจางๆ
 *   SSR (legendary) ดาวทอง 6 ดวง + ออร่าทองหายใจ
 * ป้าย R/SR/SSR มุมขวาล่างบอกระดับเป็นตัวอักษรด้วย ไม่พึ่งสีอย่างเดียว (WCAG 1.4.1)
 * ผู้ใช้ที่ตั้งค่าลดการเคลื่อนไหว: ดาวค้างนิ่ง ไม่กะพริบ (ดู .animate-sticker-twinkle ใน globals.css)
 */

/** ตำแหน่งดาว (% ของกล่องสติกเกอร์) · ขนาดเทียบกับสติกเกอร์ · ดีเลย์ — เรียงจากดวงเด่นไปดวงรอง */
const STARS: { left: number; top: number; scale: number; delay: number; dur: number }[] = [
  { left: 8, top: 10, scale: 0.26, delay: 0, dur: 2.4 },
  { left: 94, top: 24, scale: 0.2, delay: 1.1, dur: 2.6 },
  { left: 90, top: 86, scale: 0.24, delay: 0.5, dur: 2.2 },
  { left: 4, top: 74, scale: 0.17, delay: 1.7, dur: 2.5 },
  { left: 56, top: -4, scale: 0.16, delay: 2.1, dur: 2.0 },
  { left: 36, top: 102, scale: 0.15, delay: 0.9, dur: 2.3 },
];

const LOOK: Record<StickerRarity, { stars: number; star: string; aura: string | null }> = {
  common: {
    stars: 2,
    star: 'text-[#94A3B8] dark:text-[#CBD5E1]',
    aura: null,
  },
  rare: {
    stars: 4,
    star: 'text-[#8B5CF6] drop-shadow-[0_0_3px_rgba(139,92,246,0.7)] dark:text-[#A78BFA]',
    aura: 'bg-[radial-gradient(closest-side,rgba(139,92,246,0.28),transparent)]',
  },
  legendary: {
    stars: 6,
    star: 'text-[#F59E0B] drop-shadow-[0_0_4px_rgba(245,158,11,0.85)] dark:text-[#FBBF24]',
    aura: 'bg-[radial-gradient(closest-side,rgba(251,191,36,0.42),transparent)]',
  },
};

/** ดาว 4 แฉกแบบประกาย */
function Sparkle({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className} style={style}>
      <path d="M12 0C12.9 6.6 17.4 11.1 24 12C17.4 12.9 12.9 17.4 12 24C11.1 17.4 6.6 12.9 0 12C6.6 11.1 11.1 6.6 12 0Z" />
    </svg>
  );
}

export function RaritySticker({
  sticker,
  size = 72,
  showLabel = true,
}: {
  sticker: Pick<ShopSticker, 'name' | 'imageUrl' | 'emoji'> & { rarity?: StickerRarity | null };
  size?: number;
  /** ป้าย R/SR/SSR มุมขวาล่าง (ปิดได้ในที่แคบ เช่นตัวอย่างก่อนส่ง) */
  showLabel?: boolean;
}) {
  const rarity: StickerRarity = sticker.rarity && sticker.rarity in LOOK ? sticker.rarity : 'common';
  const look = LOOK[rarity];
  const label = RARITY_STYLE[rarity].label;

  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      data-rarity={rarity}
      title={`${sticker.name} · สติกเกอร์ระดับ ${label}`}
    >
      {look.aura && (
        <span aria-hidden className={`pointer-events-none absolute -inset-2 rounded-full animate-sticker-aura ${look.aura}`} />
      )}
      <span className="relative">
        <StickerFace sticker={sticker} size={size} />
      </span>
      {STARS.slice(0, look.stars).map((s, i) => {
        const px = Math.max(8, Math.round(size * s.scale));
        return (
          <Sparkle
            key={i}
            className={`pointer-events-none absolute animate-sticker-twinkle ${look.star}`}
            style={
              {
                left: `${s.left}%`,
                top: `${s.top}%`,
                width: px,
                height: px,
                '--delay': `${s.delay}s`,
                '--dur': `${rarity === 'common' ? s.dur + 0.8 : s.dur}s`,
              } as CSSProperties
            }
          />
        );
      })}
      {showLabel && (
        // ชั้นนอกพื้นทึบ: ป้ายโหมดมืดเป็นพื้นโปร่ง ไม่ให้รูปสติกเกอร์โผล่ทะลุป้าย
        <span className="absolute -bottom-1 -right-1 rounded-full bg-surface shadow-sm">
          <span className={`block rounded-full px-1.5 py-px text-[10px] font-bold leading-4 ${RARITY_STYLE[rarity].badge}`}>{label}</span>
        </span>
      )}
      <span className="sr-only">สติกเกอร์ระดับ {label}</span>
    </span>
  );
}
