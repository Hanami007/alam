'use client';

import { Check, Heart, Loader2 } from 'lucide-react';
import { sizedSrc } from '@/lib/image-src';
import type { VoteButtonKind } from '../hof-vote';

/** ตัวอักษรแรกของชื่อ — ข้ามสระหน้า (เ แ โ ใ ไ) ให้ได้พยัญชนะ */
function initialOf(name: string) {
  return name?.trim().replace(/^[เแโใไ]/, '').charAt(0) || '?';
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
      className={`flex items-center justify-center bg-gradient-to-br from-violet-500 to-pink-400 font-bold text-white ${className}`}
    >
      {initialOf(name)}
    </div>
  );
}

const LOOK: Record<Exclude<VoteButtonKind, 'closed'>, string> = {
  vote: 'bg-gradient-to-r from-violet-600 to-pink-500 text-white shadow-[0_6px_16px_-8px_rgba(236,72,153,.7)] hover:scale-[1.03] active:scale-[.97]',
  voted: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200 cursor-default',
  used: 'bg-slate-100 text-slate-400 cursor-not-allowed',
  self: 'bg-violet-50 text-violet-700 cursor-default',
};

/**
 * ปุ่มโหวต — สถานะมาจาก voteButton() เสมอ (โหวตได้ / โหวตแล้ว / ใช้ตั๋วหมวดนี้แล้ว / ตัวเอง)
 * data-hof-vote ใช้หาตำแหน่งปล่อยหัวใจ/คอนเฟตติหลังโหวต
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
  const size =
    variant === 'full'
      ? `h-10 w-full rounded-full px-3 font-bold ${kind === 'used' ? 'text-[12.5px] font-semibold' : 'text-sm'}`
      : 'h-9 w-9 shrink-0 rounded-full text-sm';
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
      className={`inline-flex items-center justify-center transition-transform duration-150 cursor-pointer ${size} ${LOOK[kind]} ${className}`}
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : variant === 'full' ? (
        <span className="inline-flex items-center gap-1.5">
          {/* ไอคอนเดียวกับปุ่มแบบไอคอน — เดิม label มี ♥ เป็นตัวอักษรนำหน้า */}
          {kind === 'vote' && <Heart className="h-4 w-4 fill-white" aria-hidden />}
          {label}
        </span>
      ) : kind === 'voted' ? (
        <Check className="h-4 w-4" />
      ) : (
        <Heart className={`h-4 w-4 ${kind === 'vote' ? 'fill-white' : ''}`} />
      )}
    </button>
  );
}
