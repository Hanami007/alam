'use client';

import { Check, Heart, Loader2, Medal } from 'lucide-react';
import { RANK_MEDAL_TEXT, buttonClass, cx } from '@/components/ui/primitives';
import { sizedSrc } from '@/lib/image-src';
import type { VoteButtonKind } from '../hof-vote';

/** ตัวอักษรแรกของชื่อ — ข้ามสระหน้า (เ แ โ ใ ไ) ให้ได้พยัญชนะ */
function initialOf(name: string) {
  return name?.trim().replace(/^[เแโใไ]/, '').charAt(0) || '?';
}

/**
 * สีเหรียญ ทอง / เงิน / ทองแดง ของอันดับ 1–3 — ข้อยกเว้นของระบบดีไซน์ (แผ่นเลข #F59E0B / #CBD5E1 / #C2410C เท่ากับ RANK_DISC)
 * fill = แผ่นเหรียญมีตัวเลข (ทอง/เงิน ตัวเข้ม #0F172A · ทองแดง ตัวขาว) · ring = วงบางรอบรูป
 * bar = แถบสีเหรียญบนขอบขั้นโพเดียม · tint = สีเหรียญจางๆ (≤15%) ไล่ลงเป็นโปร่งใส บนพื้นขั้นโพเดียม
 */
export const MEDAL = [
  {
    fill: 'bg-[#F59E0B] text-on-warning',
    ring: 'ring-[#F59E0B]',
    bar: 'bg-[#F59E0B]',
    tint: 'from-[#F59E0B]/15',
  },
  {
    fill: 'bg-[#CBD5E1] text-on-warning',
    // วง/แถบ/สีจางของเงินใช้เฉดเข้มขึ้น (#94A3B8 ตรงกับ RANK_RING ใน primitives) — #CBD5E1 บางๆ บนพื้นขาวแทบมองไม่เห็น
    ring: 'ring-[#94A3B8]',
    bar: 'bg-[#94A3B8]',
    tint: 'from-[#94A3B8]/15',
  },
  {
    fill: 'bg-[#C2410C] text-white',
    ring: 'ring-[#C2410C]',
    bar: 'bg-[#C2410C]',
    tint: 'from-[#C2410C]/15',
  },
] as const;

/** ไอคอนเหรียญสีทอง/เงิน/ทองแดง (แบบเดิม) บนพื้นการ์ดเล็กๆ มุมรูป — ผู้ใช้ไม่เอาแผ่นสีมีเลข · "อันดับ N" สำหรับโปรแกรมอ่านหน้าจอ */
export function MedalDisc({ rank, className = '' }: { rank: 1 | 2 | 3; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-surface shadow-card [&>svg]:h-[64%] [&>svg]:w-[64%]',
        RANK_MEDAL_TEXT[rank - 1],
        className
      )}
    >
      <Medal aria-hidden />
      <span className="sr-only">อันดับ {rank}</span>
    </span>
  );
}

/** รูปผู้เข้าชิง — ยังไม่มีรูปโปรไฟล์ แสดงตัวอักษรแรกของชื่อแทน (ห้ามส่ง src ว่างให้ <img>) */
export function CandidateAvatar({
  src,
  name,
  className,
  style,
}: {
  src?: string | null;
  name: string;
  className: string;
  style?: React.CSSProperties;
}) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={sizedSrc(src, 128)} alt={name} loading="lazy" decoding="async" className={`object-cover ${className}`} style={style} />;
  }
  return (
    <div
      role="img"
      aria-label={name}
      style={style}
      // พื้นกลางๆ + ตัวอักษรสีหลัก (ไม่ใช้พื้นไล่สีม่วง — สีเหรียญเหลือแค่วงรอบรูปกับแผ่นเลขอันดับ)
      className={`flex items-center justify-center bg-surface-2 font-bold text-fg ${className}`}
    >
      {initialOf(name)}
    </div>
  );
}

/** สถานะที่กดโหวตไม่ได้ — สีบอกสถานะ + ข้อความ/ไอคอนกำกับเสมอ (ไม่สื่อด้วยสีอย่างเดียว) */
const LOOK: Record<Exclude<VoteButtonKind, 'closed' | 'vote'>, string> = {
  voted: 'cursor-default bg-success-soft text-success-fg',
  used: 'cursor-not-allowed bg-surface-2 text-fg-muted',
  self: 'cursor-default bg-primary-soft text-primary-soft-fg',
};

/**
 * ปุ่มโหวต — สถานะมาจาก voteButton() เสมอ (โหวตได้ / โหวตแล้ว / ใช้ตั๋วหมวดนี้แล้ว / ตัวเอง)
 * โหวตได้ = ปุ่มหลัก (ไล่สีแบรนด์ + แสงเรือง) · data-hof-vote ใช้หาตำแหน่งปล่อยหัวใจ/คอนเฟตติหลังโหวต
 * ใช้ aria-disabled (ไม่ใช่ disabled) — กดปุ่ม "ใช้ตั๋วไปแล้ว" ยังขึ้นข้อความบอกว่าตั๋วที่เหลือใช้กับใครได้
 */
export function VoteActionButton({
  candidateId,
  candidateName,
  kind,
  label,
  busy = false,
  variant = 'full',
  onClick,
  className = '',
}: {
  candidateId: number;
  candidateName: string;
  kind: VoteButtonKind;
  label: string;
  busy?: boolean;
  variant?: 'full' | 'icon';
  onClick: () => void;
  className?: string;
}) {
  if (kind === 'closed') return null;
  if (variant === 'icon' && kind === 'self') return <span className={`h-9 w-9 shrink-0 ${className}`} aria-hidden="true" />;
  const look =
    kind === 'vote'
      ? variant === 'full'
        ? buttonClass('primary', 'md', 'w-full')
        : 'cursor-pointer bg-brand text-on-primary shadow-glow-sm transition-[box-shadow,transform] duration-200 hover:shadow-glow active:scale-95'
      : cx(LOOK[kind], variant === 'full' && 'min-h-10 w-full px-3 text-sm font-semibold');
  const size = variant === 'full' ? 'rounded-full' : 'h-9 w-9 shrink-0 rounded-full';
  return (
    <button
      type="button"
      data-hof-vote={candidateId}
      aria-disabled={kind !== 'vote' || busy}
      aria-label={variant === 'icon' ? `${label} ${candidateName}` : undefined}
      title={variant === 'icon' ? label : undefined}
      onClick={(e) => {
        e.stopPropagation();
        if (!busy) onClick();
      }}
      className={cx('relative z-10 inline-flex items-center justify-center', size, look, className)}
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      ) : variant === 'full' ? (
        <span className="inline-flex items-center gap-1.5">
          {/* ไอคอนเดียวกับปุ่มแบบไอคอน — เดิม label มีรูปหัวใจเป็นตัวอักษรนำหน้า */}
          {kind === 'vote' && <Heart className="h-4 w-4 fill-current" aria-hidden />}
          {label}
        </span>
      ) : kind === 'voted' ? (
        <Check className="h-4 w-4" aria-hidden />
      ) : (
        <Heart className={`h-4 w-4 ${kind === 'vote' ? 'fill-current' : ''}`} aria-hidden />
      )}
    </button>
  );
}
