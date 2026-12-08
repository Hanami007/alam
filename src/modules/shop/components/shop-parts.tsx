'use client';

import { useEffect, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import type { PointHistoryItem, ShopQuote, ShopSticker } from '../types';

/** ชื่อรายการแต้มที่คนอ่านเข้าใจ — key ตรงกับ tr_point_transactions.reason */
const POINT_REASON_LABEL: Record<string, { icon: string; label: string }> = {
  like_post: { icon: '👍', label: 'ถูกใจโพสต์' },
  unlike_post: { icon: '↩️', label: 'ยกเลิกถูกใจโพสต์' },
  comment_post: { icon: '💬', label: 'คอมเมนต์โพสต์' },
  poll_vote: { icon: '🗳️', label: 'โหวตโพล' },
  hof_vote: { icon: '🏆', label: 'โหวต Hall of Fame' },
  unlock_generation: { icon: '🔓', label: 'ปลดล็อกอัลบั้มรุ่น' },
  birthday_wish: { icon: '🎂', label: 'อวยพรวันเกิดเพื่อน' },
  star_received: { icon: '🌟', label: 'คำคมของคุณได้ดาว' },
  shop_star: { icon: '⭐', label: 'ให้ดาวคำคม' },
  shop_title_create: { icon: '🏷️', label: 'ตั้งฉายาให้เพื่อน' },
  shop_title_agree: { icon: '🤝', label: 'เห็นด้วยกับฉายา' },
  shop_title_remove: { icon: '🗑️', label: 'ลบฉายา' },
  shop_sticker_draw: { icon: '🎁', label: 'สุ่มสติกเกอร์' },
  shop_sticker_refund: { icon: '♻️', label: 'ได้สติกเกอร์ซ้ำ คืนแต้ม' },
  shop_sticker_remove: { icon: '🧽', label: 'ลบสติกเกอร์ที่เพื่อนแปะ' },
  shop_sticker_remove_refund: { icon: '↩️', label: 'สติกเกอร์ที่คุณแปะถูกลบ คืนแต้ม' },
  admin_grant: { icon: '🎁', label: 'แต้มพิเศษจากผู้ดูแลระบบ' },
};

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

/** พลุกระดาษเต็มจอ — เล่นครั้งเดียวแล้วหายเอง (เปลี่ยน key เพื่อยิงใหม่) */
export function Confetti({ onDone }: { onDone?: () => void }) {
  // สุ่มครั้งเดียวต่อการยิง ไม่ให้ชิ้นกระโดดไปมาตอน re-render
  const [pieces] = useState(() =>
    Array.from({ length: CONFETTI_PIECES }, (_, i) => ({
      id: i,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      dx: `${Math.round((Math.random() - 0.5) * 90)}vw`,
      dy: `${-Math.round(25 + Math.random() * 30)}vh`,
      rot: `${Math.round((Math.random() - 0.5) * 1440)}deg`,
      dur: `${(1.8 + Math.random() * 1.4).toFixed(2)}s`,
      delay: `${(Math.random() * 0.25).toFixed(2)}s`,
      w: 6 + Math.round(Math.random() * 6),
      round: Math.random() < 0.3,
    }))
  );

  useEffect(() => {
    const t = setTimeout(() => onDone?.(), 3600);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <ModalPortal>
      <div className="pointer-events-none fixed inset-0 z-[80] overflow-hidden" aria-hidden>
        {pieces.map((p) => (
          <span
            key={p.id}
            className="animate-shop-confetti absolute left-1/2 top-[55%]"
            style={
              {
                width: p.w,
                height: p.round ? p.w : p.w * 1.6,
                borderRadius: p.round ? '9999px' : '2px',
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

export function pointReasonMeta(reason: string) {
  return POINT_REASON_LABEL[reason] ?? { icon: '✨', label: 'รายการแต้มอื่นๆ' };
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
    <GameDialog titleId="points-history-title" title={<>📜 ประวัติแต้ม</>} onClose={onClose}>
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
          ยังไม่มีรายการแต้ม ลองไปกดถูกใจหรือคอมเมนต์โพสต์ในฟีดดูนะ 🎯
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.map((h) => {
            const meta = pointReasonMeta(h.reason);
            const plus = h.points > 0;
            return (
              <li key={h.id} className="flex items-center gap-3 rounded-2xl border-2 border-white bg-white px-3 py-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-lg" aria-hidden>
                  {meta.icon}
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

/** รูปสติกเกอร์ — รูปที่แอดมินอัปโหลด หรืออีโมจิชั่วคราว */
export function StickerFace({ sticker, size = 40 }: { sticker: Pick<ShopSticker, 'name' | 'imageUrl' | 'emoji'>; size?: number }) {
  if (sticker.imageUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={sticker.imageUrl} alt={sticker.name} width={size} height={size} className="object-contain" style={{ width: size, height: size }} />;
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
      src={src || DEFAULT_AVATAR}
      alt={name}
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

/** เลือกเพื่อนจากรายชื่อคนที่มีคำคมในหนังสือรุ่น (ค้นหาด้วยชื่อหรือรุ่น) */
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
  const keyword = q.trim().toLowerCase();
  const list = quotes.filter(
    (x) => !x.isMine && (!keyword || x.name.toLowerCase().includes(keyword) || (x.generation ?? '').toLowerCase().includes(keyword))
  );
  return (
    <div className="space-y-2">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ค้นหาชื่อเพื่อน หรือรุ่น"
          className={`w-full rounded-2xl border-2 border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 ${a.focus}`}
        />
      </label>
      {/* เว้นขอบบน/ล่างไว้ให้วงแหวนและป้ายถูก ไม่โดนกล่องเลื่อนตัด */}
      <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-2 pt-1.5 scrollbar-hide">
        {list.length === 0 ? (
          <p className="py-3 text-xs text-slate-400">ไม่พบเพื่อนที่มีคำคมในหนังสือรุ่น</p>
        ) : (
          list.map((x) => {
            const on = selectedId === x.userId;
            return (
              <button
                key={x.userId}
                onClick={() => onSelect(x.userId)}
                aria-pressed={on}
                className={`group flex w-[84px] shrink-0 flex-col items-center gap-1.5 rounded-2xl px-1 py-2 text-center transition-colors cursor-pointer ${
                  on ? a.cardOn : 'hover:bg-slate-50'
                }`}
              >
                <span className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={x.avatarUrl || DEFAULT_AVATAR}
                    alt=""
                    className={`h-14 w-14 rounded-full object-cover ring-[3px] ring-offset-2 transition-all ${
                      on ? a.ring : 'ring-slate-100 group-hover:ring-slate-200'
                    }`}
                  />
                  {on && (
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white text-white animate-shop-pop ${a.badge}`}
                      aria-hidden
                    >
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  )}
                </span>
                <span className={`w-full truncate text-xs font-bold ${on ? a.name : 'text-slate-700'}`}>{x.name}</span>
                <span className="-mt-1 w-full truncate text-xs text-slate-400">{x.generation ?? ''}</span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

/** ป๊อปอัปกติกาเพิ่มเติม — รวมกติกาทั้ง 3 ส่วน ส่วนที่เปิดอยู่ขึ้นก่อน */
export function RulesDialog({
  sections,
  onClose,
}: {
  sections: { id: string; icon: string; title: string; items: string[]; active?: boolean }[];
  onClose: () => void;
}) {
  // วิธีหาแต้มขึ้นก่อนเสมอ ตามด้วยโหมดที่กำลังเล่น
  const ordered = [...sections].sort(
    (x, y) => Number(y.id === 'earn') * 2 + Number(Boolean(y.active)) - (Number(x.id === 'earn') * 2 + Number(Boolean(x.active)))
  );
  return (
    <GameDialog
      titleId="shop-rules-title"
      title={<>❓ วิธีเล่น</>}
      onClose={onClose}
      footer={
        <button
          onClick={onClose}
          className="w-full rounded-2xl bg-amber-400 py-2.5 text-sm font-extrabold text-amber-950 transition-all hover:bg-amber-300 active:scale-95 cursor-pointer"
        >
          เข้าใจแล้ว ไปเล่นกัน! 🎮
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
              <span className="text-lg">{sec.icon}</span> {sec.title}
              {sec.active && <span className="rounded-full bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">▶ กำลังเล่น</span>}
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
export function StickerScatter({ pieces, removal }: { pieces?: ScatterPiece[]; removal?: StickerRemoval }) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [confirmIdx, setConfirmIdx] = useState<number | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  if (!pieces || pieces.length === 0) return null;

  // แสดงครบทุกชิ้น (ใหม่สุดก่อน ตามที่ API เรียงมา) — เกิน 12 ช่องแรกใช้ตำแหน่งจากสูตร
  const shown = pieces;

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
    <div className="pointer-events-none absolute inset-0 z-[5] [--out:0.45] sm:[--out:1]" aria-label="สติกเกอร์จากเพื่อน">
      {shown.map((piece, i) => {
        const slot = stickerSlot(i);
        const open = activeIdx === i || confirmIdx === i;
        const confirming = confirmIdx === i;
        const canRemove = Boolean(removal && piece.placementId);
        const below = parseFloat(slot.top) < 20; // แถวบนโชว์กล่องข้อมูลด้านล่าง ไม่ให้พ้นจอ
        return (
          <div
            key={piece.placementId ?? `${piece.id}-${i}`}
            className={`group pointer-events-auto absolute animate-shop-pop ${open ? 'z-20' : 'hover:z-20'}`}
            style={{
              top: slot.top,
              [slot.side]: slot.x < 0 ? `calc(var(--out) * ${slot.x}px)` : slot.x,
              animationDelay: `${i * 70}ms`,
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
              className="block cursor-pointer focus:outline-none"
            >
              <span
                className="block transition-transform duration-200 group-hover:scale-125 group-focus-within:scale-125"
                style={{
                  transform: `rotate(${slot.rot}deg)`,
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
              className={`absolute ${below ? 'top-full pt-1.5' : 'bottom-full pb-1.5'} ${
                slot.side === 'left' ? 'left-0' : 'right-0'
              } transition-opacity ${open ? 'visible opacity-100' : 'invisible opacity-0 group-hover:visible group-hover:opacity-100'}`}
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
                    🗑️ ลบออก · 🪙{removal.cost}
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
    </div>
  );
}
