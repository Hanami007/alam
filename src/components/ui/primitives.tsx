import { Medal } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ComponentType, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';

// ชิ้นส่วนพื้นฐานของระบบดีไซน์ v2 "Aurora" — ทุกหน้าใช้ชุดนี้แทนการเขียนคลาสสีเอง
// กติกา: ปุ่มหลัก (primary) มีได้ 1 ปุ่มต่อหนึ่งพื้นที่ตัดสินใจ, ยกเลิก = secondary, ลบ/แบน = danger

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}

/* ── Button ─────────────────────────────────────────── */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  // ไล่สีแบรนด์ + แสงเรืองใต้ปุ่ม (แบบเว็บอ้างอิง) · hover = แสงเข้มขึ้น ไม่เปลี่ยนสีพื้น (ตัวหนังสือขาวยังผ่าน 5.1:1)
  primary: 'bg-brand text-on-primary shadow-glow-sm hover:shadow-glow',
  secondary: 'border border-control bg-surface text-fg hover:bg-surface-2',
  ghost: 'text-fg-muted hover:bg-surface-2 hover:text-fg',
  danger: 'bg-danger text-white hover:brightness-95',
};

const BUTTON_SIZE: Record<ButtonSize, string> = {
  sm: 'min-h-8 px-3.5 text-sm gap-1.5',
  md: 'min-h-10 px-5 text-sm gap-2',
  lg: 'min-h-12 px-6 text-base gap-2',
};

export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra?: string) {
  return cx(
    'inline-flex items-center justify-center rounded-full font-semibold transition-[background-color,box-shadow,filter,scale,translate] duration-200',
    'active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:active:scale-100',
    BUTTON_VARIANT[variant],
    BUTTON_SIZE[size],
    extra,
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }>(
  function Button({ variant = 'primary', size = 'md', className, type = 'button', ...rest }, ref) {
    return <button ref={ref} type={type} className={buttonClass(variant, size, className)} {...rest} />;
  },
);

/* ── Card ───────────────────────────────────────────── */

/** คลาสการ์ดชั้นเดียว — ใช้กับ <section>/<article> ที่ไม่ได้ใช้คอมโพเนนต์ Card */
export const cardClass = 'rounded-card border border-line bg-surface shadow-card';
/** การ์ดที่กดได้: ยกตัวขึ้นนิด + ขอบอมม่วงตอนชี้ */
export const cardInteractiveClass = 'transition-[translate,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-card-hover';

/** การ์ดชั้นเดียว: ไม่ซ้อนการ์ดในการ์ด (ใช้เส้นแบ่งหรือ surface-2 แทน) */
export function Card({ className, interactive, ...rest }: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return <div className={cx(cardClass, interactive && cardInteractiveClass, className)} {...rest} />;
}

/* ── Input ──────────────────────────────────────────── */

export const inputClass = cx(
  'w-full min-h-10 rounded-control border border-control bg-field px-3.5 text-base text-fg transition-[border-color,box-shadow]',
  'placeholder:text-fg-subtle',
  'focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15',
  'disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-fg-muted',
  'aria-[invalid=true]:border-danger',
);

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(inputClass, className)} {...rest} />;
});

/* ── Badge ──────────────────────────────────────────── */

export type BadgeTone = 'neutral' | 'primary' | 'accent' | 'success' | 'warning' | 'danger' | 'brand';

const BADGE_TONE: Record<BadgeTone, string> = {
  neutral: 'bg-surface-2 text-fg-muted',
  primary: 'bg-primary-soft text-primary-soft-fg',
  accent: 'bg-accent-soft text-accent',
  success: 'bg-success-soft text-success-fg',
  warning: 'bg-warning-soft text-warning-fg',
  danger: 'bg-danger-soft text-danger-fg',
  brand: 'bg-brand text-on-primary',
};

