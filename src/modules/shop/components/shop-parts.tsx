'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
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
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { shortenTitle } from '@/lib/title-text';
import { RARITY_STYLE, type PointHistoryItem, type ShopOverview, type ShopQuote, type ShopSticker, type StickerRarity } from '../types';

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

/** กรอบป๊อปอัปสไตล์เกม (มือถือเลื่อนขึ้นจากล่าง จอใหญ่อยู่กลางจอ) */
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
      <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/40 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-t-[30px] border-2 border-amber-200 bg-[#FFFBF3] animate-slide-up sm:rounded-[30px]"
        >
          <div className="flex items-center justify-between border-b-2 border-dashed border-amber-200 px-5 py-4">
            <h2 id={titleId} className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
              {title}
            </h2>
            <button
              onClick={onClose}
              className="rounded-full border-2 border-slate-200 bg-white p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="ปิด"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="border-t-2 border-dashed border-amber-200 px-5 py-3.5">{footer}</div>}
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
          <History className="h-5 w-5 text-amber-500" aria-hidden />
          ประวัติแต้ม
        </>
      }
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50 px-3 py-2 text-center">
          <p className="text-xs font-bold text-emerald-700">ได้มา</p>
          <p className="text-xl font-extrabold tabular-nums text-emerald-700">+{earned}</p>
        </div>
        <div className="rounded-2xl border-2 border-rose-200 bg-rose-50 px-3 py-2 text-center">
          <p className="text-xs font-bold text-rose-600">ใช้ไป</p>
          <p className="text-xl font-extrabold tabular-nums text-rose-600">−{spent}</p>
        </div>
      </div>
      <p className="mt-2 text-center text-xs text-slate-400">นับจาก {items.length} รายการล่าสุด</p>

      {items.length === 0 ? (
        <p className="mt-4 rounded-2xl border-2 border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
          ยังไม่มีรายการแต้ม ลองไปกดถูกใจหรือคอมเมนต์โพสต์ในฟีดดูนะ
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.map((h) => {
            const meta = pointReasonMeta(h.reason);
            const plus = h.points > 0;
            return (
              <li key={h.id} className="flex items-center gap-3 rounded-2xl border-2 border-white bg-white px-3 py-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600" aria-hidden>
                  <meta.Icon className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-800">{meta.label}</p>
                  <p className="text-xs text-slate-400">{timeAgoTH(h.createdAt)}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-extrabold tabular-nums ${
                    plus ? 'bg-emerald-100 text-emerald-700' : h.points < 0 ? 'bg-rose-100 text-rose-600' : 'bg-slate-100 text-slate-500'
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
 * หัวแหลมด้านซ้ายมีรูร้อยเชือก · พื้นครีม ขอบม่วง ตัวหนังสือม่วงเข้ม
 * ขอบทำจาก 2 ชั้นตัดทรงเดียวกัน (ชั้นนอกสีขอบ ชั้นในพื้นครีม) เพราะ clip-path ตัดเส้นขอบปกติทิ้ง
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
  const edge = placeholder ? 'bg-violet-200' : featured || selected ? 'bg-violet-500' : 'bg-violet-300';
  const short = wrap || placeholder ? { text: label, truncated: false } : shortenTitle(label);
  const tag = (
    <span className={`relative inline-flex max-w-full rounded-r-lg p-[2px] ${edge} ${short.truncated ? '' : className}`} style={{ clipPath: shape }}>
      <span
        className={`relative flex min-w-0 items-center gap-1 rounded-r-md text-left font-extrabold ${sz.text} ${sz.pad} ${
          placeholder ? 'bg-white font-semibold text-violet-300' : featured ? 'bg-violet-50 text-violet-800' : 'bg-[#FFFBF2] text-violet-800'
        }`}
        style={{ clipPath: shape }}
      >
        {/* รูร้อยเชือก */}
        <span
          className={`absolute top-1/2 -translate-y-1/2 rounded-full border-2 bg-white ${sz.hole} ${featured || selected ? 'border-violet-500' : 'border-violet-300'}`}
          aria-hidden
        />
        {featured && <span aria-hidden>★</span>}
        <span className={wrap ? 'break-words' : 'truncate'}>{short.text}</span>
        {suffix !== undefined && <span className="shrink-0 font-semibold opacity-60">{suffix}</span>}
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
      className={`relative inline-flex max-w-full rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 ${className}`}
    >
      {children}
      {pos && (
        <ModalPortal>
          <span
            role="tooltip"
            className="pointer-events-none fixed z-[90] w-max max-w-[240px] -translate-y-full rounded-xl bg-slate-900 px-2.5 py-1.5 text-left text-xs font-bold leading-snug text-white animate-fade-in"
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
      className="shrink-0 rounded-2xl border border-white object-cover"
      style={{ width: size, height: size }}
    />
  );
}

/** จำนวนดาวที่คำคมได้รับ */
export function StarCount({ count }: { count: number }) {
  return count > 0 ? (
    <span className="inline-flex w-fit items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-extrabold text-amber-600 ring-1 ring-amber-200">
      ★ {count} ดาว
    </span>
  ) : (
    <span className="text-xs text-slate-400">ยังไม่มีดาว เป็นคนแรกเลย</span>
  );
}

/** สีของตัวเลือกเพื่อน ตามโหมดที่ใช้ (ฉายา = ม่วง, ตู้กาชา = ชมพู) */
const PICKER_ACCENT = {
  violet: {
    focus: 'focus:border-violet-300 focus:ring-violet-100',
    cardOn: 'bg-violet-50',
    ring: 'ring-violet-400 ring-offset-violet-50',
    badge: 'bg-violet-500',
    name: 'text-violet-700',
  },
  pink: {
    focus: 'focus:border-pink-300 focus:ring-pink-100',
    cardOn: 'bg-pink-50',
    ring: 'ring-pink-400 ring-offset-pink-50',
    badge: 'bg-pink-500',
    name: 'text-pink-700',
  },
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
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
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
              className={`w-full rounded-2xl border-2 border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 ${a.focus}`}
            />
          </label>

          {open && (
            <ul
              id="friend-picker-list"
              role="listbox"
              className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-[248px] overflow-y-auto overscroll-contain rounded-2xl border-2 border-slate-100 bg-white p-1.5 animate-fade-in"
            >
              {results.length === 0 ? (
                <li className="px-3 py-3 text-xs text-slate-400">ไม่พบเพื่อนชื่อ &ldquo;{q.trim()}&rdquo;</li>
              ) : (
                results.map((x, i) => (
                  <li key={x.userId} role="option" aria-selected={i === active}>
                    <button
                      type="button"
                      // กันช่องค้นหาเสียโฟกัสก่อนคลิกติด
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => pick(x.userId)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left cursor-pointer ${i === active ? a.cardOn : ''}`}
                    >
                      <Avatar src={x.avatarUrl} name={x.name} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-slate-700">{x.name}</span>
                        <span className="block truncate text-xs text-slate-400">
                          {x.generation ?? 'ไม่ระบุรุ่น'} · ฉายา {x.titles.length}
                        </span>
                      </span>
                      {selectedId === x.userId && <Check className={`h-4 w-4 shrink-0 ${a.name}`} strokeWidth={3} />}
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
      ) : (
        <div className={`flex items-center gap-3 rounded-2xl px-3 py-2 animate-fade-in ${a.cardOn}`}>
          <span className="relative">
            <Avatar src={selected.avatarUrl} name={selected.name} size={44} />
            <span
              className={`absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white text-white ${a.badge}`}
              aria-hidden
            >
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-sm font-extrabold ${a.name}`}>{selected.name}</span>
            <span className="block truncate text-xs text-slate-500">{selected.generation ?? 'ไม่ระบุรุ่น'}</span>
          </span>
          <button
            type="button"
            onClick={() => setSearching(true)}
            className="shrink-0 rounded-full border-2 border-white bg-white px-3 py-1 text-xs font-bold text-slate-600 hover:border-slate-200 cursor-pointer"
          >
            <Search className="mr-1 inline h-3 w-3" />
            ค้นหา
          </button>
        </div>
      )}

      {suggested.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-400">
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
                className={`inline-flex max-w-[150px] items-center gap-1.5 rounded-full border-2 py-0.5 pl-0.5 pr-2.5 text-xs font-bold transition-colors cursor-pointer max-lg:min-h-9 max-lg:pl-1 max-lg:pr-3 ${
                  on ? `border-transparent ${a.badge} text-white` : 'border-slate-100 bg-white text-slate-600 hover:border-slate-200'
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
            className={`${emptyHidden} inline-flex items-center gap-1 max-lg:min-h-9 max-lg:px-3 rounded-full border-2 px-2.5 py-0.5 text-xs font-extrabold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
              on
                ? r === 'all'
                  ? 'border-slate-800 bg-slate-800 text-white'
                  : `border-transparent ${RARITY_STYLE[r].badge}`
                : 'border-slate-200 bg-white text-slate-500 hover:border-pink-200'
            }`}
          >
            {r === 'all' ? 'ทั้งหมด' : RARITY_STYLE[r].label} <span className="opacity-70">{n}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * แถวเลื่อนแนวนอน — ของมากแค่ไหนกล่องก็สูงเท่าเดิม (มือถือปัดได้ · จอใหญ่มีปุ่มลูกศร)
 * ขอบจาง + ลูกศรโผล่เฉพาะฝั่งที่ยังเลื่อนต่อได้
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
  const arrow = 'absolute top-1/2 z-[1] flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border-2 border-pink-200 bg-white text-pink-500 shadow-sm hover:bg-pink-50 cursor-pointer';

  return (
    <div className="relative">
      <div ref={scroller} onScroll={update} role="region" aria-label={label} className="overflow-x-auto overscroll-x-contain [scrollbar-width:thin]">
        {/* เผื่อที่บน/ข้างให้กรอบเลือก (ring) และป้ายติ๊กถูกที่ยื่นออกนอกการ์ด ไม่โดนตัด */}
        <div ref={content} className="flex w-max gap-2 px-1.5 pb-2 pt-2">
          {children}
        </div>
      </div>
      {edge.left && (
        <>
          <span className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-white to-transparent" aria-hidden />
          <button type="button" onClick={() => go(-1)} aria-label="เลื่อนไปทางซ้าย" className={`${arrow} -left-1`}>
            <ChevronLeft className="h-4 w-4" />
          </button>
        </>
      )}
      {edge.right && (
        <>
          <span className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white to-transparent" aria-hidden />
          <button type="button" onClick={() => go(1)} aria-label="เลื่อนไปทางขวา" className={`${arrow} -right-1`}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </>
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
          <Album className="h-5 w-5 text-pink-500" aria-hidden /> อัลบั้มสติกเกอร์
        </>
      }
      onClose={onClose}
    >
      <div className="space-y-4">
        <div role="tablist" aria-label="มุมมองอัลบั้ม" className="grid grid-cols-2 gap-1 rounded-2xl border-2 border-pink-100 bg-white p-1">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`rounded-xl py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                tab === key ? 'bg-pink-500 text-white' : 'text-slate-500 hover:bg-pink-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div>
          <p className="mb-1.5 text-xs font-bold text-slate-500">
            สะสมแล้ว {progress.owned} / {progress.total} แบบในตู้
            {progress.total > 0 && progress.owned === progress.total && ' · ครบทุกแบบแล้ว!'}
          </p>
          <div className="h-3 overflow-hidden rounded-full border-2 border-pink-100 bg-pink-50">
            <div
              className="h-full rounded-full bg-gradient-to-r from-pink-400 to-amber-300 transition-all"
              style={{ width: `${progress.total ? (progress.owned / progress.total) * 100 : 0}%` }}
            />
          </div>
        </div>

        {tabItems.length > 0 && <RarityFilter items={tabItems} value={rarity} onChange={setRarity} />}

        {list.length === 0 ? (
          <div className="rounded-2xl bg-white py-8 text-center">
            <Gift className="mx-auto mb-1 h-6 w-6 text-slate-300" strokeWidth={1.5} aria-hidden />
            <p className="text-xs text-slate-400">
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
                  className={`relative flex flex-col items-center gap-1 rounded-2xl border-2 p-2.5 text-center ${RARITY_STYLE[s.rarity].frame} ${
                    freshIds.has(s.id) ? 'animate-shop-pop' : ''
                  }`}
                  title={s.quantity > 0 ? `${s.name} · เหลือ ${s.quantity} ชิ้น` : `${s.name} · ใช้หมดแล้ว (ยังนับว่าสะสมแล้ว)`}
                >
                  <StickerFace sticker={s} size={44} />
                  <span className="w-full truncate text-xs font-bold text-slate-600">{s.name}</span>
                  {/* การ์ดแคบ: ไม่ให้ป้ายบีบจนตัวอักษรตกบรรทัด — ล้นแล้วขึ้นบรรทัดใหม่ทั้งป้าย */}
                  <span className="flex flex-wrap items-center justify-center gap-1 [&>span]:shrink-0 [&>span]:whitespace-nowrap">
                    <span className={`rounded-full px-1.5 text-xs font-bold ${RARITY_STYLE[s.rarity].badge}`}>{RARITY_STYLE[s.rarity].label}</span>
                    {/* ใช้หมดแล้วยังสะสมอยู่ (สีปกติ) แค่บอกว่าเหลือ 0 — ตัดสินใจโดยผู้ใช้ 15 ธ.ค. 2569 */}
                    <span
                      className={`rounded-full px-1.5 text-xs font-extrabold ${
                        s.quantity > 0 ? 'bg-slate-800 text-white' : 'bg-white/70 text-slate-400'
                      }`}
                    >
                      {s.quantity > 0 ? `×${s.quantity}` : 'เหลือ 0'}
                    </span>
                  </span>
                  {freshIds.has(s.id) && (
                    <span className="absolute -right-1 -top-1 rounded-full bg-rose-500 px-1.5 text-xs font-extrabold text-white">ใหม่!</span>
                  )}
                  {!s.active && <Lock className="absolute left-1.5 top-1.5 h-3 w-3 text-slate-300" aria-label="เลิกจำหน่ายแล้ว" />}
                </li>
              ) : (
                // ยังไม่เคยสุ่มได้: เงาดำ + ??? — ไม่ใส่ชื่อจริงใน alt/title ด้วย
                <li
                  key={s.id}
                  title="ยังไม่เคยสุ่มได้"
                  className="flex flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-100 p-2.5 text-center"
                >
                  {/* เงาดำแบบเดียวกันทั้งอีโมจิ (R) และรูปที่อัปโหลด (SR/SSR): filter บนกล่อง inline-flex ให้มีผลกับ <img> ข้างในด้วย
                      (เดิมเป็น span inline ธรรมดา รูปอัปโหลดขึ้นเป็นกล่องว่าง) */}
                  <span className="inline-flex opacity-70" style={{ filter: 'brightness(0)' }} aria-hidden>
                    <StickerFace sticker={{ ...s, name: '???' }} size={44} />
                  </span>
                  <span className="w-full truncate text-xs font-extrabold tracking-widest text-slate-500">???</span>
                  <span className={`rounded-full px-1.5 text-xs font-bold ${RARITY_STYLE[s.rarity].badge}`}>{RARITY_STYLE[s.rarity].label}</span>
                </li>
              )
            )}
          </ul>
        )}

        {tab === 'machine' && progress.owned < progress.total && (
          <p className="text-center text-xs text-slate-400">ช่องสีดำคือแบบที่ยังไม่เคยสุ่มได้ — หมุนตู้เพื่อเปิดดู</p>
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
          <CircleHelp className="h-5 w-5 text-amber-500" aria-hidden />
          วิธีเล่น
        </>
      }
      onClose={onClose}
      footer={
        <button
          onClick={onClose}
          className="w-full rounded-2xl bg-amber-400 py-2.5 text-sm font-extrabold text-amber-950 transition-all hover:bg-amber-300 active:scale-95 cursor-pointer"
        >
          เข้าใจแล้ว ไปเล่นกัน!
        </button>
      }
    >
      <div className="space-y-3">
        {ordered.map((sec) => (
          <section
            key={sec.id}
            className={`rounded-2xl border-2 p-4 ${sec.active ? 'border-amber-300 bg-amber-50' : 'border-white bg-white'}`}
          >
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
              <sec.icon className="h-5 w-5 text-amber-500" aria-hidden />
              {sec.title}
              {sec.active && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
                  กำลังเล่น
                </span>
              )}
            </h3>
            <ul className="mt-2 space-y-1.5">
              {sec.items.map((it) => (
                <li key={it} className="flex gap-2 text-sm leading-relaxed text-slate-600">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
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

/**
 * ช่องวางสติกเกอร์ตามขอบการ์ดป๊อปอัป บางชิ้นยื่นออกนอกกรอบ (เลี่ยงปุ่มปิดมุมขวาบน และปุ่มให้ดาวกลางล่าง)
 * มุมเอียง/ขนาด (คละ 48–68px) กำหนดไว้ตายตัว ไม่สุ่ม — เปิดกี่ครั้งก็แปะที่เดิม เหมือนสติกเกอร์ที่แปะไว้จริง
 */
type StickerSlot = { top: string; side: 'left' | 'right'; x: number; rot: number; size: number };
const STICKER_SLOTS: StickerSlot[] = [
  { top: '-4%', side: 'left', x: 22, rot: -14, size: 64 },
  { top: '20%', side: 'right', x: -30, rot: 12, size: 56 },
  { top: '13%', side: 'left', x: -28, rot: 9, size: 60 },
  { top: '40%', side: 'right', x: -20, rot: -10, size: 68 },
  { top: '46%', side: 'left', x: -30, rot: -7, size: 52 },
  { top: '62%', side: 'right', x: -26, rot: 15, size: 62 },
  { top: '68%', side: 'left', x: -20, rot: 11, size: 58 },
  { top: '91%', side: 'right', x: 34, rot: -12, size: 66 },
  { top: '92%', side: 'left', x: 36, rot: 6, size: 54 },
  { top: '-3%', side: 'right', x: 72, rot: -8, size: 50 },
  { top: '29%', side: 'left', x: -12, rot: 18, size: 56 },
  { top: '82%', side: 'left', x: -26, rot: -10, size: 58 },
];
/**
 * ตำแหน่งชิ้นที่ i: 12 ชิ้นแรกใช้ช่องที่จัดไว้ · ชิ้นถัดไปคำนวณจากลำดับ (ตายตัว ไม่สุ่ม เปิดกี่ครั้งก็ที่เดิม)
 * กระจายรอบขอบ: ซ้าย → ขวา → ขอบบน → ขอบล่าง วนไป · ขอบบนห่างมุม 96–151px (เลี่ยงปุ่มปิด) · ขอบล่างชิดมุม ≤ 47px (เลี่ยงปุ่มให้ดาวกลางล่าง)
 */
function stickerSlot(i: number): StickerSlot {
  if (i < STICKER_SLOTS.length) return STICKER_SLOTS[i];
  const k = i - STICKER_SLOTS.length;
  const side: StickerSlot['side'] = k % 2 === 0 ? 'left' : 'right';
  const rot = ((k * 47) % 41) - 20; // -20…20 องศา
  const size = 46 + ((k * 13) % 19); // 46…64 px
  const edge = Math.floor(k / 2) % 4; // 0,1 = ขอบข้าง · 2 = ขอบบน · 3 = ขอบล่าง
  if (edge === 2) return { top: '-5%', side, x: 96 + ((k * 29) % 56), rot, size };
  if (edge === 3) return { top: '93%', side, x: 4 + ((k * 31) % 44), rot, size };
  // ขอบข้าง: ไล่ความสูงแบบกระจาย (ก้าว 37% วน) และยื่นออกนอกกรอบคละกัน
  return { top: `${4 + ((k * 37) % 86)}%`, side, x: -(8 + ((k * 17) % 26)), rot, size };
}

/**
 * มือถือ (contained): ช่อง "ปลอดภัย" ที่ไม่ทับชื่อ/ป้าย/คำคม — ข้างรูปโปรไฟล์ 4 ช่อง + มุมล่างข้างจำนวนดาว 2 ช่อง
 * (เดิมบีบช่องของจอใหญ่ให้อยู่ในกรอบ พอเกิน ~6 ชิ้นสติกเกอร์ตกไปทับข้อความคำคม)
 * ชิ้นที่เกินช่องแสดงเป็นป้าย "+N" แทน — ดูครบได้ในรายการ "สติกเกอร์จากเพื่อน" ด้านล่างการ์ด
 * top: 'bottom' = ชิดขอบล่างการ์ด (คำนวณจากขนาดสติกเกอร์)
 */
const MOBILE_SAFE_SLOTS: { top: string; side: 'left' | 'right'; x: number }[] = [
  { top: '0px', side: 'left', x: 0 },
  { top: '0px', side: 'right', x: 0 },
  { top: '60px', side: 'left', x: 18 },
  { top: '60px', side: 'right', x: 18 },
  { top: 'bottom', side: 'left', x: 0 },
  { top: 'bottom', side: 'right', x: 0 },
];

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
  contained = false,
  moreHref,
}: {
  pieces?: ScatterPiece[];
  removal?: StickerRemoval;
  /** true = จอเล็กกว่า lg วางสติกเกอร์เฉพาะช่องที่ไม่ทับข้อความ (ย่อลง ไม่ยื่นออกขอบ) · จอใหญ่ยื่นออกรอบการ์ดเหมือนเดิม — ใช้ในหน้าละลายแต้ม */
  contained?: boolean;
  /** (contained) ลิงก์ของป้าย "+N" บนมือถือ — พาไปรายการสติกเกอร์ทั้งหมด */
  moreHref?: string;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [confirmIdx, setConfirmIdx] = useState<number | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  if (!pieces || pieces.length === 0) return null;

  // แสดงครบทุกชิ้น (ใหม่สุดก่อน ตามที่ API เรียงมา) — เกิน 12 ช่องแรกใช้ตำแหน่งจากสูตร
  const shown = pieces;
  // มือถือ (contained): วางได้เท่าจำนวนช่องปลอดภัย · ถ้าเกิน เว้นช่องสุดท้ายไว้ให้ป้าย "+N"
  const mobileOverflow = contained && shown.length > MOBILE_SAFE_SLOTS.length;
  const mobileVisible = mobileOverflow ? MOBILE_SAFE_SLOTS.length - 1 : MOBILE_SAFE_SLOTS.length;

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
    // --out: สัดส่วนที่ยื่นออกนอกการ์ด — มือถือการ์ดชิดขอบจอ ยื่นแค่ครึ่งเดียวไม่ให้หลุดจอ
    // contained: มือถือใช้ช่องปลอดภัย (MOBILE_SAFE_SLOTS) + ย่อ --sk · จอใหญ่ใช้ช่องเดิม — สลับด้วย CSS ล้วน (ไม่มีกระพริบตอนโหลด)
    <div
      className={`pointer-events-none absolute inset-0 z-[5] ${contained ? '[--sk:0.75] lg:[--sk:1]' : '[--out:0.45] sm:[--out:1]'}`}
      aria-label="สติกเกอร์จากเพื่อน"
    >
      {shown.map((piece, i) => {
        const slot = stickerSlot(i);
        const open = activeIdx === i || confirmIdx === i;
        const confirming = confirmIdx === i;
        const canRemove = Boolean(removal && piece.placementId);
        const below = parseFloat(slot.top) < 20; // แถวบนโชว์กล่องข้อมูลด้านล่าง ไม่ให้พ้นจอ
        const m = contained && i < mobileVisible ? MOBILE_SAFE_SLOTS[i] : null;
        const mBelow = m ? m.top !== 'bottom' : below;
        const mSide = m ? m.side : slot.side;
        // กล่องข้อมูล: มือถือ/จอใหญ่อาจคนละทิศ (ช่องต่างกัน) — เขียนคลาสเต็มทุกตัวให้ Tailwind หาเจอ
        const tipPos = contained
          ? `${mBelow ? 'top-full bottom-auto pt-1.5 pb-0' : 'bottom-full top-auto pb-1.5 pt-0'} ${
              mSide === 'left' ? 'left-0 right-auto' : 'right-0 left-auto'
            } ${below ? 'lg:top-full lg:bottom-auto lg:pt-1.5 lg:pb-0' : 'lg:bottom-full lg:top-auto lg:pb-1.5 lg:pt-0'} ${
              slot.side === 'left' ? 'lg:left-0 lg:right-auto' : 'lg:right-0 lg:left-auto'
            }`
          : `${below ? 'top-full pt-1.5' : 'bottom-full pb-1.5'} ${slot.side === 'left' ? 'left-0' : 'right-0'}`;
        return (
          <div
            key={piece.placementId ?? `${piece.id}-${i}`}
            className={`group pointer-events-auto absolute animate-shop-pop ${open ? 'z-20' : 'hover:z-20'} ${
              contained
                ? `top-[var(--mt)] left-[var(--ml)] right-[var(--mr)] lg:top-[var(--dt)] lg:left-[var(--dl)] lg:right-[var(--dr)] ${m ? '' : 'max-lg:hidden'}`
                : ''
            }`}
            style={
              contained
                ? ({
                    '--mt': !m ? '0px' : m.top === 'bottom' ? `calc(100% - ${slot.size}px + 6px)` : m.top,
                    '--ml': m && m.side === 'left' ? `${m.x}px` : 'auto',
                    '--mr': m && m.side === 'right' ? `${m.x}px` : 'auto',
                    '--dt': slot.top,
                    '--dl': slot.side === 'left' ? `${slot.x}px` : 'auto',
                    '--dr': slot.side === 'right' ? `${slot.x}px` : 'auto',
                    animationDelay: `${i * 70}ms`,
                  } as CSSProperties)
                : {
                    top: slot.top,
                    [slot.side]: slot.x < 0 ? `calc(var(--out) * ${slot.x}px)` : slot.x,
                    animationDelay: `${i * 70}ms`,
                  }
            }
          >
            <button
              type="button"
              aria-label={`สติกเกอร์ ${piece.name}${piece.fromName ? ` แปะโดย ${piece.fromName}` : ''}`}
              aria-expanded={open}
              onClick={() => {
                setConfirmIdx(null);
                setActiveIdx(open ? null : i);
              }}
              className="block cursor-pointer focus:outline-none"
            >
              <span
                className="block transition-transform duration-200 group-hover:scale-125 group-focus-within:scale-125"
                style={{
                  transform: contained ? `rotate(${slot.rot}deg) scale(var(--sk))` : `rotate(${slot.rot}deg)`,
                  // ขอบขาวแบบสติกเกอร์ไดคัท
                  filter:
                    'drop-shadow(1.5px 0 0 #fff) drop-shadow(-1.5px 0 0 #fff) drop-shadow(0 1.5px 0 #fff) drop-shadow(0 -1.5px 0 #fff) drop-shadow(0 2px 2px rgba(15,23,42,0.18))',
                }}
              >
                <StickerFace sticker={piece} size={slot.size} />
              </span>
            </button>

            {/* กล่องข้อมูล: ชื่อ · คนแปะ · (การ์ดตัวเอง) ปุ่มลบ — ใช้ padding แทน margin ให้เลื่อนเมาส์จากสติกเกอร์เข้ากล่องได้ไม่หลุด */}
            <div
              role="tooltip"
              className={`absolute ${tipPos} transition-opacity ${
                open ? 'visible opacity-100' : 'invisible opacity-0 group-hover:visible group-hover:opacity-100'
              }`}
            >
              <div className="w-max max-w-[220px] rounded-2xl bg-slate-900 px-3 py-2 text-left text-xs text-white">
                <p className="font-bold">{piece.name}</p>
                <p className="text-white/70">แปะโดย {piece.fromName ?? 'ผู้ใช้ที่ลบบัญชีแล้ว'}</p>

                {canRemove && removal && !confirming && (
                  <button
                    type="button"
                    onClick={() => {
                      setRemoveError(null);
                      setConfirmIdx(i);
                    }}
                    className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 font-bold text-white hover:bg-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    ลบออก ·
                    <Coins className="h-3.5 w-3.5 text-amber-500" aria-hidden />
                    {removal.cost}
                  </button>
                )}

                {canRemove && removal && confirming && (
                  <div className="mt-1.5 space-y-1.5 rounded-xl bg-white/10 p-2">
                    <p className="font-semibold">
                      ลบสติกเกอร์นี้? ใช้ {removal.cost} แต้ม
                      <span className="block text-white/70">
                        (คืนให้ {piece.fromName ?? 'คนแปะ'} {removal.refund} แต้ม)
                      </span>
                    </p>
                    {!removal.canAfford && <p className="font-bold text-rose-300">แต้มไม่พอ ต้องใช้ {removal.cost} แต้ม</p>}
                    {removeError && <p className="font-bold text-rose-300">{removeError}</p>}
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={!removal.canAfford || removingId !== null}
                        onClick={() => confirmRemove(piece.placementId!)}
                        className="rounded-full bg-rose-500 px-3 py-1 font-bold text-white hover:bg-rose-400 disabled:opacity-40 cursor-pointer"
                      >
                        {removingId === piece.placementId ? 'กำลังลบ…' : 'ลบ'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmIdx(null)}
                        className="rounded-full px-2 py-1 font-semibold text-white/80 hover:text-white cursor-pointer"
                      >
                        ยกเลิก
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
          className="pointer-events-auto absolute -bottom-1.5 right-1 z-10 flex min-h-9 min-w-9 items-center justify-center rounded-full border-2 border-white bg-pink-500 px-2.5 text-xs font-extrabold text-white shadow-md lg:hidden"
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
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="title-activated-heading"
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-sm overflow-hidden rounded-[32px] border-4 border-violet-400 bg-gradient-to-b from-violet-50 via-white to-pink-50 px-6 pb-6 pt-8 text-center animate-shop-pop"
        >
          <button
            onClick={onClose}
            aria-label="ปิด"
            className="absolute right-3 top-3 z-10 rounded-full border-2 border-white bg-white/80 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <p id="title-activated-heading" className={`${titleClassName} relative z-10 text-2xl font-bold text-slate-900`}>
            ฉายาติดตัวแล้ว!
          </p>

          <div className="relative mx-auto my-4 flex h-44 w-full items-center justify-center">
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
            <p className={`${titleClassName} text-lg font-bold text-slate-800`}>{friendName}</p>
            <p className="text-sm font-semibold text-slate-500">ได้ฉายาใหม่ เพราะเสียงของคุณเป็นเสียงสุดท้าย</p>
            {voters.length > 0 && (
              <div className="flex items-center justify-center gap-1.5 pt-1 text-xs font-semibold text-slate-400">
                <span className="flex -space-x-1.5">
                  {voters.slice(0, 5).map((v) => (
                    <span key={v.userId} className="rounded-full ring-2 ring-white">
                      <Avatar src={v.avatarUrl} name={v.name} size={22} />
                    </span>
                  ))}
                </span>
                เพื่อนที่ช่วยกันเห็นด้วย
              </div>
            )}
          </div>

          <button
            onClick={onClose}
            className="relative mt-5 w-full rounded-2xl bg-violet-500 py-2.5 text-sm font-extrabold text-white transition-all hover:bg-violet-400 active:scale-95 cursor-pointer"
          >
            เยี่ยมเลย!
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}
