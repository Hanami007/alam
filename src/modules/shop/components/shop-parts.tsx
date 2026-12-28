'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { sizedSrc } from '@/lib/image-src';
import {
  Album,
  Archive,
  Cake,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Coins,
  Eraser,
  Gift,
  Handshake,
  History,
  Lock,
  LockOpen,
  MessageCircle,
  Play,
  RefreshCcw,
  Search,
  Sparkles,
  Star,
  Tag,
  ThumbsUp,
  Trash2,
  Trophy,
  Undo2,
  Vote,
  X,
  type LucideIcon,
} from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { Badge, IconTile, buttonClass, cx, inputClass } from '@/components/ui/primitives';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { shortenTitle } from '@/lib/title-text';
import { RARITY_STYLE, type PointHistoryItem, type ShopOverview, type ShopQuote, type ShopSticker, type StickerRarity } from '../types';

/** ป้ายเล็กทรงแคปซูลแบบเดียวกับ Badge ใน primitives — ใช้กับป้ายที่ต้องใช้สีเฉพาะ (ระดับสติกเกอร์ · จำนวนชิ้น · ป้ายทึบ) */
export const SHOP_BADGE = 'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold';

/**
 * สีประจำระดับสติกเกอร์บนหน้าจอ — ข้อยกเว้นของระบบดีไซน์ (สีตามข้อมูล): R = เงิน · SR = ม่วงลาเวนเดอร์ · SSR = ทอง
 * ป้ายใช้สีชุดเดียวกับ RARITY_STYLE.badge (พื้นอ่อน + ขอบใน) · ชื่อระดับยังใช้ RARITY_STYLE.label
 * badge = ป้ายระดับ · tile = พื้นช่องสติกเกอร์ (ไม่มีขอบ) · accent = สีขอบกรอบเผยผลตู้กาชา
 */
export const RARITY_UI: Record<StickerRarity, { badge: string; tile: string; accent: string }> = {
  common: { badge: `${SHOP_BADGE} ${RARITY_STYLE.common.badge}`, tile: 'bg-surface-2', accent: 'border-line' },
  rare: {
    badge: `${SHOP_BADGE} ${RARITY_STYLE.rare.badge}`,
    tile: 'bg-violet-50 dark:bg-violet-400/10',
    accent: 'border-violet-300 dark:border-violet-400/50',
  },
  legendary: {
    badge: `${SHOP_BADGE} ${RARITY_STYLE.legendary.badge}`,
    tile: 'bg-amber-50 dark:bg-amber-400/10',
    accent: 'border-amber-300 dark:border-amber-300/50',
  },
};

type PointReason = { Icon: LucideIcon; label: string };

/** ชื่อรายการแต้มที่คนอ่านเข้าใจ — key ตรงกับ tr_point_transactions.reason */
const POINT_REASON_LABEL: Record<string, PointReason> = {
  like_post: { Icon: ThumbsUp, label: 'ถูกใจโพสต์' },
  unlike_post: { Icon: Undo2, label: 'ยกเลิกถูกใจโพสต์' },
  comment_post: { Icon: MessageCircle, label: 'คอมเมนต์โพสต์' },
  poll_vote: { Icon: Vote, label: 'โหวตโพล' },
  hof_vote: { Icon: Trophy, label: 'โหวต Hall of Fame' },
  unlock_generation: { Icon: LockOpen, label: 'ปลดล็อกอัลบั้มรุ่น' },
  birthday_wish: { Icon: Cake, label: 'อวยพรวันเกิดเพื่อน' },
  star_received: { Icon: Star, label: 'คำคมของคุณได้ดาว' },
  shop_star: { Icon: Star, label: 'ให้ดาวคำคม' },
  shop_title_create: { Icon: Tag, label: 'ตั้งฉายาให้เพื่อน' },
  shop_title_agree: { Icon: Handshake, label: 'เห็นด้วยกับฉายา' },
  shop_title_remove: { Icon: Trash2, label: 'ลบฉายา' },
  shop_sticker_draw: { Icon: Gift, label: 'สุ่มสติกเกอร์' },
  shop_sticker_refund: { Icon: RefreshCcw, label: 'ได้สติกเกอร์ซ้ำ คืนแต้ม' },
  // ตรงกับ ms_point_reasons.label (migration 052) ที่หน้าโปรไฟล์ใช้
  shop_sticker_remove: { Icon: Eraser, label: 'ลบสติกเกอร์ที่เพื่อนแปะในหนังสือรุ่น' },
  shop_sticker_remove_refund: { Icon: Undo2, label: 'สติกเกอร์ที่คุณแปะในหนังสือรุ่นเพื่อนถูกลบ คืนแต้ม' },
  comment_poll: { Icon: MessageCircle, label: 'คอมเมนต์โพล' },
  legacy_balance: { Icon: Archive, label: 'ยอดแต้มสะสมจากระบบเดิม' },
  admin_grant: { Icon: Gift, label: 'แต้มพิเศษจากผู้ดูแลระบบ' },
};
const OTHER_POINT_REASON: PointReason = { Icon: Sparkles, label: 'รายการแต้มอื่นๆ' };