export function Badge({ tone = 'neutral', className, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium', BADGE_TONE[tone], className)} {...rest} />;
}

/* ── IconTile ───────────────────────────────────────── */
// กล่องไอคอนไล่สี (แบบการ์ดบริการในเว็บอ้างอิง) — ให้แต่ละส่วนมีสีประจำตัว จำง่าย ไม่จืด
// ทุกโทนเลือกให้ไอคอนขาวผ่าน 3:1 (WCAG 1.4.11) แม้ปลายไล่สีที่อ่อนที่สุด

export type TileTone = 'brand' | 'blue' | 'cyan' | 'pink' | 'amber' | 'emerald' | 'rose';

// วงรอบรูปโปรไฟล์ (แผนที่ / ป๊อปอัปหนังสือรุ่น / อัลบั้ม) — เดิมสุ่มสีต่อคน (ชมพู ฟ้า ส้ม เขียว ...) ดูเป็นไฟ RGB
// เจ้าของเว็บขอให้ลด (29 ธ.ค. 2569) → ทุกโทนเป็นม่วงชุดเดียว · คีย์ tone ยังเก็บไว้ให้โค้ดเดิมเรียกได้
const CALM_RING = 'from-[#8B5CF6] to-[#6366F1]';
export const TILE_TONE: Record<TileTone, string> = {
  brand: CALM_RING,
  blue: CALM_RING,
  cyan: CALM_RING,
  pink: CALM_RING,
  amber: CALM_RING,
  emerald: CALM_RING,
  rose: CALM_RING,
};

const TILE_SIZE = {
  sm: 'h-8 w-8 rounded-[10px] [&>svg]:h-4 [&>svg]:w-4',
  md: 'h-10 w-10 rounded-xl [&>svg]:h-5 [&>svg]:w-5',
  lg: 'h-12 w-12 rounded-2xl [&>svg]:h-6 [&>svg]:w-6',
};

export function IconTile({
  icon: Icon,
  tone = 'brand',
  size = 'md',
  className,
}: {
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  tone?: TileTone;
  size?: keyof typeof TILE_SIZE;
  className?: string;
}) {
  return (
    <span
      // ผู้ใช้ไม่ชอบกล่องไล่สีหลายสี ("สีมันเละเทะ" 28 ธ.ค. 2569) → กล่องม่วงอ่อนสีเดียวแบบเดิม · tone เก็บไว้ให้โค้ดเดิมเรียกได้
      data-tone={tone}
      className={cx('inline-flex shrink-0 items-center justify-center bg-primary-soft text-primary-soft-fg', TILE_SIZE[size], className)}
      aria-hidden
    >
      <Icon aria-hidden />
    </span>
  );
}

/* ── RankBadge ──────────────────────────────────────── */
// อันดับ 1–3 = ไอคอนเหรียญสีทอง/เงิน/ทองแดง แบบเดิม (ผู้ใช้ไม่ชอบแผ่นกลมมีเลข "เป็นวงๆ" และไม่เอาอีโมจิ)
// สีไอคอนผ่าน 3:1 บนพื้นการ์ดทั้งสองธีม · อันดับบอกด้วยข้อความ sr-only เสมอ · อันดับ 4+ เป็นตัวเลขธรรมดา

export const RANK_MEDAL_TEXT = [
  'text-[#D97706] dark:text-[#FBBF24]',
  'text-[#64748B] dark:text-[#CBD5E1]',
  'text-[#C2410C] dark:text-[#FB923C]',
];
/** @deprecated แผ่นกลมมีเลข — เลิกใช้แล้ว (เก็บไว้ไม่ให้โค้ดเก่าพัง) */
export const RANK_DISC = RANK_MEDAL_TEXT;
/** @deprecated วงรอบรูป — เลิกใช้แล้ว */
export const RANK_RING = ['', '', ''];

export function RankBadge({ rank, size = 'md', className }: { rank: number; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const box = size === 'lg' ? 'h-8 w-8 [&>svg]:h-6 [&>svg]:w-6 text-base' : size === 'sm' ? 'h-5 w-5 [&>svg]:h-4 [&>svg]:w-4 text-xs' : 'h-6 w-6 [&>svg]:h-5 [&>svg]:w-5 text-sm';
  const color = RANK_MEDAL_TEXT[rank - 1];
  return (
    <span className={cx('inline-flex shrink-0 items-center justify-center font-semibold tabular-nums', box, color ?? 'text-fg-muted', className)}>
      <span className="sr-only">อันดับ </span>
      {color ? (
        <>
          <Medal aria-hidden />
          <span className="sr-only">{rank}</span>
        </>
      ) : (
        rank
      )}
    </span>
  );
}

/* ── PageHeader ─────────────────────────────────────── */
// ผู้ใช้ขอเอาแถบหัวหน้าออก (25 ธ.ค. 2569: "หัวบนเอาออกได้มั้ย ไม่สวย") — ไม่แสดงชื่อหน้าบนจอแล้ว
// ยังมี <h1> ซ่อนไว้ให้โปรแกรมอ่านหน้าจอ (WCAG 1.3.1/2.4.6) · บอกตำแหน่งด้วยเมนูข้างที่ไฮไลต์อยู่ และชื่อหน้าบนแถบบนของมือถือ
// มี actions = แถวปุ่มชิดขวาของหน้านั้น · icon/tone เก็บไว้ให้โค้ดเดิมเรียกได้ แต่ไม่ได้แสดงแล้ว

export function PageHeader({
  title,
  actions,
  className,
}: {
  title: ReactNode;
  icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  tone?: TileTone;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <>
      <h1 className="sr-only">{title}</h1>
      {actions && <div className={cx('flex flex-wrap items-center justify-end gap-2', className)}>{actions}</div>}
    </>
  );
}

/* ── SectionHeader ──────────────────────────────────── */
// หัวการ์ด/วิดเจ็ต: ไอคอนเล็กสีม่วงหน้าชื่อ (แบบเดิม ไม่มีกล่องสี) + ลิงก์/ปุ่มด้านขวา

export function SectionHeader({
  title,
  icon,
  tone = 'brand',
  action,
  as: Tag = 'h3',
  className,
}: {
  title: ReactNode;
  icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  tone?: TileTone;
  action?: ReactNode;
  as?: 'h2' | 'h3';
  className?: string;
}) {
  return (
    <div className={cx('flex items-center justify-between gap-2', className)}>
      <Tag className="flex min-w-0 items-center gap-2 text-base font-semibold text-fg" data-tone={tone}>
        {icon && (() => {
          const Icon = icon;
          return <Icon className="h-5 w-5 shrink-0 text-link" aria-hidden />;
        })()}
        {/* จอแคบตัดเป็น 2 บรรทัดแทนการตัดคำด้วย … (เช่น "เซียมซีศิษย์เก่าประจำ…" ที่จอ 320px) */}
        <span className="line-clamp-2 min-w-0 leading-snug">{title}</span>
      </Tag>
      {action}
    </div>
  );
}
