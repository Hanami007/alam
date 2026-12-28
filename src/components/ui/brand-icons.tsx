// โลโก้แบรนด์ช่องทางติดต่อ (lucide-react 1.x เอาไอคอนแบรนด์ออกแล้ว) — ใช้สีจริงของแต่ละแบรนด์
// โลโก้ได้รับยกเว้นเรื่องคอนทราสต์ (WCAG 1.4.11) แต่ทุกจุดที่ใช้ต้องมีข้อความกำกับคู่กัน (เช่น "Facebook", "LINE: id")

import { cx } from './primitives';

export type SocialBrand = 'facebook' | 'line';

export const SOCIAL_BRAND: Record<SocialBrand, { label: string; color: string }> = {
  facebook: { label: 'Facebook', color: '#0866FF' },
  line: { label: 'LINE', color: '#06C755' },
};

export function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cx('shrink-0', className)} aria-hidden focusable="false">
      <circle cx="12" cy="12" r="12" fill="#0866FF" />
      <path
        fill="#fff"
        d="M13.4 20.5v-6.7h2.25l.34-2.6H13.4V9.55c0-.75.21-1.27 1.3-1.27h1.38V5.95a18.6 18.6 0 0 0-2.02-.1c-2 0-3.37 1.22-3.37 3.46v1.9H8.43v2.6h2.26v6.7z"
      />
    </svg>
  );
}

export function LineIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cx('shrink-0', className)} aria-hidden focusable="false">
      <rect width="24" height="24" rx="6" fill="#06C755" />
      <path
        fill="#fff"
        d="M12 5.1c-4.4 0-7.95 2.86-7.95 6.4 0 3.17 2.82 5.83 6.63 6.33.26.06.61.17.7.39.08.2.05.51.03.72l-.11.68c-.04.2-.16.78.69.43.85-.36 4.58-2.7 6.25-4.62 1.15-1.27 1.71-2.56 1.71-3.93 0-3.54-3.56-6.4-7.95-6.4z"
      />
      <path
        fill="#06C755"
        d="M8.1 9.55h.72v3.03h1.6v.66H8.1zm3.06 0h.72v3.69h-.72zm1.62 0h.62l1.66 2.4v-2.4h.72v3.69h-.62l-1.66-2.4v2.4h-.72zm3.83 0h2.3v.66H17.3v.85h1.5v.66h-1.5v.86h1.6v.66h-2.3z"
      />
    </svg>
  );
}

export function SocialIcon({ brand, className }: { brand: SocialBrand; className?: string }) {
  return brand === 'facebook' ? <FacebookIcon className={className} /> : <LineIcon className={className} />;
}

/** ปุ่ม/ลิงก์ช่องทางติดต่อ: ขอบและพื้นตอนชี้เป็นสีแบรนด์ · ตัวหนังสือสีปกติ (อ่านง่ายทั้งสองธีม) */
export function socialLinkClass(brand: SocialBrand, extra?: string) {
  return cx(
    'inline-flex min-h-10 items-center justify-center gap-2 rounded-full border bg-surface px-4 text-sm font-semibold text-fg transition-colors',
    brand === 'facebook' ? 'border-[#0866FF]/45 hover:bg-[#0866FF]/10' : 'border-[#06C755]/55 hover:bg-[#06C755]/10',
    extra,
  );
}