function timeAgoTH(dateStr: string): string {
  const then = new Date(dateStr).getTime();
  if (Number.isNaN(then)) return '';
  const min = Math.floor((Date.now() - then) / 60000);
  if (min < 1) return 'เมื่อสักครู่';
  if (min < 60) return `${min} นาทีที่แล้ว`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} ชั่วโมงที่แล้ว`;
  const day = Math.floor(hour / 24);
  if (day === 1) return 'เมื่อวานนี้';
  if (day < 7) return `${day} วันที่แล้ว`;
  return new Date(dateStr).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
}

const CONFETTI_COLORS = ['#FBBF24', '#F472B6', '#A78BFA', '#34D399', '#60A5FA', '#FB7185', '#FDE047'];
const CONFETTI_PIECES = 70;

// พลุ SSR: โทนทอง + ขาว แซมชมพู/ม่วงนิดหน่อย
const BURST_COLORS = ['#FDE047', '#FACC15', '#F59E0B', '#FFFFFF', '#FBBF24', '#FEF3C7', '#F472B6', '#A78BFA'];
const BURST_PIECES = 200;
const STAR_SHAPE = 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)';

/**
 * พลุกระดาษเต็มจอ — เล่นครั้งเดียวแล้วหายเอง (เปลี่ยน key เพื่อยิงใหม่)
 * burst = แบบ SSR: ระเบิดออกจากกลางจอทุกทิศ 2 ระลอก พุ่งเลยขอบจอ มีดาวทองปน
 */
export function Confetti({ onDone, burst = false }: { onDone?: () => void; burst?: boolean }) {
  // สุ่มครั้งเดียวต่อการยิง ไม่ให้ชิ้นกระโดดไปมาตอน re-render
  const [pieces] = useState(() =>
    burst
      ? Array.from({ length: BURST_PIECES }, (_, i) => {
          const angle = Math.random() * Math.PI * 2;
          const dist = 45 + Math.random() * 45; // vmax — ส่วนใหญ่พุ่งเลยขอบจอ
          const secondWave = i >= BURST_PIECES * 0.6;
          const shape = Math.random();
          return {
            id: i,
            color: BURST_COLORS[i % BURST_COLORS.length],
            dx: `${(Math.cos(angle) * dist).toFixed(1)}vmax`,
            dy: `${(Math.sin(angle) * dist - 8).toFixed(1)}vmax`,
            rot: `${Math.round((Math.random() - 0.5) * 1800)}deg`,
            dur: `${(1.9 + Math.random() * 1.3).toFixed(2)}s`,
            delay: `${((secondWave ? 0.55 : 0) + Math.random() * 0.2).toFixed(2)}s`,
            w: 10 + Math.round(Math.random() * 12),
            round: shape < 0.2,
            star: shape > 0.62,
          };
        })
      : Array.from({ length: CONFETTI_PIECES }, (_, i) => ({
          id: i,
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          dx: `${Math.round((Math.random() - 0.5) * 90)}vw`,
          dy: `${-Math.round(25 + Math.random() * 30)}vh`,
          rot: `${Math.round((Math.random() - 0.5) * 1440)}deg`,
          dur: `${(1.8 + Math.random() * 1.4).toFixed(2)}s`,
          delay: `${(Math.random() * 0.25).toFixed(2)}s`,
          w: 6 + Math.round(Math.random() * 6),
          round: Math.random() < 0.3,
          star: false,
        }))
  );

  useEffect(() => {
    const t = setTimeout(() => onDone?.(), burst ? 4200 : 3600);
    return () => clearTimeout(t);
  }, [onDone, burst]);

  return (
    <ModalPortal>
      <div className="pointer-events-none fixed inset-0 z-[80] overflow-hidden" aria-hidden>
        {pieces.map((p) => (
          <span
            key={p.id}
            className={burst ? 'animate-ssr-burst-piece absolute left-1/2 top-1/2' : 'animate-shop-confetti absolute left-1/2 top-[55%]'}
            style={
              {
                width: p.w,
                height: p.round || p.star ? p.w : p.w * 1.6,
                borderRadius: p.round ? '9999px' : p.star ? undefined : '2px',
                clipPath: p.star ? STAR_SHAPE : undefined,
                background: p.color,
                '--dx': p.dx,
                '--dy': p.dy,
                '--rot': p.rot,
                '--dur': p.dur,
                '--delay': p.delay,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    </ModalPortal>
  );
}

/**
 * Icon = คอมโพเนนต์ไอคอน (กำหนดขนาดเอง) · icon = ไอคอนเล็กพร้อมวางในบรรทัดข้อความ text-xs
 * (คง icon ไว้ให้ที่เรียกใช้เดิมแบบ {meta.icon} {meta.label} แสดงผลได้ต่อ)
 */
export function pointReasonMeta(reason: string) {
  const meta = POINT_REASON_LABEL[reason] ?? OTHER_POINT_REASON;
  return { ...meta, icon: <meta.Icon className="inline-block h-3.5 w-3.5 align-[-0.125em]" aria-hidden /> };
}

/** ปิดป๊อปอัปด้วยปุ่ม Esc */
function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

/** กรอบป๊อปอัป (มือถือเลื่อนขึ้นจากล่าง จอใหญ่อยู่กลางจอ) */
function GameDialog({
  titleId,
  title,
  onClose,
  footer,
  children,
}: {
  titleId: string;
  title: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEscape(onClose);
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[60] flex items-end justify-center bg-overlay sm:items-center sm:p-4" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-pop animate-slide-up sm:rounded-2xl"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
            <h2 id={titleId} className="flex items-center gap-2.5 text-lg font-bold text-fg">
              {title}
            </h2>
            <button
              onClick={onClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer"
              aria-label="ปิด"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="border-t border-line px-5 py-3">{footer}</div>}
        </div>
      </div>
    </ModalPortal>
  );
}

/** ประวัติแต้มล่าสุด — ให้เห็นว่าแต้มมาจากไหนและใช้ไปกับอะไร */
export function PointsHistoryDialog({ items, onClose }: { items: PointHistoryItem[]; onClose: () => void }) {
  const earned = items.filter((h) => h.points > 0).reduce((sum, h) => sum + h.points, 0);
  const spent = items.filter((h) => h.points < 0).reduce((sum, h) => sum - h.points, 0);

  return (
    <GameDialog
      titleId="points-history-title"
      title={
        <>
          <IconTile icon={History} tone="amber" size="sm" />
          ประวัติแต้ม
        </>
      }
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-control bg-success-soft px-3 py-2 text-center">
          <p className="text-xs font-medium text-success-fg">ได้มา</p>
          <p className="text-xl font-bold tabular-nums text-success-fg">+{earned}</p>
        </div>
        <div className="rounded-control bg-danger-soft px-3 py-2 text-center">
          <p className="text-xs font-medium text-danger-fg">ใช้ไป</p>
          <p className="text-xl font-bold tabular-nums text-danger-fg">−{spent}</p>
        </div>
      </div>
      <p className="mt-2 text-center text-xs text-fg-muted">นับจาก {items.length} รายการล่าสุด</p>

      {items.length === 0 ? (
        <p className="mt-4 rounded-control bg-surface-2 px-4 py-6 text-center text-sm text-fg-muted">
          ยังไม่มีรายการแต้ม ลองไปกดถูกใจหรือคอมเมนต์โพสต์ในฟีดดูนะ
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {items.map((h) => {
            const meta = pointReasonMeta(h.reason);
            const plus = h.points > 0;
            return (
              <li key={h.id} className="flex items-center gap-3 py-2.5">
                {/* วงไอคอนสีตามทิศของแต้ม: ได้ = เขียว · ใช้ = แดง (ตัวเลขด้านขวามี +/− กำกับเสมอ) */}
                <span
                  className={cx(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                    plus ? 'bg-success-soft text-success-fg' : h.points < 0 ? 'bg-danger-soft text-danger-fg' : 'bg-surface-2 text-fg-muted'
                  )}
                  aria-hidden
                >
                  <meta.Icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium text-fg">{meta.label}</p>
                  <p className="text-xs text-fg-muted">{timeAgoTH(h.createdAt)}</p>
                </div>
                <span
                  className={`shrink-0 text-sm font-semibold tabular-nums ${
                    plus ? 'text-success-fg' : h.points < 0 ? 'text-danger-fg' : 'text-fg-muted'
                  }`}
                >
                  {plus ? `+${h.points}` : h.points}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </GameDialog>
  );
}

/**
 * ป้ายฉายาแบบป้ายแขวนกระดาษ (ใช้ทั้งเว็บ: ละลายแต้ม + หนังสือรุ่น)
 * หัวแหลมด้านซ้ายมีรูร้อยเชือก · พื้น primary-soft ขอบ primary ตัวหนังสือ primary-soft-fg (สลับโหมดมืดเอง)
 * ขอบทำจาก 2 ชั้นตัดทรงเดียวกัน (ชั้นนอกสีขอบ ชั้นในสีพื้น) เพราะ clip-path ตัดเส้นขอบปกติทิ้ง
 * featured = ฉายาหลัก (ขอบเข้มขึ้น + ดาว) · placeholder = ยังไม่ได้พิมพ์ (จาง)
 * suffix = ข้อความต่อท้าย (เช่น จำนวนเสียง) · wrap = แสดงเต็มและขึ้นบรรทัดใหม่ (ไม่ย่อ)
 * ฉายายาวเกิน TITLE_SHORT_LIMIT (15) ตัวอักษรที่ตาเห็น ย่อเป็น … แล้วชี้/แตะเพื่อดูฉายาเต็มในกล่องเล็กด้านบน
 */
export function TitleTag({
  label,
  size = 'sm',
  featured = false,
  selected = false,
  placeholder = false,
  suffix,
  wrap = false,
  className = '',
}: {
  label: string;
  size?: 'sm' | 'md' | 'lg';
  featured?: boolean;
  /** กำลังถูกเลือกอยู่: ขอบเข้มขึ้นเฉยๆ (ไม่มีดาว ไม่ได้แปลว่าเป็นฉายาหลัก) */
  selected?: boolean;
  placeholder?: boolean;
  suffix?: React.ReactNode;
  wrap?: boolean;
  className?: string;
}) {
  const sz = {
    sm: { text: 'text-xs', pad: 'py-0.5 pl-[18px] pr-2.5', hole: 'left-[7px] h-1.5 w-1.5', notch: 9 },
    md: { text: 'text-sm', pad: 'py-1 pl-[22px] pr-3', hole: 'left-[8px] h-2 w-2', notch: 11 },
    lg: { text: 'text-base', pad: 'py-1.5 pl-[26px] pr-4', hole: 'left-[10px] h-2.5 w-2.5', notch: 13 },
  }[size];
  const shape = `polygon(${sz.notch}px 0, 100% 0, 100% 100%, ${sz.notch}px 100%, 0 50%)`;
  const edge = placeholder ? 'bg-primary/20' : featured || selected ? 'bg-primary' : 'bg-primary/40';
  const short = wrap || placeholder ? { text: label, truncated: false } : shortenTitle(label);
  const tag = (
    <span className={`relative inline-flex max-w-full rounded-r-control p-[2px] ${edge} ${short.truncated ? '' : className}`} style={{ clipPath: shape }}>
      <span
        className={`relative flex min-w-0 items-center gap-1 rounded-r-md text-left font-medium ${sz.text} ${sz.pad} ${
          placeholder ? 'bg-surface text-fg-muted' : 'bg-primary-soft text-primary-soft-fg'
        }`}
        style={{ clipPath: shape }}
      >
        {/* รูร้อยเชือก */}
        <span
          className={`absolute top-1/2 -translate-y-1/2 rounded-full border-2 bg-surface ${sz.hole} ${featured || selected ? 'border-primary' : 'border-primary/40'}`}
          aria-hidden
        />
        {featured && <Star className="h-3 w-3 shrink-0 fill-current" aria-hidden />}
        <span className={wrap ? 'break-words' : 'truncate'}>{short.text}</span>
        {suffix !== undefined && <span className="shrink-0 font-normal text-fg-muted">{suffix}</span>}
      </span>
    </span>
  );
  if (!short.truncated) return tag;
  return <TruncatedTitle label={label} className={className}>{tag}</TruncatedTitle>;
}

/**
 * ป้ายฉายาที่ถูกย่อ: ชี้/แตะแล้วโชว์ฉายาเต็มในกล่องลอย
 * กล่องวาดผ่าน portal ด้วยตำแหน่ง fixed — ไม่โดนการ์ดที่ตัดขอบ (overflow-hidden) ตัด และขยับไม่ให้ล้นขอบจอ
 */
function TruncatedTitle({ label, className, children }: { label: string; className: string; children: React.ReactNode }) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  function show(e: React.SyntheticEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 248)), top: r.top - 6 });
  }
  const hide = () => setPos(null);
  // เลื่อนหน้าแล้วกล่องไม่ตามป้าย → ปิดไปเลย
  useEffect(() => {
    if (!pos) return;
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [pos]);

  return (
    <span
      tabIndex={0}
      aria-label={`ฉายา ${label}`}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      className={`relative inline-flex max-w-full rounded-control ${className}`}
    >
      {children}
      {pos && (
        <ModalPortal>
          <span
            role="tooltip"
            className="pointer-events-none fixed z-[90] w-max max-w-[240px] -translate-y-full rounded-control border border-line bg-surface px-2.5 py-1.5 text-left text-xs font-medium leading-snug text-fg shadow-pop animate-fade-in"
            style={{ left: pos.left, top: pos.top }}
          >
            {label}
          </span>
        </ModalPortal>
      )}
    </span>
  );
}

/** รูปสติกเกอร์ — รูปที่แอดมินอัปโหลด หรืออีโมจิชั่วคราว */
export function StickerFace({ sticker, size = 40 }: { sticker: Pick<ShopSticker, 'name' | 'imageUrl' | 'emoji'>; size?: number }) {
  if (sticker.imageUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={sizedSrc(sticker.imageUrl, size)} alt={sticker.name} width={size} height={size} loading="lazy" decoding="async" className="object-contain" style={{ width: size, height: size }} />;
  }
  return (
    <span role="img" aria-label={sticker.name} className="inline-flex items-center justify-center leading-none" style={{ width: size, height: size, fontSize: size * 0.8 }}>
      {sticker.emoji}
    </span>
  );
}

export function Avatar({ src, name, size = 40 }: { src: string | null; name: string; size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={sizedSrc(src, size) || DEFAULT_AVATAR}
      alt={name}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className="shrink-0 rounded-full object-cover"
      style={{ width: size, height: size }}
    />
  );
}

/** จำนวนดาวที่คำคมได้รับ */
export function StarCount({ count }: { count: number }) {
  return count > 0 ? (
    <Badge tone="warning" className="w-fit">
      <Star className="h-3.5 w-3.5 fill-current" aria-hidden /> {count} ดาว
    </Badge>
  ) : (
    <span className="text-xs text-fg-muted">ยังไม่มีดาว เป็นคนแรกเลย</span>
  );
}

/** สีของตัวเลือกเพื่อน — เดิมแยกตามโหมด (ฉายา = ม่วง, ตู้กาชา = ชมพู) ตอนนี้ใช้สีบทบาทเดียวกันทั้งสองโหมด */
const PICKER_ACCENT = {
  violet: { cardOn: 'bg-primary-soft', badge: 'bg-primary text-on-primary', name: 'text-primary-soft-fg' },
  pink: { cardOn: 'bg-primary-soft', badge: 'bg-primary text-on-primary', name: 'text-primary-soft-fg' },
} as const;

/** จำนวนเพื่อนแนะนำใต้ช่องค้นหา */
const SUGGEST_COUNT = 5;

/**
 * เลือกเพื่อน: ช่องค้นหา (พิมพ์แล้วรายชื่อเด้งลงมา) + เพื่อนแนะนำ 5 คน
 * แนะนำ = รุ่นเดียวกับเราก่อน แล้วคนที่มีฉายา/สติกเกอร์น้อยก่อน (ยังไม่ค่อยมีใครตั้งให้)
 * เลือกแล้ว ช่องค้นหาเปลี่ยนเป็นการ์ดเพื่อนที่เลือก กด "ค้นหา" เพื่อเลือกคนใหม่
 */
export function FriendPicker({
  quotes,
  selectedId,
  onSelect,
  accent = 'violet',
}: {
  quotes: ShopQuote[];
  selectedId: number | null;
  onSelect: (userId: number) => void;
  accent?: keyof typeof PICKER_ACCENT;
}) {
  const a = PICKER_ACCENT[accent];
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [searching, setSearching] = useState(false);

  const friends = quotes.filter((x) => !x.isMine);
  const myGen = quotes.find((x) => x.isMine)?.generation ?? null;
  const selected = friends.find((x) => x.userId === selectedId) ?? null;

  const keyword = q.trim().toLowerCase();
  const results = friends.filter(
    (x) => !keyword || x.name.toLowerCase().includes(keyword) || (x.generation ?? '').toLowerCase().includes(keyword)
  );

  const weight = (x: ShopQuote) => x.titles.length + x.placements.length;
  const suggested = [...friends]
    .sort(
      (x, y) =>
        Number(Boolean(myGen) && y.generation === myGen) - Number(Boolean(myGen) && x.generation === myGen) ||
        weight(x) - weight(y) ||
        x.name.localeCompare(y.name, 'th')
    )
    .slice(0, SUGGEST_COUNT);

  function pick(id: number) {
    onSelect(id);
    setQ('');
    setOpen(false);
    setSearching(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && open && results[active]) {
      e.preventDefault();
      pick(results[active].userId);
    } else if (e.key === 'Escape') {
      setOpen(false);
      if (selected) setSearching(false);
    }
  }

  const showSearch = !selected || searching;

  return (
    <div className="space-y-2.5">
      {showSearch ? (
        <div className="relative">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden />
            <input
              value={q}
              autoFocus={searching}
              onChange={(e) => {
                setQ(e.target.value);
                setOpen(true);
                setActive(0);
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => {
                setOpen(false);
                if (selected) setSearching(false);
              }}
              onKeyDown={onKeyDown}
              role="combobox"
              aria-expanded={open}
              aria-controls="friend-picker-list"
              aria-autocomplete="list"
              placeholder="พิมพ์ชื่อเพื่อน หรือรุ่น"
              className={cx(inputClass, 'rounded-full py-2 pl-9')}
            />
          </label>

          {open && (
            <ul
              id="friend-picker-list"
              role="listbox"
              className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-[248px] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface p-1.5 shadow-pop animate-fade-in"
            >
              {results.length === 0 ? (
                <li className="px-3 py-3 text-sm text-fg-muted">ไม่พบเพื่อนชื่อ &ldquo;{q.trim()}&rdquo;</li>
              ) : (
                results.map((x, i) => (
                  <li key={x.userId} role="option" aria-selected={i === active}>
                    <button
                      type="button"
                      // กันช่องค้นหาเสียโฟกัสก่อนคลิกติด
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => pick(x.userId)}
                      className={`flex w-full items-center gap-2.5 rounded-control px-2 py-1.5 text-left cursor-pointer ${i === active ? 'bg-surface-2' : ''}`}
                    >
                      <Avatar src={x.avatarUrl} name={x.name} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-fg">{x.name}</span>
                        <span className="block truncate text-xs text-fg-muted">
                          {x.generation ?? 'ไม่ระบุรุ่น'} · ฉายา {x.titles.length}
                        </span>
                      </span>
                      {selectedId === x.userId && <Check className={`h-4 w-4 shrink-0 ${a.name}`} strokeWidth={3} aria-hidden />}
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
      ) : (
        <div className={`flex items-center gap-3 rounded-control px-3 py-2 animate-fade-in ${a.cardOn}`}>
          <span className="relative">
            <Avatar src={selected.avatarUrl} name={selected.name} size={44} />
            <span
              className={`absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-surface ${a.badge}`}
              aria-hidden
            >
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block break-words text-sm font-semibold ${a.name}`}>{selected.name}</span>
            <span className="block truncate text-xs text-fg-muted">{selected.generation ?? 'ไม่ระบุรุ่น'}</span>
          </span>
          <button type="button" onClick={() => setSearching(true)} className={buttonClass('secondary', 'sm', 'shrink-0 cursor-pointer')}>
            <Search className="h-3.5 w-3.5" aria-hidden />
            ค้นหา
          </button>
        </div>
      )}

      {suggested.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-fg-muted">
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
            แนะนำ
          </span>
          {suggested.map((x) => {
            const on = selectedId === x.userId;
            return (
              <button
                key={x.userId}
                type="button"
                onClick={() => pick(x.userId)}
                aria-pressed={on}
                title={`${x.name}${x.generation ? ` · ${x.generation}` : ''}`}
                // มือถือ: สูง 36px ให้นิ้วแตะง่าย · จอใหญ่คงขนาดเดิม
                className={`inline-flex max-w-[150px] items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-sm font-medium transition-[background-color,box-shadow,color] cursor-pointer max-lg:min-h-9 max-lg:pl-1 max-lg:pr-3 ${
                  on ? 'border-transparent bg-brand text-on-primary shadow-glow-sm' : 'border-line bg-surface text-fg-muted hover:bg-surface-2 hover:text-fg'
                }`}
              >
                <Avatar src={x.avatarUrl} name={x.name} size={22} />
                <span className="truncate">{x.name.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export type RarityFilterValue = 'all' | StickerRarity;
const RARITIES = Object.keys(RARITY_STYLE) as StickerRarity[];

export function filterByRarity<T extends Pick<ShopSticker, 'rarity'>>(items: T[], filter: RarityFilterValue): T[] {
  return filter === 'all' ? items : items.filter((s) => s.rarity === filter);
}

/** ปุ่มกรองสติกเกอร์ตามระดับ (ทั้งหมด / R / SR / SSR) พร้อมจำนวน — ใช้ทั้งกล่องเลือกสติกเกอร์และอัลบั้ม */
export function RarityFilter({
  items,
  value,
  onChange,
}: {
  items: Pick<ShopSticker, 'rarity'>[];
  value: RarityFilterValue;
  onChange: (value: RarityFilterValue) => void;
}) {
  const options: RarityFilterValue[] = ['all', ...RARITIES];
  return (
    <div role="group" aria-label="กรองตามระดับสติกเกอร์" className="flex flex-wrap gap-1.5">
      {options.map((r) => {
        const on = value === r;
        const n = filterByRarity(items, r).length;
        // มือถือ: ระดับที่มี 0 ชิ้นดูเหมือนปุ่มเสีย → ซ่อนไปเลย (ยกเว้น "ทั้งหมด" และอันที่เลือกอยู่) · จอใหญ่คงเป็นปุ่มจางเหมือนเดิม
        const emptyHidden = n === 0 && !on && r !== 'all' ? 'max-lg:hidden' : '';
        return (
          <button
            key={r}
            type="button"
            aria-pressed={on}
            disabled={n === 0 && !on}
            onClick={() => onChange(r)}
            // มือถือ: สูง 36px ให้นิ้วแตะง่าย · จอใหญ่คงขนาดเดิม
            className={`${emptyHidden} inline-flex min-h-8 items-center gap-1 rounded-full border px-3 text-sm font-medium transition-[background-color,box-shadow,color] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 max-lg:min-h-9 ${
              on ? 'border-transparent bg-brand text-on-primary shadow-glow-sm' : 'border-line bg-surface text-fg-muted hover:bg-surface-2 hover:text-fg'
            }`}
          >
            {r === 'all' ? 'ทั้งหมด' : RARITY_STYLE[r].label}{' '}
            <span className={cx('font-normal tabular-nums', on ? 'text-on-primary' : 'text-fg-subtle')}>{n}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * แถวเลื่อนแนวนอน — ของมากแค่ไหนกล่องก็สูงเท่าเดิม (มือถือปัดได้ · จอใหญ่มีปุ่มลูกศร)
 * ลูกศรโผล่เฉพาะฝั่งที่ยังเลื่อนต่อได้
 */
export function ScrollTray({ label, children }: { label: string; children: React.ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });

  const update = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdge((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    // ดูทั้งกล่องนอก (จอเปลี่ยนขนาด) และแถวใน (จำนวนชิ้นเปลี่ยนตอนกรอง) — เรียก update ครั้งแรกตอนเริ่มสังเกตเอง
    const ro = new ResizeObserver(update);
    if (scroller.current) ro.observe(scroller.current);
    if (content.current) ro.observe(content.current);
    return () => ro.disconnect();
  }, [update]);

  const go = (dir: 1 | -1) => {
    const el = scroller.current;
    el?.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  };
  const arrow =
    'absolute top-1/2 z-[1] flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-control bg-surface text-fg shadow-card transition-colors hover:bg-surface-2 cursor-pointer';

  return (
    <div className="relative">
      <div ref={scroller} onScroll={update} role="region" aria-label={label} className="overflow-x-auto overscroll-x-contain [scrollbar-width:thin]">
        {/* เผื่อที่บน/ข้างให้กรอบเลือก (ring) และป้ายติ๊กถูกที่ยื่นออกนอกการ์ด ไม่โดนตัด */}
        <div ref={content} className="flex w-max gap-2 px-1.5 pb-2 pt-2">
          {children}
        </div>
      </div>
      {edge.left && (
        <button type="button" onClick={() => go(-1)} aria-label="เลื่อนไปทางซ้าย" className={`${arrow} -left-1`}>
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
      )}
      {edge.right && (
        <button type="button" onClick={() => go(1)} aria-label="เลื่อนไปทางขวา" className={`${arrow} -right-1`}>
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

export type StickerAlbumTab = 'mine' | 'machine';
type AlbumSticker = ShopOverview['album'][number];

/** นับความคืบหน้าอัลบั้มจากแบบที่ยังอยู่ในตู้ (แบบที่เลิกจำหน่ายแล้วไม่นับ) — ใช้ทั้งปุ่มในหน้าและในป๊อปอัป */
export function albumProgress(album: AlbumSticker[]) {
  const machine = album.filter((s) => s.active);
  return { owned: machine.filter((s) => s.owned).length, total: machine.length };
}

/**
 * อัลบั้มสติกเกอร์แบบป๊อปอัป
 * - ของฉัน: แบบที่สุ่มได้แล้ว (รวมแบบที่เลิกจำหน่ายแล้วแต่ยังมีอยู่)
 * - ทั้งหมดในตู้: ทุกแบบที่ตู้เปิดให้สุ่ม แบบที่ยังไม่เคยได้เป็นเงาดำ ชื่อ ??? (บอกแค่ระดับ R/SR/SSR)
 */
export function StickerAlbumDialog({
  album,
  freshIds,
  initialTab,
  onClose,
}: {
  album: AlbumSticker[];
  freshIds: Set<number>;
  initialTab: StickerAlbumTab;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<StickerAlbumTab>(initialTab);
  const [rarity, setRarity] = useState<RarityFilterValue>('all');
  const owned = album.filter((s) => s.owned);
  const machine = album.filter((s) => s.active);
  const progress = albumProgress(album);
  const tabItems = tab === 'mine' ? owned : machine;
  const list = filterByRarity(tabItems, rarity);
  const tabs: [StickerAlbumTab, string][] = [
    ['mine', `ของฉัน · ${owned.length}`],
    ['machine', `ทั้งหมดในตู้ · ${machine.length}`],
  ];

  return (
    <GameDialog
      titleId="sticker-album-title"
      title={
        <>
          <IconTile icon={Album} tone="cyan" size="sm" /> อัลบั้มสติกเกอร์
        </>
      }
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* แท็บแคปซูล: เลือกอยู่ = พื้นไล่สีแบรนด์ + แสงเรือง */}
        <div role="tablist" aria-label="มุมมองอัลบั้ม" className="grid grid-cols-2 gap-1 rounded-full bg-surface-2 p-1">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`min-h-9 rounded-full px-2 text-sm font-semibold transition-[background-color,box-shadow,color] cursor-pointer ${
                tab === key ? 'bg-brand text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface hover:text-fg'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-muted">
            สะสมแล้ว {progress.owned} / {progress.total} แบบในตู้
            {progress.total > 0 && progress.owned === progress.total && ' · ครบทุกแบบแล้ว!'}
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-vivid transition-all"
              style={{ width: `${progress.total ? (progress.owned / progress.total) * 100 : 0}%` }}
            />
          </div>
        </div>

        {tabItems.length > 0 && <RarityFilter items={tabItems} value={rarity} onChange={setRarity} />}

        {list.length === 0 ? (
          <div className="rounded-control bg-surface-2 py-8 text-center">
            <Gift className="mx-auto mb-1 h-6 w-6 text-fg-muted" strokeWidth={1.5} aria-hidden />
            <p className="text-sm text-fg-muted">
              {tabItems.length > 0 && rarity !== 'all'
                ? `ไม่มีสติกเกอร์ระดับ ${RARITY_STYLE[rarity].label} ในแท็บนี้`
                : tab === 'mine'
                  ? 'ยังไม่มีสติกเกอร์ ลองหมุนตู้ก่อน'
                  : 'ตู้ยังไม่มีสติกเกอร์ รอแอดมินเติม'}
            </p>
          </div>
        ) : (
          <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
            {list.map((s) =>
              s.owned ? (
                <li
                  key={s.id}
                  className={`relative flex flex-col items-center gap-1 rounded-control p-2.5 text-center ${RARITY_UI[s.rarity].tile} ${
                    freshIds.has(s.id) ? 'animate-shop-pop' : ''
                  }`}
                  title={s.quantity > 0 ? `${s.name} · เหลือ ${s.quantity} ชิ้น` : `${s.name} · ใช้หมดแล้ว (ยังนับว่าสะสมแล้ว)`}
                >
                  <StickerFace sticker={s} size={44} />
                  <span className="line-clamp-2 w-full break-words text-xs font-medium text-fg">{s.name}</span>
                  {/* การ์ดแคบ: ไม่ให้ป้ายบีบจนตัวอักษรตกบรรทัด — ล้นแล้วขึ้นบรรทัดใหม่ทั้งป้าย · mt-auto = ป้ายชิดล่างการ์ดเท่ากันทุกใบ */}
                  <span className="mt-auto flex flex-wrap items-center justify-center gap-1 [&>span]:shrink-0 [&>span]:whitespace-nowrap">
                    <span className={RARITY_UI[s.rarity].badge}>{RARITY_STYLE[s.rarity].label}</span>
                    {/* ใช้หมดแล้วยังสะสมอยู่ (สีปกติ) แค่บอกว่าเหลือ 0 — ตัดสินใจโดยผู้ใช้ 15 ธ.ค. 2569 */}
                    <span className={`${SHOP_BADGE} tabular-nums ${s.quantity > 0 ? 'bg-fg text-surface' : 'bg-surface text-fg-muted'}`}>
                      {s.quantity > 0 ? `×${s.quantity}` : 'เหลือ 0'}
                    </span>
                  </span>
                  {freshIds.has(s.id) && <span className={`${SHOP_BADGE} absolute -right-1 -top-1 bg-brand text-on-primary`}>ใหม่!</span>}
                  {!s.active && <Lock className="absolute left-1.5 top-1.5 h-3 w-3 text-fg-muted" aria-label="เลิกจำหน่ายแล้ว" />}
                </li>
              ) : (
                // ยังไม่เคยสุ่มได้: เงาดำ + ??? — ไม่ใส่ชื่อจริงใน alt/title ด้วย
                <li key={s.id} title="ยังไม่เคยสุ่มได้" className="flex flex-col items-center gap-1 rounded-control bg-surface-2 p-2.5 text-center">
                  {/* เงาดำแบบเดียวกันทั้งอีโมจิ (R) และรูปที่อัปโหลด (SR/SSR): filter บนกล่อง inline-flex ให้มีผลกับ <img> ข้างในด้วย
                      (เดิมเป็น span inline ธรรมดา รูปอัปโหลดขึ้นเป็นกล่องว่าง) */}
                  <span className="inline-flex opacity-70" style={{ filter: 'brightness(0)' }} aria-hidden>
                    <StickerFace sticker={{ ...s, name: '???' }} size={44} />
                  </span>
                  <span className="w-full truncate text-xs font-medium tracking-widest text-fg-muted">???</span>
                  <span className={`${RARITY_UI[s.rarity].badge} mt-auto`}>{RARITY_STYLE[s.rarity].label}</span>
                </li>
              )
            )}
          </ul>
        )}

        {tab === 'machine' && progress.owned < progress.total && (
          <p className="text-center text-xs text-fg-muted">ช่องสีดำคือแบบที่ยังไม่เคยสุ่มได้ — หมุนตู้เพื่อเปิดดู</p>
        )}
      </div>
    </GameDialog>
  );
}

/** ป๊อปอัปกติกาเพิ่มเติม — รวมกติกาทั้ง 3 ส่วน ส่วนที่เปิดอยู่ขึ้นก่อน */
export function RulesDialog({
  sections,
  onClose,
}: {
  sections: { id: string; icon: LucideIcon; title: string; items: string[]; active?: boolean }[];
  onClose: () => void;
}) {
  // วิธีหาแต้มขึ้นก่อนเสมอ ตามด้วยโหมดที่กำลังเล่น
  const ordered = [...sections].sort(
    (x, y) => Number(y.id === 'earn') * 2 + Number(Boolean(y.active)) - (Number(x.id === 'earn') * 2 + Number(Boolean(x.active)))
  );
  return (
    <GameDialog
      titleId="shop-rules-title"
      title={
        <>
          <IconTile icon={CircleHelp} tone="brand" size="sm" />
          วิธีเล่น
        </>
      }
      onClose={onClose}
      footer={
        <button onClick={onClose} className={buttonClass('primary', 'md', 'w-full cursor-pointer')}>
          เข้าใจแล้ว ไปเล่นกัน!
        </button>
      }
    >
      <div className="divide-y divide-line">
        {ordered.map((sec) => (
          <section key={sec.id} className="py-4 first:pt-0 last:pb-0">
            <h3 className="flex flex-wrap items-center gap-2.5 text-base font-semibold text-fg">
              <IconTile icon={sec.icon} tone={sec.id === 'earn' ? 'amber' : sec.id === 'stickers' ? 'pink' : 'brand'} size="sm" />
              {sec.title}
              {sec.active && (
                <Badge tone="brand">
                  <Play className="h-3 w-3 fill-current" aria-hidden />
                  กำลังเล่น
                </Badge>
              )}
            </h3>
            <ul className="mt-2 space-y-1.5">
              {sec.items.map((it) => (
                <li key={it} className="flex gap-2 text-sm leading-relaxed text-fg">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-vivid" aria-hidden />
                  {it}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </GameDialog>
  );
}

/* ── ตำแหน่งสติกเกอร์รอบการ์ด ──────────────────────────────────────────
 * เจ้าของเว็บ (28 ธ.ค. 2569): "สติกเกอร์มันทับกันทั้งๆ ที่ยังมีที่ว่างอยู่ เอาให้อุดที่ว่างเต็มค่อยเอามาทับ"
 * เดิมใช้ช่องตายตัว 12 ช่อง (% ของความสูง) + สูตรวนขอบ → ชิ้นที่ 13+ ทับชิ้นเดิมได้แม้ขอบยังว่าง
 * ตอนนี้: วัดขนาดการ์ดจริง → แบ่งขอบเป็นช่องที่ไม่ทับกัน (ซ้าย/ขวา/บน/ล่าง เว้นแค่มุมปุ่มปิด — เจ้าของเว็บสั่ง
 * "เว้นไว้ตรงแค่ปุ่มกดปิด") → ช่องไม่พอค่อยย่อสติกเกอร์ลง → ย่อสุดแล้วยังไม่พอ จึงเริ่มซ้อนชั้นที่ 2
 * ขอบล่างช่วงกลาง (ปุ่มให้ดาว/ข้อความดาว) ยังวางได้ แต่ดันออกนอกการ์ดจนกินเข้ามาไม่เกิน BOTTOM_INSET px ไม่บังปุ่ม
 * ทุกอย่างคำนวณจากลำดับ ไม่สุ่ม — เปิดกี่ครั้งก็แปะที่เดิม (ตราบที่ขนาดการ์ดเท่าเดิม)
 */
type ScatterCell = { edge: 'left' | 'right' | 'top' | 'bottom'; at: number; max: number; shift: number; lo: number; hi: number };
/** ตำแหน่งสติกเกอร์ 1 ชิ้น: px จากมุมซ้ายบนของการ์ด (ติดลบ = ยื่นออกนอกการ์ด) */
type ScatterSpot = { x: number; y: number; size: number; rot: number };

const SCATTER_MAX = 60; // ขนาดใหญ่สุด (px) ที่สเกล 1
const SCATTER_GAP = 8; // ระยะห่างขั้นต่ำระหว่างช่อง
const SCATTER_SCALES = [1, 0.86, 0.74]; // ช่องไม่พอ → ย่อทีละขั้นก่อนยอมให้ซ้อน
const AVOID_TOP_RIGHT = 60; // ปุ่มปิดป๊อปอัปหนังสือรุ่น (right-3 top-3 ขนาด 40px) + ระยะเผื่อ
const BOTTOM_KEEP_HALF = 120; // ครึ่งความกว้างโซนปุ่มให้ดาว / ข้อความดาว กลางขอบล่าง
const BOTTOM_INSET = 16; // ในโซนนั้น สติกเกอร์กินเข้ามาในการ์ดได้ไม่เกินนี้ (การ์ดมี padding 24px)

/** เลขสุ่มเทียมแบบตายตัวจากลำดับชิ้น (ให้ขนาด/มุมเอียงคละกันแต่เหมือนเดิมทุกครั้ง) */
function scatterHash(i: number, salt: number) {
  return Math.abs(Math.imul(i + 1, 2654435761) ^ Math.imul(salt + 7, 40503)) >>> 0;
}

type SpreadPoint = { at: number; shift: number; lo: number; hi: number };
/** แบ่งช่วง [a, b] (จุดเริ่มกล่องขนาด max) เป็นช่องห่างกันอย่างน้อย step — กระจายเต็มช่วงเท่าๆ กัน
 *  lo/hi = ขอบเขตของช่วง ใช้จำกัดชั้นที่ซ้อน ไม่ให้เลื่อนเข้าโซนปุ่มปิด/ปุ่มให้ดาว */
function spreadAlong(a: number, b: number, step: number): SpreadPoint[] {
  if (b < a) return [];
  const n = Math.floor((b - a) / step) + 1;
  if (n === 1) return [{ at: (a + b) / 2, shift: step / 2, lo: a, hi: b }];
  const gap = (b - a) / (n - 1);
  return Array.from({ length: n }, (_, k) => ({ at: a + k * gap, shift: gap / 2, lo: a, hi: b }));
}

/** ช่องรอบขอบทั้งหมดที่สเกลนี้ เรียงตามเข็มนาฬิกา: บน → ขวา → ล่าง → ซ้าย (out = สัดส่วนที่ยื่นออกนอกการ์ด) */
function scatterCells(w: number, h: number, out: number, scale: number, closeCorner: boolean): ScatterCell[] {
  const max = Math.round(SCATTER_MAX * scale);
  const step = max + SCATTER_GAP;
  const overhang = Math.round(max * 0.3); // มุมการ์ด: ช่องแรก/สุดท้ายของขอบข้างยื่นเลยมุมได้นิดหน่อย
  const inner = Math.ceil(max * (1 - 0.45 * out)); // ขอบข้างกินเข้าไปในการ์ดลึกสุดเท่านี้ — ขอบบน/ล่างเริ่มถัดจากนี้
  const vEnd = h - max + overhang;
  const hStart = inner + SCATTER_GAP;
  const hEnd = w - inner - SCATTER_GAP - max; // ขอบบน/ล่างจบก่อนขอบขวากินเข้ามา (สมมาตรกับซ้าย)
  const tag = (edge: ScatterCell['edge'], list: SpreadPoint[]) => list.map((c) => ({ edge, max, ...c }));

  return [
    // มุมขวาบน: มีปุ่มปิด = เว้นว่าง · ไม่มี (การ์ดหน้าละลายแต้ม) = วางได้ถึงมุมเหมือนมุมอื่น
    ...tag('top', spreadAlong(hStart, closeCorner ? w - AVOID_TOP_RIGHT - max : hEnd, step)),
    ...tag('right', spreadAlong(closeCorner ? AVOID_TOP_RIGHT : -overhang, vEnd, step)),
    ...tag('bottom', spreadAlong(hStart, hEnd, step).reverse()),
    ...tag('left', spreadAlong(-overhang, vEnd, step).reverse()),
  ];
}

/** ลำดับหยิบช่องแบบกระจาย (ก้าวอัตราส่วนทองรอบขอบ) — 3–4 ชิ้นแรกก็อยู่คนละด้านกันแล้ว */
function spreadOrder(n: number): number[] {
  const used = new Array<boolean>(n).fill(false);
  const order: number[] = [];
  for (let k = 0; k < n; k++) {
    let j = Math.floor(((k * 0.6180339887) % 1) * n);
    while (used[j]) j = (j + 1) % n;
    used[j] = true;
    order.push(j);
  }
  return order;
}

/** ตำแหน่งทุกชิ้น: เต็มขอบแบบไม่ทับก่อน (ย่อได้ 2 ขั้น) แล้วจึงซ้อนชั้นถัดไปเยื้องครึ่งช่อง */
export function layoutScatter(count: number, w: number, h: number, out: number, closeCorner = true): ScatterSpot[] {
  if (count <= 0 || w <= 0 || h <= 0) return [];
  let cells: ScatterCell[] = [];
  for (const scale of SCATTER_SCALES) {
    cells = scatterCells(w, h, out, scale, closeCorner);
    if (cells.length >= count) break;
  }
  if (cells.length === 0) return [];
  const order = spreadOrder(cells.length);

  return Array.from({ length: count }, (_, i) => {
    const layer = Math.floor(i / cells.length); // 0 = ไม่ทับใคร · 1+ = ซ้อนทับ (ขอบเต็มแล้วเท่านั้น)
    const cell = cells[order[i % cells.length]];
    const size = Math.round(cell.max * (0.82 + (scatterHash(i, 1) % 19) / 100)); // 82–100% ของช่อง
    const rot = (scatterHash(i, 2) % 25) - 12; // −12…12 องศา
    // ยื่นออกนอกการ์ด: ขอบซ้าย/ขวาบนมือถือยื่นน้อย (การ์ดชิดขอบจอ) · ขอบบน/ล่างยังมีที่ว่างเหนือ/ใต้การ์ด ยื่นเต็มได้
    const o = cell.edge === 'top' || cell.edge === 'bottom' ? 1 : out;
    const jitter = ((scatterHash(i, 3) % 7) - 3) * o;
    const poke = Math.round(size * 0.45 * o + jitter + (layer > 0 ? size * 0.2 * o : 0));
    // ชั้นซ้อน: เยื้องครึ่งช่องไปทางที่ยังอยู่ในช่วงขอบเดิม (ไม่ล้นเข้าโซนปุ่ม)
    const shifted = layer > 0 ? cell.at + (layer % 2 ? 1 : -1) * cell.shift : cell.at;
    const along = Math.min(cell.hi, Math.max(cell.lo, shifted)) + (cell.max - size) / 2;
    switch (cell.edge) {
      case 'left':
        return { x: -poke, y: along, size, rot };
      case 'right':
        return { x: w - size + poke, y: along, size, rot };
      case 'top':
        return { x: along, y: -poke, size, rot };
      default: {
        // ช่วงกลางขอบล่าง = ปุ่มให้ดาว: ดันลงนอกการ์ดจนกินเข้ามาไม่เกิน BOTTOM_INSET
        const nearButton = Math.abs(along + size / 2 - w / 2) < BOTTOM_KEEP_HALF + size / 2;
        const p = nearButton ? Math.max(poke, size - BOTTOM_INSET) : poke;
        return { x: along, y: h - size + p, size, rot };
      }
    }
  });
}

/**
 * มือถือ (contained): ช่อง "ปลอดภัย" ที่ไม่ทับชื่อ/ป้าย/คำคม — ข้างรูปโปรไฟล์ 4 ช่อง + มุมล่างข้างจำนวนดาว 2 ช่อง
 * (เดิมบีบช่องของจอใหญ่ให้อยู่ในกรอบ พอเกิน ~6 ชิ้นสติกเกอร์ตกไปทับข้อความคำคม)
 * ชิ้นที่เกินช่องแสดงเป็นป้าย "+N" แทน — ดูครบได้ในรายการ "สติกเกอร์จากเพื่อน" ด้านล่างการ์ด
 * top: 'bottom' = ชิดขอบล่างการ์ด (คำนวณจากขนาดสติกเกอร์) · x = ระยะจากขอบซ้าย/ขวาเข้ามาในการ์ด
 */
const MOBILE_SAFE_SLOTS: { top: number | 'bottom'; side: 'left' | 'right'; x: number }[] = [
  { top: 0, side: 'left', x: 0 },
  { top: 0, side: 'right', x: 0 },
  { top: 60, side: 'left', x: 18 },
  { top: 60, side: 'right', x: 18 },
  { top: 'bottom', side: 'left', x: 0 },
  { top: 'bottom', side: 'right', x: 0 },
];
const MOBILE_SAFE_SCALE = 0.75; // มือถือ: ย่อสติกเกอร์ลง ไม่ยื่นออกขอบการ์ด

/** ตำแหน่งบนมือถือแบบ contained: วางในช่องปลอดภัยตามลำดับ (ไม่เกินจำนวนช่อง) */
function layoutMobileSafe(count: number, w: number, h: number): ScatterSpot[] {
  return MOBILE_SAFE_SLOTS.slice(0, Math.max(0, count)).map((slot, i) => {
    const size = Math.round(SCATTER_MAX * MOBILE_SAFE_SCALE * (0.82 + (scatterHash(i, 1) % 19) / 100));
    const rot = (scatterHash(i, 2) % 25) - 12;
    const y = slot.top === 'bottom' ? h - size + 6 : slot.top;
    const x = slot.side === 'left' ? slot.x : w - size - slot.x;
    return { x, y, size, rot };
  });
}

/** สติกเกอร์ 1 ชิ้นที่ถูกแปะบนคำคม (มี placementId/fromName เมื่อรู้ว่าใครแปะ) */
export type ScatterPiece = Pick<ShopSticker, 'id' | 'name' | 'imageUrl' | 'emoji'> & {
  placementId?: number;
  fromName?: string | null;
};

/** ตัวเลือกให้เจ้าของคำคมลบสติกเกอร์ (ส่งมาเฉพาะป๊อปอัปการ์ดของตัวเอง) */
export interface StickerRemoval {
  cost: number;
  refund: number;
  canAfford: boolean;
  /** true = ลบสำเร็จ (ผู้เรียกอัปเดตข้อมูลเอง) · ข้อความ = ไม่สำเร็จ ให้โชว์ในกล่องยืนยัน · false = ไม่สำเร็จ แจ้งเองแล้ว */
  onRemove: (placementId: number) => Promise<boolean | string>;
}

/**
 * สติกเกอร์จากเพื่อน แปะกระจายตามขอบการ์ดป๊อปอัป — ชี้/แตะเพื่อดูชื่อและคนแปะ
 * การ์ดของตัวเอง (ส่ง removal) มีปุ่ม "ลบออก" พร้อมยืนยันก่อนหักแต้ม แบบเดียวกับลบฉายา
 * ใช้ในป๊อปอัปหนังสือรุ่นและหน้าละลายแต้ม: วางไว้ในกรอบนอกที่ไม่ตัดขอบ (relative) เพื่อให้ยื่นออกนอกการ์ดได้
 */
export function StickerScatter({
  pieces,
  removal,
  closeCorner = true,
  contained = false,
  moreHref,
}: {
  pieces?: ScatterPiece[];
  removal?: StickerRemoval;
  /** การ์ดมีปุ่มปิดที่มุมขวาบน (ป๊อปอัปหนังสือรุ่น) — เว้นมุมนั้นไว้ */
  closeCorner?: boolean;
  /** true = จอเล็กกว่า lg วางสติกเกอร์เฉพาะช่องที่ไม่ทับข้อความ (ย่อลง ไม่ยื่นออกขอบ) · จอใหญ่ใช้ layoutScatter รอบการ์ดเหมือนเดิม — ใช้ในหน้าละลายแต้ม */
  contained?: boolean;
  /** (contained) ลิงก์ของป้าย "+N" บนมือถือ — พาไปรายการสติกเกอร์ทั้งหมด */
  moreHref?: string;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [confirmIdx, setConfirmIdx] = useState<number | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  // ขนาดการ์ดจริง (วัดจากกรอบ absolute inset-0) + สัดส่วนที่ยื่นออกนอกการ์ด (มือถือการ์ดชิดขอบจอ ยื่นแค่ 0.45)
  const boxRef = useRef<HTMLDivElement>(null);
  // lg = จอตั้งแต่ 1024px (contained ใช้ช่องปลอดภัยเฉพาะจอเล็กกว่านี้)
  const [box, setBox] = useState<{ w: number; h: number; out: number; lg: boolean } | null>(null);
  const hasPieces = Boolean(pieces && pieces.length > 0);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      const out = window.innerWidth >= 640 ? 1 : 0.45;
      const lg = window.innerWidth >= 1024;
      setBox((prev) => (prev && prev.w === w && prev.h === h && prev.out === out && prev.lg === lg ? prev : { w, h, out, lg }));
    };
    const ro = new ResizeObserver(measure); // เรียก measure ครั้งแรกเองหลัง observe
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [hasPieces]);

  // กล่องข้อมูลเปิดอยู่ แล้วแตะที่อื่น (นอกสติกเกอร์/กล่อง) → ปิด — มือถือไม่มี hover ให้เลื่อนออก
  // เดิมต้องแตะสติกเกอร์ตัวเดิมซ้ำถึงจะปิด กล่องเลยค้างบังการ์ด
  const anyOpen = activeIdx !== null || confirmIdx !== null;
  useEffect(() => {
    if (!anyOpen) return;
    const onDown = (e: PointerEvent) => {
      if (boxRef.current?.contains(e.target as Node)) return;
      setActiveIdx(null);
      setConfirmIdx(null);
      setRemoveError(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [anyOpen]);

  if (!pieces || pieces.length === 0) return null;

  // แสดงครบทุกชิ้น (ใหม่สุดก่อน ตามที่ API เรียงมา) — ตำแหน่งจาก layoutScatter (เต็มขอบก่อนค่อยซ้อน)
  const shown = pieces;
  // มือถือ (contained): วางได้เท่าจำนวนช่องปลอดภัย · ถ้าเกิน เว้นช่องสุดท้ายไว้ให้ป้าย "+N"
  const mobileSafe = contained && box !== null && !box.lg;
  const mobileOverflow = mobileSafe && shown.length > MOBILE_SAFE_SLOTS.length;
  const mobileVisible = mobileOverflow ? MOBILE_SAFE_SLOTS.length - 1 : MOBILE_SAFE_SLOTS.length;
  const spots = !box
    ? []
    : mobileSafe
      ? layoutMobileSafe(Math.min(shown.length, mobileVisible), box.w, box.h)
      : layoutScatter(shown.length, box.w, box.h, box.out, closeCorner);

  function close() {
    setActiveIdx(null);
    setConfirmIdx(null);
    setRemoveError(null);
  }

  async function confirmRemove(placementId: number) {
    if (!removal || removingId !== null) return;
    setRemovingId(placementId);
    try {
      const result = await removal.onRemove(placementId);
      if (result === true) close();
      else if (typeof result === 'string') setRemoveError(result);
    } finally {
      setRemovingId(null);
    }
  }

  return (
    // ตำแหน่งคำนวณจากขนาดการ์ดจริง (วัดแล้วค่อยวาด จึงไม่กระพริบ) — contained บนจอเล็กกว่า lg ใช้ช่องปลอดภัย (MOBILE_SAFE_SLOTS)
    <div ref={boxRef} className="pointer-events-none absolute inset-0 z-[5]" aria-label="สติกเกอร์จากเพื่อน">
      {box && shown.map((piece, i) => {
        const spot = spots[i];
        if (!spot) return null;
        const open = activeIdx === i || confirmIdx === i;
        const confirming = confirmIdx === i;
        const canRemove = Boolean(removal && piece.placementId);
        const below = spot.y < box.h * 0.2; // แถวบนโชว์กล่องข้อมูลด้านล่าง ไม่ให้พ้นจอ
        const alignRight = spot.x + spot.size / 2 > box.w / 2;
        return (
          <div
            key={piece.placementId ?? `${piece.id}-${i}`}
            className={`group pointer-events-auto absolute animate-shop-pop ${open ? 'z-20' : 'hover:z-20'}`}
            style={{
              left: spot.x,
              top: spot.y,
              animationDelay: `${Math.min(i, 30) * 50}ms`,
            }}
          >
            <button
              type="button"
              aria-label={`สติกเกอร์ ${piece.name}${piece.fromName ? ` แปะโดย ${piece.fromName}` : ''}`}
              aria-expanded={open}
              onClick={() => {
                setConfirmIdx(null);
                setActiveIdx(open ? null : i);
              }}
              className="block cursor-pointer"
            >
              <span
                className="block transition-transform duration-200 group-hover:scale-125 group-focus-within:scale-125"
                style={{
                  transform: `rotate(${spot.rot}deg)`,
                  // ขอบขาวแบบสติกเกอร์ไดคัท
                  filter:
                    'drop-shadow(1.5px 0 0 #fff) drop-shadow(-1.5px 0 0 #fff) drop-shadow(0 1.5px 0 #fff) drop-shadow(0 -1.5px 0 #fff) drop-shadow(0 2px 2px rgba(15,23,42,0.18))',
                }}
              >
                <StickerFace sticker={piece} size={spot.size} />
              </span>
            </button>

            {/* กล่องข้อมูล: ชื่อ · คนแปะ · (การ์ดตัวเอง) ปุ่มลบ — ใช้ padding แทน margin ให้เลื่อนเมาส์จากสติกเกอร์เข้ากล่องได้ไม่หลุด */}
            <div
              role="tooltip"
              className={`absolute ${below ? 'top-full pt-1.5' : 'bottom-full pb-1.5'} ${
                alignRight ? 'right-0' : 'left-0'
              } transition-opacity ${open ? 'visible opacity-100' : 'invisible opacity-0 group-hover:visible group-hover:opacity-100'}`}
            >
              <div className="w-max max-w-[220px] rounded-control border border-line bg-surface px-3 py-2 text-left text-xs text-fg shadow-pop">
                <p className="font-semibold">{piece.name}</p>
                <p className="text-fg-muted">แปะโดย {piece.fromName ?? 'ผู้ใช้ที่ลบบัญชีแล้ว'}</p>

                {canRemove && removal && !confirming && (
                  <button
                    type="button"
                    onClick={() => {
                      setRemoveError(null);
                      setConfirmIdx(i);
                    }}
                    className={buttonClass('secondary', 'sm', 'mt-1.5 cursor-pointer')}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    ลบออก ·
                    <Coins className="h-3.5 w-3.5" aria-hidden />
                    {removal.cost}
                  </button>
                )}

                {canRemove && removal && confirming && (
                  <div className="mt-1.5 space-y-1.5 rounded-control bg-surface-2 p-2">
                    <p className="font-medium">
                      ลบสติกเกอร์นี้? ใช้ {removal.cost} แต้ม
                      <span className="block font-normal text-fg-muted">
                        (คืนให้ {piece.fromName ?? 'คนแปะ'} {removal.refund} แต้ม)
                      </span>
                    </p>
                    {!removal.canAfford && <p className="font-medium text-danger-fg">แต้มไม่พอ ต้องใช้ {removal.cost} แต้ม</p>}
                    {removeError && <p className="font-medium text-danger-fg">{removeError}</p>}
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmIdx(null)}
                        className={buttonClass('secondary', 'sm', 'cursor-pointer')}
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="button"
                        disabled={!removal.canAfford || removingId !== null}
                        onClick={() => confirmRemove(piece.placementId!)}
                        className={buttonClass('danger', 'sm', 'cursor-pointer')}
                      >
                        {removingId === piece.placementId ? 'กำลังลบ…' : 'ลบ'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {/* มือถือ: สติกเกอร์เกินช่องปลอดภัย → ป้าย "+N" ที่มุมล่างขวา (แทนการแปะทับคำคม) */}
      {mobileOverflow && (
        <a
          href={moreHref ?? '#'}
          aria-label={`สติกเกอร์อีก ${shown.length - mobileVisible} ชิ้น — ดูทั้งหมด`}
          className="pointer-events-auto absolute -bottom-1.5 right-1 z-10 flex min-h-9 min-w-9 items-center justify-center rounded-full border-2 border-surface bg-brand px-2.5 text-xs font-semibold tabular-nums text-on-primary shadow-glow-sm"
        >
          +{shown.length - mobileVisible}
        </a>
      )}
    </div>
  );
}

/**
 * ป๊อปอัปฉลองฉายาติดตัว (แบบเดียวกับตอนได้สติกเกอร์จากตู้กาชา): ลำแสงหมุน + ป้ายฉายาเด้งขึ้นกลางจอ + พลุ
 */
export function TitleActivatedDialog({
  label,
  friendName,
  avatarUrl,
  voters,
  titleClassName,
  onClose,
}: {
  label: string;
  friendName: string;
  avatarUrl: string | null;
  voters: { userId: number; name: string; avatarUrl: string | null }[];
  titleClassName: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <ModalPortal>
      <Confetti />
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-overlay p-4 animate-fade-in" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="title-activated-heading"
          onClick={(e) => e.stopPropagation()}
          className="relative max-h-full w-full max-w-sm overflow-y-auto overflow-x-hidden rounded-2xl border border-line bg-surface px-6 pb-6 pt-8 text-center shadow-pop animate-shop-pop"
        >
          <button
            onClick={onClose}
            aria-label="ปิด"
            className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>

          {/* หัวข้อตัวใหญ่ไล่สี (≥18px) — ฉลอง */}
          <p id="title-activated-heading" className={`${titleClassName} relative z-10 text-2xl font-bold`}>
            <span className="text-gradient">ฉายาติดตัวแล้ว!</span>
          </p>

          <div className="relative mx-auto my-4 flex h-44 w-full items-center justify-center">
            {/* ลำแสงหมุนหลังป้าย — เอฟเฟกต์ฉลองแบบเดียวกับตู้กาชา (คงไว้ตามข้อยกเว้นแอนิเมชันของหน้าละลายแต้ม) */}
            <span
              className="absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-70"
              aria-hidden
            >
              <span
                className="absolute inset-0 rounded-full animate-gacha-rays"
                style={{
                  background:
                    'repeating-conic-gradient(from 0deg, #C4B5FD 0deg 8deg, transparent 8deg 22.5deg, #F9A8D4 22.5deg 30.5deg, transparent 30.5deg 45deg)',
                  maskImage: 'radial-gradient(circle, black 25%, transparent 70%)',
                  WebkitMaskImage: 'radial-gradient(circle, black 25%, transparent 70%)',
                }}
              />
            </span>
            <span className="relative flex flex-col items-center gap-3 animate-gacha-pop-in">
              <Avatar src={avatarUrl} name={friendName} size={72} />
              <TitleTag label={label} size="lg" wrap />
            </span>
          </div>

          <div className="relative space-y-1.5">
            <p className={`${titleClassName} text-base font-semibold text-fg`}>{friendName}</p>
            <p className="text-sm text-fg-muted">ได้ฉายาใหม่ เพราะเสียงของคุณเป็นเสียงสุดท้าย</p>
            {voters.length > 0 && (
              <div className="flex items-center justify-center gap-1.5 pt-1 text-xs text-fg-muted">
                <span className="flex -space-x-1.5">
                  {voters.slice(0, 5).map((v) => (
                    <span key={v.userId} className="rounded-full ring-2 ring-surface">
                      <Avatar src={v.avatarUrl} name={v.name} size={22} />
                    </span>
                  ))}
                </span>
                เพื่อนที่ช่วยกันเห็นด้วย
              </div>
            )}
          </div>

          <button onClick={onClose} className={buttonClass('primary', 'md', 'relative mt-5 w-full cursor-pointer')}>
            เยี่ยมเลย!
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}
