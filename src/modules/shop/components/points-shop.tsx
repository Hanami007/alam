'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sizedSrc } from '@/lib/image-src';
import Link from 'next/link';
import { Mali } from 'next/font/google';
import {
  Album,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Coins,
  Dices,
  FastForward,
  Flame,
  Gift,
  GraduationCap,
  History,
  IdCard,
  Layers,
  LayoutGrid,
  Loader2,
  Mailbox,
  Medal,
  PenLine,
  Play,
  RefreshCw,
  Sparkles,
  Stamp,
  Star,
  Tag,
  Target,
  ThumbsUp,
  Trash2,
  Trophy,
  Undo2,
  UserRound,
  Wand2,
  X,
} from 'lucide-react';
import { notifyPointsUpdated } from '@/lib/events';
import { GachaIcon, MyCardIcon, TitleTagIcon } from './mode-icons';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { ContentWarningModal, toContentWarning, type ContentWarning } from '@/components/ui/content-warning-modal';
import { RARITY_STYLE, type ShopOverview, type ShopQuote, type ShopSticker, type ShopTitle } from '../types';
import { GACHA_TIMING, GachaMachine, GachaRevealDialog, GachaSoundToggle, type GachaPhase } from './gacha-machine';
import {
  Avatar,
  Confetti,
  RarityFilter,
  ScrollTray,
  StickerAlbumDialog,
  StickerScatter,
  filterByRarity,
  type RarityFilterValue,
  TitleActivatedDialog,
  TitleTag,
  type StickerAlbumTab,
  type StickerRemoval,
  FriendPicker,
  PointsHistoryDialog,
  RulesDialog,
  StickerFace,
  albumProgress,
  pointReasonMeta,
} from './shop-parts';

type Tab = 'mycard' | 'titles' | 'stickers';
/** แท็บย่อยของโหมดฉายา (เฉพาะมือถือ) */
type TitleView = 'vote' | 'stamp' | 'mine';
/** ข้อความแจ้งผล — แนบลิงก์ได้ (เช่น "ดูในหนังสือรุ่น") */
type ToastLink = { href: string; label: string };
type Toast = { message: string; tone: 'success' | 'error'; link?: ToastLink } | null;
/** ผลสำเร็จจาก run(): ข้อความอย่างเดียว หรือข้อความ + ลิงก์ */
type SuccessResult = string | { message: string; link: ToastLink };

/** เลเวลคิดจากแต้มสะสม (ตรงกับแถบเมนูและโปรไฟล์: 20 แต้มต่อเลเวล) */
const POINTS_PER_LEVEL = 20;

/** ฟอนต์ลายมือน่ารัก ใช้กับหัวข้อ/ตัวเลขแต้มในหน้านี้ */
const cuteFont = Mali({ subsets: ['thai', 'latin'], weight: ['600', '700'], display: 'swap' });

/** ปุ่มสไตล์เกม: ขอบล่างหนาเป็นเงา 3D กดแล้วยุบลง */
const GAME_BTN =
  'inline-flex items-center justify-center gap-1.5 rounded-2xl font-extrabold transition-all cursor-pointer active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 ';

/** ปุ่มกดไม่ได้ต้องดูออกทันที: เทา ไม่มีเงา (เดิมชมพูจาง+ตัวขาว ดูเหมือนกดได้) — ใช้ ! ให้ชนะ hover/opacity ของ GAME_BTN */
const DISABLED_BTN = 'disabled:bg-slate-200! disabled:text-slate-500! disabled:opacity-100! disabled:shadow-none! disabled:[&_svg]:text-slate-400! ';

const BTN = {
  amber: 'bg-amber-400 text-amber-950  hover:bg-amber-300 ',
  violet: 'bg-violet-500 text-white  hover:bg-violet-400 ',
  pink: 'bg-pink-500 text-white  hover:bg-pink-400 ',
  mint: 'bg-emerald-400 text-emerald-950  hover:bg-emerald-300 ',
  white: 'border-2 border-slate-200 bg-white text-slate-700  hover:bg-slate-50 ',
};

/** สีประจำโหมด: การ์ดของฉัน = เหลืองซันนี่, ฉายา = ม่วงองุ่น, ตู้กาชา = ชมพูบับเบิลกัม */
const MODE: Record<Tab, { tileOn: string; tileOff: string; iconBg: string; chip: string; card: string }> = {
  mycard: {
    tileOn: 'border-amber-500 bg-amber-400 text-amber-950 ',
    tileOff: 'border-amber-200 bg-white text-slate-700 ',
    iconBg: 'bg-amber-100',
    chip: 'bg-amber-100 text-amber-700',
    card: 'rounded-3xl border border-amber-200 bg-white lg:rounded-[28px] lg:border-2 ',
  },
  titles: {
    tileOn: 'border-violet-600 bg-violet-500 text-white ',
    tileOff: 'border-violet-200 bg-white text-slate-700 ',
    iconBg: 'bg-violet-100',
    chip: 'bg-violet-100 text-violet-700',
    card: 'rounded-3xl border border-violet-200 bg-white lg:rounded-[28px] lg:border-2 ',
  },
  stickers: {
    tileOn: 'border-pink-600 bg-pink-500 text-white ',
    tileOff: 'border-pink-200 bg-white text-slate-700 ',
    iconBg: 'bg-pink-100',
    chip: 'bg-pink-100 text-pink-700',
    card: 'rounded-3xl border border-pink-200 bg-white lg:rounded-[28px] lg:border-2 ',
  },
};

/** เหรียญดาวเด่น 3 อันดับแรก (แปะมุมรูปบนการ์ดของฉัน) */
const MEDALS = [
  { tint: 'text-amber-500', ring: 'bg-yellow-300', chip: 'border-yellow-300 bg-yellow-100 text-yellow-800' },
  { tint: 'text-slate-400', ring: 'bg-slate-200', chip: 'border-slate-300 bg-slate-100 text-slate-700' },
  { tint: 'text-orange-700', ring: 'bg-orange-200', chip: 'border-orange-300 bg-orange-100 text-orange-800' },
];
const TITLE_IDEAS = [
  '😂 สายฮาประจำรุ่น',
  '🌙 นกฮูกคืนส่งงาน',
  '💻 สายโค้ดเทพ',
  '📊 เจ้าแม่สไลด์',
  '🍜 นักชิมประจำคณะ',
  '🧭 สายเที่ยวไม่หยุด',
  '☕ มนุษย์กาแฟ',
  '🎤 นักร้องประจำคณะ',
];

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  return { ok: res.ok && data?.success, data };
}

export function PointsShop() {
  const [data, setData] = useState<ShopOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('mycard');
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [contentWarning, setContentWarning] = useState<ContentWarning | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  // ตัวเลขแต้มลอยขึ้นข้างกระเป๋าหลังซื้อ (key เปลี่ยน = เล่นแอนิเมชันใหม่)
  const [delta, setDelta] = useState<{ key: number; value: number } | null>(null);

  const load = useCallback(async (): Promise<ShopOverview | null> => {
    try {
      const res = await fetch('/api/shop');
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'โหลดข้อมูลไม่สำเร็จ');
      setData(json);
      setLoadError(null);
      return json;
    } catch (err) {
      setLoadError((err as Error).message);
      return null;
    }
  }, []);

  useEffect(() => {
    let alive = true;
    fetch('/api/shop')
      .then(async (res) => {
        const json = await res.json();
        if (!alive) return;
        if (!res.ok) setLoadError(json?.error || 'โหลดข้อมูลไม่สำเร็จ');
        else setData(json);
      })
      .catch(() => alive && setLoadError('โหลดข้อมูลไม่สำเร็จ ตรวจสอบการเชื่อมต่อ'));
    return () => {
      alive = false;
    };
  }, []);

  function showToast(message: string, tone: 'success' | 'error' = 'success', link?: ToastLink) {
    setToast({ message, tone, link });
    // มีลิงก์ให้กด → ค้างไว้นานขึ้น
    setTimeout(() => setToast((t) => (t?.message === message ? null : t)), link ? 7000 : 3500);
  }

  /** ยิงคำสั่งซื้อ → แจ้งผล → โหลดข้อมูลใหม่ (แต้ม/ดาว/ฉายาเปลี่ยนพร้อมกันหลายจุด) */
  async function run(key: string, url: string, body: unknown, success: (d: any) => SuccessResult, opts?: RunOptions) {
    if (busy) return null;
    setBusy(key);
    const before = data?.wallet.balance ?? 0;
    try {
      const { ok, data: res } = await postJson(url, body);
      if (!ok) {
        const warning = toContentWarning(res);
        if (warning) setContentWarning(warning);
        else showToast(res?.error || 'ทำรายการไม่สำเร็จ', 'error');
        return null;
      }
      const done = success(res);
      // ข้อความว่าง = ไม่ต้องแจ้ง (เช่น ตู้กาชาเผยผลเองที่ตู้)
      if (typeof done !== 'string') showToast(done.message, 'success', done.link);
      else if (done) showToast(done);
      const refresh = async () => {
        const fresh = await load();
        if (fresh && fresh.wallet.balance !== before) setDelta({ key: Date.now(), value: fresh.wallet.balance - before });
        // แจ้งแถบเมนู/โปรไฟล์ให้ดึงแต้มใหม่ (ค่า 0 = แค่รีเฟรช ไม่เด้งแอนิเมชัน +แต้ม)
        notifyPointsUpdated(0);
      };
      // ตู้กาชา: รอให้แคปซูลเปิดก่อนค่อยโหลดข้อมูลใหม่ ไม่ให้อัลบั้มเฉลยผลก่อน
      if (opts?.refreshAfter) void opts.refreshAfter.then(refresh);
      else await refresh();
      return res;
    } finally {
      setBusy(null);
    }
  }

  if (loadError && !data) {
    return (
      <div className="mx-auto max-w-lg rounded-[28px] border border-rose-200 bg-rose-50 p-6 text-center">
        <p className="text-sm font-bold text-rose-700">{loadError}</p>
        <button onClick={load} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-rose-600 cursor-pointer">
          <RefreshCw className="h-3.5 w-3.5" /> ลองใหม่
        </button>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-12 w-64 rounded-2xl bg-amber-100/70" />
        <div className="h-20 rounded-[26px] bg-amber-50" />
        <div className="grid grid-cols-3 gap-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-[24px] bg-slate-100" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 rounded-[28px] bg-slate-100" />
          ))}
        </div>
      </div>
    );
  }

  const { wallet, prices } = data;
  const level = Math.floor(wallet.lifetime / POINTS_PER_LEVEL) + 1;
  const levelPct = Math.round(((wallet.lifetime % POINTS_PER_LEVEL) / POINTS_PER_LEVEL) * 100);

  const lastTx = data.history?.[0];
  const lastMeta = lastTx ? pointReasonMeta(lastTx.reason) : null;

  // Art = ไอคอนวาดเองสไตล์น่ารัก (mode-icons.tsx)
  const tabs: { id: Tab; Art: (p: { className?: string }) => React.ReactElement; label: string; desc: string; price: number }[] = [
    {
      id: 'mycard',
      Art: MyCardIcon,
      label: 'การ์ดของฉัน',
      desc: 'ดูของที่เพื่อนให้ จัดการฉายา/สติกเกอร์',
      price: 0,
    },
    {
      id: 'titles',
      Art: TitleTagIcon,
      label: 'ตั้งฉายา',
      desc: 'ตั้งฉายาขำๆ ให้เพื่อนร่วมรุ่น',
      price: prices.titleCreate,
    },
    {
      id: 'stickers',
      Art: GachaIcon,
      label: 'ตู้กาชา',
      desc: 'ลุ้นของหายาก สะสมให้ครบอัลบั้ม',
      price: prices.stickerDraw,
    },
  ];

  const rules: Record<Tab, string[]> = {
    mycard: [
      'การ์ดหนังสือรุ่นของคุณ พร้อมดาว ฉายา และสติกเกอร์ที่เพื่อนให้',
      `ส่งดาวให้เพื่อนที่หน้าหนังสือรุ่น ดวงละ ${prices.star} แต้ม (คนเดิมวันละ 1 ดวง) เพื่อนที่ได้ดาวได้ +${prices.starReward} แต้ม`,
      'ตั้งฉายาที่ติดตัวแล้วเป็นฉายาหลักได้ · ลบฉายาจ่ายเท่ามูลค่าฉายา',
      `ลบสติกเกอร์ที่เพื่อนแปะ ${prices.stickerRemove} แต้ม (คืนให้คนแปะ ${prices.stickerRemoveRefund} แต้ม)`,
    ],
    titles: [
      `ตั้งฉายาใหม่ ${prices.titleCreate} แต้ม · เห็นด้วย ${prices.titleAgree} แต้ม`,
      `เพื่อนเห็นด้วยครบ ${prices.titleVotesToActivate} คน ฉายาติดตัว`,
      'ติดตัวแล้วยังกดเห็นด้วยเพิ่มได้ เสียงมากขึ้นอันดับในหนังสือรุ่นสูงขึ้น',
      'ฉายาซ้ำตั้งไม่ได้ ให้กดเห็นด้วยแทน',
      'เจ้าของลบได้ จ่ายเท่ามูลค่าฉายา · ลบแล้วตั้งซ้ำไม่ได้',
    ],
    stickers: [
      `สุ่ม 1 ครั้ง = ${prices.stickerDraw} แต้ม`,
      `R ${data.odds.common}% · SR ${data.odds.rare}% · SSR ${data.odds.legendary}%`,
      // ไม่เขียนว่า "ไม่เสียแต้ม" — ตอนแปะ/คอมเมนต์ไม่หักแต้มก็จริง แต่ต้องจ่ายแต้มสุ่มมาก่อน ผู้ใช้จะเข้าใจผิดว่าฟรี
      // ใช้แล้วหมดไป + ได้ซ้ำเก็บซ้อน (migration 053)
      `ได้ซ้ำเก็บซ้อนเป็นจำนวนชิ้น และคืน ${prices.stickerDuplicateRefund} แต้ม`,
      'ใช้ 1 ครั้ง = 1 ชิ้น ทั้งคอมเมนต์ในฟีดและแปะในหนังสือรุ่นเพื่อน ใช้แล้วหมดไป',
      'ใช้จนหมดแล้วยังนับว่าสะสมแล้วในอัลบั้ม สุ่มได้อีกก็ใช้ต่อได้',
      'แปะในหนังสือรุ่น: มีกี่ชิ้นแปะได้เท่านั้น แปะให้เพื่อนคนเดิมซ้ำได้',
      `ลบสติกเกอร์ที่เพื่อนแปะในหนังสือรุ่นของคุณได้ จ่าย ${prices.stickerRemove} แต้ม (คืนให้คนแปะ ${prices.stickerRemoveRefund} แต้ม)`,
    ],
  };

  return (
    <div
      className="animate-slide-up space-y-3 rounded-[36px] p-3 sm:p-5 lg:space-y-5"
      style={{
        // โทนเดียวกับหน้าหนังสือรุ่น: ม่วง → ชมพู → ฟ้า อ่อนๆ
        background: 'linear-gradient(160deg, #F5F3FF 0%, #FDF2F8 50%, #F0F9FF 100%)',
      }}
    >
      {/* หัวข้อ + ลิงก์เก็บแต้มอยู่แถวเดียวเสมอ (เดิมจอแคบลิงก์ตกบรรทัด หัวหน้าสูงเปลือง) —
          จอแคบกว่า 380px ย่อหัวข้อ/ไอคอน และใช้ป้ายลิงก์สั้น · หัวข้อห้ามขาดบรรทัด ("ละลาย/แต้ม") */}
      <header className="flex items-center justify-between gap-2 px-1 lg:items-end lg:gap-3">
        <div className="min-w-0">
          <h1 className={`${cuteFont.className} flex items-center gap-1.5 whitespace-nowrap text-xl font-bold text-slate-900 min-[380px]:gap-2 min-[380px]:text-2xl sm:text-3xl`}>
            <span className="inline-flex animate-shop-bob" aria-hidden>
              <Coins className="h-5 w-5 text-amber-500 min-[380px]:h-6 min-[380px]:w-6 sm:h-7 sm:w-7" />
            </span>
            ละลายแต้ม
          </h1>
          {/* มือถือ: ซ่อนคำโปรย ประหยัดความสูงให้เห็นเนื้อหาโหมดในจอแรก */}
          <p className="mt-0.5 hidden text-sm text-slate-500 lg:block">เลือกโหมดแล้วเล่นได้เลย ใช้แต้มเติมความทรงจำในหนังสือรุ่น</p>
        </div>
        {/* มือถือ: "เก็บแต้ม" พาออกไปหน้าฟีด → ทำเป็นลิงก์รองชัดๆ ไม่ใช่ปุ่มเด่นสุดในหน้า */}
        <Link
          href="/feed"
          aria-label="เก็บแต้มเพิ่ม — ไปหน้าฟีด"
          className="-mr-1 inline-flex min-h-[40px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-xs font-bold text-emerald-700 underline-offset-2 hover:underline lg:hidden"
        >
          <Target className="h-3.5 w-3.5" aria-hidden />
          <span className="min-[380px]:hidden">เก็บแต้ม</span>
          <span className="hidden min-[380px]:inline">เก็บแต้มเพิ่ม</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </header>

      {/* ───── มือถือ: กระเป๋าแต้มแบบแถบเตี้ย (แต้ม · เลเวล · ประวัติ · วิธีเล่น) — จอใหญ่ใช้การ์ดเต็มด้านล่าง ───── */}
      <section className="relative z-20 lg:hidden" aria-label="กระเป๋าแต้ม">
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-200 bg-white py-2 pl-3 pr-2">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-amber-300 bg-gradient-to-b from-yellow-200 to-amber-400"
            aria-hidden
          >
            <Coins className="h-5 w-5 text-amber-800" />
          </span>
          <div className="min-w-0 flex-1">
            {/* flex-wrap: แต้มหลักร้อย + LV สองหลักบนจอแคบ ป้าย LV ลงบรรทัดใหม่ แทนการล้นไปทับปุ่มประวัติ */}
            <div className="relative flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="flex items-baseline gap-1">
                <span key={wallet.balance} className={`${cuteFont.className} text-2xl font-bold leading-none tabular-nums text-slate-900 animate-shop-pop`}>
                  {wallet.balance}
                </span>
                <span className="text-xs font-bold text-amber-600">แต้ม</span>
              </p>
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-violet-500 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">
                <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden /> LV {level}
              </span>
              {delta && (
                <span
                  key={delta.key}
                  className={`rounded-full px-1.5 py-0.5 text-xs font-extrabold animate-shop-float ${
                    delta.value < 0 ? 'bg-rose-500 text-white' : 'bg-emerald-400 text-emerald-950'
                  }`}
                >
                  {delta.value > 0 ? `+${delta.value}` : delta.value}
                </span>
              )}
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-violet-100">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${Math.max(levelPct, 4)}%`, background: 'linear-gradient(90deg, #A78BFA, #F472B6)' }}
              />
            </div>
            <p className="mt-0.5 text-[11px] leading-tight text-slate-500">อีก {POINTS_PER_LEVEL - (wallet.lifetime % POINTS_PER_LEVEL)} แต้ม เลเวลอัป</p>
          </div>
          <button
            onClick={() => setShowHistory(true)}
            className="flex h-12 w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold text-slate-600 active:bg-slate-100 cursor-pointer"
          >
            <History className="h-4 w-4" aria-hidden /> ประวัติ
          </button>
          <button
            onClick={() => setShowRules(true)}
            className="flex h-12 w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold text-slate-600 active:bg-slate-100 cursor-pointer"
          >
            <CircleHelp className="h-4 w-4" aria-hidden /> วิธีเล่น
          </button>
        </div>
      </section>

      {/* ───── มือถือ: แถบเลือกโหมดแบบแท็บแถวเดียว ติดใต้แถบเมนูตอนเลื่อน (จอใหญ่ใช้การ์ดโหมดใหญ่ด้านล่าง) ───── */}
      <nav className="sticky top-[61px] z-[25] -mx-3 bg-violet-50/90 px-3 py-1.5 backdrop-blur sm:-mx-5 sm:px-5 lg:hidden">
        <div role="tablist" aria-label="เลือกโหมด" className="grid grid-cols-3 gap-1 rounded-2xl border border-violet-100 bg-white p-1">
          {tabs.map((t) => {
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(t.id)}
                className={`flex min-h-[44px] min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl px-1 text-xs font-bold transition-colors cursor-pointer ${
                  on ? 'bg-violet-600 text-white' : 'text-slate-600 active:bg-violet-50'
                }`}
              >
                {/* จอแคบกว่า 380px ซ่อนไอคอน ให้ชื่อโหมดไม่ถูกตัด ("การ์ดของฉั…") */}
                <t.Art className="h-6 w-6 shrink-0 max-[379px]:hidden" />
                <span>{t.label}</span>
                {t.price > 0 && (
                  <span className={`rounded-full px-1 text-[11px] font-extrabold leading-4 ${on ? 'bg-white/20' : 'bg-amber-100 text-amber-700'}`}>
                    <span className="sr-only">ใช้ </span>
                    {t.price}
                    <span className="sr-only"> แต้ม</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* ───── การ์ดผู้เล่น (จอใหญ่เท่านั้น — ติดด้านบนตอนเลื่อน ชิดบน กว้างเต็มแถว) ───── */}
      <section className="relative z-20 hidden sm:sticky sm:top-[60px] lg:top-3 lg:block" aria-label="กระเป๋าแต้ม">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[26px] border-2 border-amber-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-amber-300 bg-gradient-to-b from-yellow-200 to-amber-400 animate-shop-bob"
              aria-hidden
            >
              {/* วงเหรียญเป็นสีทองอยู่แล้ว ใช้ทองเข้มให้ไอคอนยังมองเห็น */}
              <Coins className="h-6 w-6 text-amber-800" />
            </span>
            <div className="relative">
              <p className="text-xs font-bold text-amber-600">แต้มของฉัน</p>
              <p key={wallet.balance} className={`${cuteFont.className} text-3xl font-bold leading-none tabular-nums text-slate-900 animate-shop-pop`}>
                {wallet.balance}
              </p>
              {delta && (
                <span
                  key={delta.key}
                  className={`absolute left-full top-3 ml-2 rounded-full px-2 py-0.5 text-sm font-extrabold animate-shop-float ${
                    delta.value < 0 ? 'bg-rose-500 text-white' : 'bg-emerald-400 text-emerald-950'
                  }`}
                >
                  {delta.value > 0 ? `+${delta.value}` : delta.value}
                </span>
              )}
            </div>
          </div>

          <div className="min-w-[170px] flex-1 sm:max-w-sm">
            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-500 px-2 py-0.5 text-white">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden /> LV {level}
              </span>
              <span className="text-slate-500">อีก {POINTS_PER_LEVEL - (wallet.lifetime % POINTS_PER_LEVEL)} แต้ม เลเวลอัป!</span>
            </div>
            <div className="mt-1.5 h-3 overflow-hidden rounded-full border-2 border-violet-100 bg-violet-50">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(levelPct, 4)}%`,
                  background: 'repeating-linear-gradient(135deg, #A78BFA 0 8px, #F472B6 8px 16px)',
                }}
              />
            </div>
            {lastTx && lastMeta && (
              <p className="mt-1 truncate text-xs text-slate-400">
                ล่าสุด: {lastMeta.icon} {lastMeta.label}{' '}
                <span className={lastTx.points >= 0 ? 'font-bold text-emerald-600' : 'font-bold text-rose-500'}>
                  {lastTx.points > 0 ? `+${lastTx.points}` : lastTx.points}
                </span>
              </p>
            )}
          </div>

          <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
            <button onClick={() => setShowHistory(true)} className={`${GAME_BTN} ${BTN.white} flex-1 px-3.5 py-2 text-xs sm:flex-none`}>
              <History className="h-3.5 w-3.5" aria-hidden /> ประวัติ
            </button>
            <button onClick={() => setShowRules(true)} className={`${GAME_BTN} ${BTN.white} flex-1 px-3.5 py-2 text-xs sm:flex-none`}>
              <CircleHelp className="h-3.5 w-3.5" aria-hidden /> วิธีเล่น
            </button>
            <Link href="/feed" className={`${GAME_BTN} ${BTN.mint} flex-1 px-3.5 py-2 text-xs sm:flex-none`}>
              <Target className="h-3.5 w-3.5" aria-hidden /> เก็บแต้ม
            </Link>
          </div>
        </div>
      </section>

      {/* ───── เลือกโหมด ───── */}
      <nav className="hidden grid-cols-3 gap-2.5 sm:gap-4 lg:grid" aria-label="เลือกโหมด">
        {tabs.map((t) => {
          const on = tab === t.id;
          const theme = MODE[t.id];
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-current={on ? 'page' : undefined}
              className={`group relative flex flex-col items-center gap-1.5 rounded-[24px] border-2 p-3 text-center transition-all cursor-pointer sm:flex-row sm:gap-3 sm:p-4 sm:text-left ${
                on ? `${theme.tileOn} -translate-y-1` : `${theme.tileOff} hover:-translate-y-0.5`
              }`}
            >
              {on && (
                <span aria-hidden className="absolute -top-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-slate-900 px-2 py-0.5 text-xs font-bold text-white sm:left-auto sm:right-3 sm:translate-x-0">
                  <Play className="h-3.5 w-3.5 fill-current" /> กำลังเล่น
                </span>
              )}
              <span
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-transform group-hover:scale-110 group-hover:-rotate-6 sm:h-14 sm:w-14 ${
                  on ? 'bg-white/45' : theme.iconBg
                }`}
                aria-hidden
              >
                <t.Art className="h-10 w-10 sm:h-12 sm:w-12" />
              </span>
              <span className="min-w-0">
                <span className={`${cuteFont.className} block text-base font-bold leading-tight sm:text-lg`}>{t.label}</span>
                <span className={`hidden text-xs sm:block ${on ? 'opacity-90' : 'text-slate-400'}`}>{t.desc}</span>
                {t.price > 0 && (
                  <span className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${on ? 'bg-white/30' : theme.chip}`}>
                    <Coins className="h-3.5 w-3.5 text-amber-500" aria-hidden /> {t.price}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </nav>

      {tab === 'mycard' && <MyCardSection data={data} busy={busy} run={run} />}
      {tab === 'titles' && <TitlesSection data={data} busy={busy} run={run} />}
      {tab === 'stickers' && <StickersSection data={data} busy={busy} run={run} />}

      {showHistory && <PointsHistoryDialog items={data.history ?? []} onClose={() => setShowHistory(false)} />}

      {toast && (
        <div
          role="status"
          className={`fixed inset-x-3 bottom-24 z-[70] mx-auto flex max-w-sm items-center gap-2.5 rounded-2xl border-2 bg-white px-4 py-3 text-sm font-bold animate-shop-pop lg:bottom-6 ${
            toast.tone === 'success' ? 'border-emerald-300 text-emerald-800 ' : 'border-rose-300 text-rose-700 '
          }`}
        >
          {toast.tone === 'success' ? (
            <CircleCheck className="h-6 w-6 shrink-0" aria-hidden />
          ) : (
            <CircleAlert className="h-6 w-6 shrink-0" aria-hidden />
          )}
          <span className="min-w-0 flex-1">
            {toast.message}
            {toast.link && (
              <Link href={toast.link.href} className="mt-1 block text-xs font-extrabold text-pink-600 underline underline-offset-2">
                {toast.link.label} →
              </Link>
            )}
          </span>
        </div>
      )}
      {showRules && (
        <RulesDialog
          onClose={() => setShowRules(false)}
          sections={[
            {
              id: 'earn',
              icon: Coins,
              title: 'วิธีหาแต้ม',
              items: [
                'ถูกใจโพสต์ +1 (ยกเลิกถูกใจ −1)',
                'คอมเมนต์แรกในแต่ละโพสต์ +1',
                'โหวตโพล +3–10 ตามที่โพลกำหนด',
                `คำคมของคุณได้ดาว +${prices.starReward}`,
                'ใช้แต้มแล้วเลเวลไม่ลด (เลเวลคิดจากแต้มสะสม)',
              ],
            },
            { id: 'mycard', icon: IdCard, title: 'การ์ดของฉัน', items: rules.mycard, active: tab === 'mycard' },
            { id: 'titles', icon: Tag, title: 'ฉายาจากเพื่อน', items: rules.titles, active: tab === 'titles' },
            { id: 'stickers', icon: Gift, title: 'ตู้สุ่มสติกเกอร์', items: rules.stickers, active: tab === 'stickers' },
          ]}
        />
      )}
      {contentWarning && <ContentWarningModal warning={contentWarning} onClose={() => setContentWarning(null)} />}
    </div>
  );
}

/** refreshAfter: โหลดข้อมูลใหม่หลัง promise นี้จบ (ตู้กาชารอเผยผลก่อน) — ไม่ใส่ = โหลดทันที */
type RunOptions = { refreshAfter?: Promise<unknown> };
type RunFn = (key: string, url: string, body: unknown, success: (d: any) => SuccessResult, opts?: RunOptions) => Promise<any>;
interface SectionProps {
  data: ShopOverview;
  busy: string | null;
  run: RunFn;
}

/** แจ้งแต้มไม่พอ พร้อมทางไปเก็บแต้ม */
function NotEnough({ need, have }: { need: number; have: number }) {
  return (
    <p className="text-xs text-rose-500">
      แต้มไม่พอ ขาดอีก {need - have} แต้ม ·{' '}
      <Link href="/feed" className="-my-2 inline-flex min-h-9 items-center px-1 font-bold underline underline-offset-2">
        ไปเก็บแต้ม
      </Link>
    </p>
  );
}

/* ───────────────────────── ส่วนที่ 1 · การ์ดของฉัน ───────────────────────── */

/**
 * การ์ดของฉัน — การ์ดหนังสือรุ่นของตัวเอง (สติกเกอร์จากเพื่อนแปะรอบการ์ด) + สรุปของที่ได้รับ
 * จัดการฉายา (ตั้งเป็นฉายาหลัก/ลบ) และสติกเกอร์ (ลบ 5 แต้ม คืนคนแปะ 1) ได้ที่นี่ที่เดียว
 * ส่งดาวให้เพื่อนทำที่หน้าหนังสือรุ่น (เดิมมีโหมดส่งดาวซ้ำกับหนังสือรุ่น จึงเปลี่ยนเป็นโหมดนี้)
 */
function MyCardSection({ data, busy, run }: SectionProps) {
  const { prices, wallet } = data;
  const me = data.quotes.find((q) => q.isMine) ?? null;
  const rank = me ? data.ranking.find((r) => r.userId === me.userId)?.rank : undefined;

  if (!me) {
    return (
      <div className="rounded-[28px] border-2 border-dashed border-amber-300 bg-white/80 p-10 text-center">
        <IdCard className="mx-auto h-10 w-10 text-slate-300" strokeWidth={1.5} aria-hidden />
        <p className={`${cuteFont.className} mt-2 text-xl font-bold text-slate-800`}>ยังไม่มีการ์ดในหนังสือรุ่น</p>
        <p className="mt-1 text-sm text-slate-500">เขียนคำคมและเผยแพร่หนังสือรุ่นก่อน เพื่อนถึงจะส่งดาว ตั้งฉายา และแปะสติกเกอร์ให้คุณได้</p>
        <Link href="/search" className={`${GAME_BTN} ${BTN.amber} mt-5 px-5 py-2.5 text-sm`}>
          <PenLine className="h-4 w-4" aria-hidden /> ไปเขียนคำคมในหนังสือรุ่น
        </Link>
      </div>
    );
  }

  const removal: StickerRemoval = {
    cost: prices.stickerRemove,
    refund: prices.stickerRemoveRefund,
    canAfford: wallet.balance >= prices.stickerRemove,
    onRemove: async (placementId) =>
      Boolean(
        await run('remove-sticker', '/api/shop/sticker', { action: 'remove', placementId }, (r) =>
          `ลบ "${r.stickerName}" ออกแล้ว (ใช้ ${r.cost} แต้ม คืนให้คนแปะ ${prices.stickerRemoveRefund} แต้ม)`
        )
      ),
  };
  const activeTitles = me.titles.filter((t) => t.status === 'active').length;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:gap-6 xl:grid-cols-[minmax(0,440px)_minmax(0,1fr)] xl:items-start">
      {/* grid-cols-[minmax(0,1fr)]: ไม่ประกาศคอลัมน์ = คอลัมน์ขยายตามเนื้อหาที่กว้างสุด (เช่นสติกเกอร์รูปภาพ) จนการ์ดล้นจอมือถือ */}
      {/* การ์ดของฉัน (จอใหญ่: เว้นขอบให้สติกเกอร์ยื่นออกนอกกรอบได้ · มือถือ: สติกเกอร์อยู่ในกรอบการ์ด จึงไม่ต้องเว้นขอบ) */}
      <div className="py-1 lg:px-8 lg:py-5 xl:sticky xl:top-32">
        <div className="relative mx-auto w-full max-w-md">
          <div className="relative space-y-4 rounded-3xl border border-amber-200 bg-white p-4 text-center lg:rounded-[36px] lg:border-2 lg:p-7">
            <QuoteCardBody quote={me} rank={rank} />
            <p className="flex items-center justify-center gap-1 text-sm font-extrabold text-amber-600">
              <Star className={`h-5 w-5 ${me.totalStars > 0 ? 'fill-amber-400 text-amber-400' : 'text-amber-300'}`} />
              {me.totalStars} <span className="font-semibold text-slate-400">ดาว</span>
            </p>
          </div>
          <StickerScatter key={me.userId} pieces={me.placements} removal={removal} contained moreHref="#friend-stickers" />
        </div>
        {/* จอสัมผัสไม่มีการชี้ (hover) — มือถือบอกให้ "แตะ" แทน */}
        <p className="mt-3 text-center text-xs text-slate-400 lg:mt-6">
          <span className="lg:hidden">แตะสติกเกอร์รอบการ์ดเพื่อดูว่าใครแปะ</span>
          <span className="hidden lg:inline">ชี้ที่สติกเกอร์รอบการ์ดเพื่อดูว่าใครแปะ</span> · ลบได้ {prices.stickerRemove} แต้ม
        </p>
      </div>

      <div className="space-y-3 lg:space-y-5">
        {/* มือถือ: สรุปเป็นชิปเล็กแถวเดียว (ดาวโชว์บนการ์ดแล้ว ไม่ซ้ำ) */}
        <div className="flex flex-wrap justify-center gap-2 lg:hidden">
          <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700">
            <Tag className="h-3.5 w-3.5" aria-hidden /> ฉายาติดตัว {activeTitles}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-pink-50 px-3 py-1 text-xs font-bold text-pink-700">
            <Sparkles className="h-3.5 w-3.5" aria-hidden /> สติกเกอร์ {me.placements.length}
          </span>
        </div>
        {/* สรุปของที่ได้รับ (จอใหญ่) */}
        <section className={`${MODE.mycard.card} hidden grid-cols-3 divide-x-2 divide-amber-100 p-4 text-center lg:grid`}>
          {[
            { Icon: Star, tint: 'fill-amber-400 text-amber-400', n: me.totalStars, label: 'ดาวที่ได้รับ' },
            { Icon: Tag, tint: 'text-violet-500', n: activeTitles, label: 'ฉายาติดตัว' },
            { Icon: Sparkles, tint: 'text-pink-500', n: me.placements.length, label: 'สติกเกอร์' },
          ].map((s) => (
            <div key={s.label} className="px-2">
              <p className={`${cuteFont.className} flex items-center justify-center gap-1.5 text-3xl font-bold tabular-nums text-slate-900`}>
                <s.Icon className={`h-6 w-6 ${s.tint}`} aria-hidden /> {s.n}
              </p>
              <p className="text-xs font-bold text-slate-500">{s.label}</p>
            </div>
          ))}
        </section>

        <MyTitles me={me} data={data} busy={busy} run={run} />

        {/* สติกเกอร์บนการ์ด: รายการพร้อมคนแปะ ลบได้ */}
        <MyStickers me={me} removal={removal} />
      </div>
    </div>
  );
}

/** ส่วนบนของการ์ดคำคม: รูป · เหรียญ · ป้ายรุ่น/อันดับ · ชื่อ · ฉายา · คำคม (ไม่มีข้อมูลที่ทำงาน) */
function QuoteCardBody({ quote, rank }: { quote: ShopQuote; rank?: number }) {
  const titles = quote.titles.filter((t) => t.status === 'active').sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
  const medal = rank !== undefined && rank <= 3 ? MEDALS[rank - 1] : null;
  return (
    <>
      <div className="relative mx-auto w-fit">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={sizedSrc(quote.avatarUrl, 128) || DEFAULT_AVATAR} width={128} height={128} alt={quote.name} className="mx-auto h-24 w-24 rounded-3xl object-cover ring-4 ring-amber-100 lg:h-32 lg:w-32" />
        {medal && (
          <span
            className={`absolute -right-3 -top-3 flex h-11 w-11 rotate-6 items-center justify-center rounded-full border-2 border-white ${medal.ring}`}
            title={`ดาวเด่นอันดับ ${rank}`}
            aria-hidden
          >
            <Medal className={`h-6 w-6 ${medal.tint}`} />
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {quote.generation && (
            <span className="rounded-full border border-violet-200 bg-violet-100 px-2.5 py-0.5 text-xs font-extrabold text-violet-700">
              {quote.generation}
            </span>
          )}
          {medal && (
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-extrabold ${medal.chip}`}>
              <Trophy className="h-3.5 w-3.5" aria-hidden /> อันดับ {rank}
            </span>
          )}
        </div>
        <h2 className={`${cuteFont.className} text-2xl font-bold text-slate-900`}>{quote.name}</h2>
        {titles.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1.5">
            {titles.map((t) => (
              <TitleTag key={t.id} label={t.label} featured={t.isFeatured} size={t.isFeatured ? 'md' : 'sm'} />
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-amber-200/60 bg-amber-50/80 p-4 lg:p-5">
        <p className="text-3xl leading-none text-amber-400" aria-hidden>
          “
        </p>
        <p className="text-base font-bold italic leading-relaxed text-amber-950">{quote.quote}</p>
      </div>
    </>
  );
}

/** ฉายาของฉัน — ตั้งเป็นฉายาหลัก / ลบ (จ่ายเท่ามูลค่าฉายา) · ย้ายมาจากโหมดตั้งฉายา */
function MyTitles({ me, data, busy, run }: SectionProps & { me: ShopQuote }) {
  const { prices, wallet } = data;
  const needed = prices.titleVotesToActivate;
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);

  // ปุ่มตั้งเป็นฉายาหลัก — จอใหญ่อยู่มุมขวาบนของรายการ · มือถืออยู่แถวปุ่มด้านล่างคู่กับ "ลบออก"
  const featureButton = (t: ShopTitle, className: string) => (
    <button
      disabled={busy !== null}
      onClick={() =>
        run(`feature-${t.id}`, '/api/shop/title', { action: 'feature', titleId: t.isFeatured ? null : t.id }, () =>
          t.isFeatured ? 'เลิกโชว์ฉายาแล้ว' : `โชว์ "${t.label}" เป็นฉายาหลักแล้ว`
        )
      }
      className={`min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold cursor-pointer ${
        t.isFeatured ? 'bg-violet-500 text-white' : 'bg-violet-50 text-violet-700 hover:bg-violet-100'
      } ${className}`}
    >
      {t.isFeatured ? (
        <>
          <Star className="h-3.5 w-3.5 fill-current" aria-hidden /> ฉายาหลัก
        </>
      ) : (
        'ตั้งเป็นฉายาหลัก'
      )}
    </button>
  );

  return (
    <section className={`${MODE.mycard.card} p-4 lg:p-5`}>
      <h3 className={`${cuteFont.className} flex items-center gap-1.5 text-lg font-bold text-slate-900`}>
        <Sparkles className="h-4 w-4 text-violet-500" /> ฉายาของฉัน
      </h3>
      {me.titles.length === 0 ? (
        <p className="mt-3 rounded-2xl bg-slate-50 py-5 text-center text-xs text-slate-500">ยังไม่มีใครตั้งฉายาให้คุณ</p>
      ) : (
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {me.titles.map((t) => (
            <li key={t.id} className={`rounded-2xl bg-white p-3 ring-1 lg:ring-2 ${t.isFeatured ? 'ring-violet-400' : 'ring-violet-100'}`}>
              {/* แถวบนตัดบรรทัดได้: ช่องแคบ (เช่นกริด 2 คอลัมน์ในแผงขวาบนเดสก์ท็อป ~190px) ปุ่มฉายาหลักลงบรรทัดใหม่
                  แทนการบีบข้อความจนเหลือตัวอักษรเดียวต่อบรรทัด */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 basis-40">
                  <TitleTag label={t.label} featured={t.isFeatured} />
                  {/* รูปคนเห็นด้วยไม่หด (shrink-0 ใน VoterSlots) — ข้อความที่ไม่พอที่ขึ้นบรรทัดใหม่ใต้รูป ไม่ทับและไม่ถูกบีบ */}
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-400">
                    <VoterSlots voters={t.voters} needed={needed} size={20} />
                    <span>
                      {t.status === 'active' ? 'ติดตัวแล้ว' : 'รอเสียง'} · ตั้งโดย {t.createdByName ?? 'ผู้ใช้ที่ลบบัญชีแล้ว'}
                    </span>
                  </p>
                </div>
                {t.status === 'active' && featureButton(t, 'ml-auto hidden lg:inline-flex')}
              </div>
              {confirmRemoveId === t.id ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl bg-rose-50 px-2.5 py-1.5 text-xs">
                  <span className="font-semibold text-rose-700">ลบออกใช้ {t.value} แต้ม?</span>
                  <button
                    disabled={busy !== null || wallet.balance < t.value}
                    onClick={async () => {
                      await run(`remove-${t.id}`, '/api/shop/title', { action: 'remove', titleId: t.id }, (r) => `ลบฉายา "${t.label}" แล้ว (ใช้ ${r.cost} แต้ม)`);
                      setConfirmRemoveId(null);
                    }}
                    className="inline-flex min-h-[32px] items-center rounded-full bg-rose-600 px-3 py-0.5 font-bold text-white disabled:opacity-40 cursor-pointer"
                  >
                    ลบ
                  </button>
                  <button onClick={() => setConfirmRemoveId(null)} className="inline-flex min-h-[32px] items-center px-2 font-semibold text-slate-500 cursor-pointer">
                    ยกเลิก
                  </button>
                  {wallet.balance < t.value && <span className="w-full text-rose-500">แต้มไม่พอ (มี {wallet.balance})</span>}
                </div>
              ) : (
                <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 lg:mt-0 lg:block">
                  <button
                    onClick={() => setConfirmRemoveId(t.id)}
                    className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-slate-400 hover:text-rose-500 cursor-pointer lg:-mb-2 lg:mt-0.5"
                  >
                    <Trash2 className="h-3 w-3" /> ไม่ชอบ? ลบออก ({t.value} แต้ม)
                  </button>
                  {t.status === 'active' && featureButton(t, 'inline-flex lg:hidden')}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** สติกเกอร์บนการ์ดของฉัน — รายการพร้อมคนแปะ ลบได้ (ยืนยันก่อนหักแต้ม เหมือนลบฉายา) */
function MyStickers({ me, removal }: { me: ShopQuote; removal: StickerRemoval }) {
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);

  async function remove(placementId: number) {
    setRemovingId(placementId);
    try {
      if ((await removal.onRemove(placementId)) === true) setConfirmId(null);
    } finally {
      setRemovingId(null);
    }
  }

  return (
    // id: ปลายทางของป้าย "+N" บนการ์ด (มือถือ) · scroll-mt เผื่อ header + แท็บโหมดที่ติดด้านบน
    <section id="friend-stickers" className={`${MODE.mycard.card} scroll-mt-36 p-4 lg:p-5`}>
      <h3 className={`${cuteFont.className} flex items-center gap-1.5 text-lg font-bold text-slate-900`}>
        <Sparkles className="h-5 w-5 text-pink-500" aria-hidden /> สติกเกอร์จากเพื่อน
      </h3>
      <p className="text-xs text-slate-500">
        ลบได้ชิ้นละ {removal.cost} แต้ม (คืนให้คนแปะ {removal.refund} แต้ม)
      </p>
      {me.placements.length === 0 ? (
        <p className="mt-3 rounded-2xl bg-slate-50 py-5 text-center text-xs text-slate-500">ยังไม่มีใครแปะสติกเกอร์ให้คุณ</p>
      ) : (
        // โชว์ 3 แถว (การ์ดสูง 81px × 3 + ช่องว่าง 8px × 2 + ขอบ) ที่เหลือเลื่อนดูในกล่อง
        <ul className="mt-3 grid grid-cols-1 max-h-[268px] gap-2 overflow-y-auto overscroll-contain p-0.5 pr-1.5 sm:grid-cols-2">
          {me.placements.map((p) => (
            <li key={p.placementId} className="flex items-center gap-3 rounded-2xl bg-white p-2.5 ring-1 ring-amber-100 lg:ring-2">
              <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 ${RARITY_STYLE[p.rarity].frame}`}>
                <StickerFace sticker={p} size={36} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-800">
                  {p.name} <span className={`ml-1 rounded-full px-1.5 text-xs font-bold ${RARITY_STYLE[p.rarity].badge}`}>{RARITY_STYLE[p.rarity].label}</span>
                </p>
                <p className="truncate text-xs text-slate-400">แปะโดย {p.fromName ?? 'ผู้ใช้ที่ลบบัญชีแล้ว'}</p>
                {confirmId === p.placementId ? (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-semibold text-rose-700">ลบใช้ {removal.cost} แต้ม?</span>
                    <button
                      disabled={!removal.canAfford || removingId !== null}
                      onClick={() => remove(p.placementId)}
                      className="inline-flex min-h-[32px] items-center rounded-full bg-rose-600 px-3 py-0.5 font-bold text-white disabled:opacity-40 cursor-pointer"
                    >
                      {removingId === p.placementId ? 'กำลังลบ…' : 'ลบ'}
                    </button>
                    <button onClick={() => setConfirmId(null)} className="inline-flex min-h-[32px] items-center px-2 font-semibold text-slate-500 cursor-pointer">
                      ยกเลิก
                    </button>
                    {!removal.canAfford && <span className="w-full text-rose-500">แต้มไม่พอ</span>}
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmId(p.placementId)}
                    className="-my-1.5 inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" /> ลบออก · <Coins className="h-3.5 w-3.5 text-amber-500" aria-hidden />
                    {removal.cost}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** แถบเสียงเห็นด้วยเป็นรูปเพื่อน: เติมช่องตามลำดับคนที่กด ช่องว่าง = "?" · เกินจำนวนที่ต้องการแสดง +N */
function VoterSlots({ voters, needed, size = 26 }: { voters: ShopTitle['voters']; needed: number; size?: number }) {
  const extra = voters.length - needed;
  return (
    // shrink-0 + รูป max-w-none: preflight ใส่ img{max-width:100%} ทำให้กลุ่มรูปหดในแถว flex แล้วทับข้อความข้างๆ
    <span className="inline-flex shrink-0 items-center" aria-label={`เห็นด้วย ${voters.length} จาก ${needed} คน`}>
      {Array.from({ length: needed }).map((_, i) => {
        const v = voters[i];
        return v ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={v.userId}
            src={sizedSrc(v.avatarUrl, size) || DEFAULT_AVATAR} width={size} height={size} loading="lazy" decoding="async"
            alt=""
            title={v.name}
            className={`max-w-none shrink-0 rounded-full border-2 border-white object-cover ring-1 ring-violet-200 ${i > 0 ? '-ml-1.5' : ''}`}
            style={{ width: size, height: size }}
          />
        ) : (
          <span
            key={`empty-${i}`}
            className={`flex shrink-0 items-center justify-center rounded-full border-2 border-dashed border-violet-200 bg-violet-50 text-xs font-bold text-violet-300 ${i > 0 ? '-ml-1.5' : ''}`}
            style={{ width: size, height: size }}
          >
            ?
          </span>
        );
      })}
      {extra > 0 && <span className="ml-1 text-xs font-bold text-violet-600">+{extra}</span>}
    </span>
  );
}

/** short = ป้ายสั้นบนมือถือ ให้ 3 ขั้นอยู่แถวเดียวที่ 360px (จอใหญ่ใช้ label เต็ม) */
function StepBadge({ n, label, short, done }: { n: number; label: string; short?: string; done: boolean }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-bold min-[360px]:text-xs lg:gap-1.5 ${done ? 'text-emerald-600' : 'text-slate-400'}`}>
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${
          done ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-400'
        }`}
      >
        {done ? <Check className="h-3 w-3" /> : n}
      </span>
      {short ? (
        <>
          <span className="lg:hidden">{short}</span>
          <span className="hidden lg:inline">{label}</span>
        </>
      ) : (
        label
      )}
    </span>
  );
}

/** คำสำหรับปุ่ม 🎲 สุ่มไอเดียฉายา (หน้า + หลัง) */
const IDEA_FRONT = ['สาย', 'เทพ', 'เจ้าแม่', 'ราชา', 'มนุษย์', 'เซียน', 'นักล่า', 'ตัวตึง', 'ขุนพล', 'จอมยุทธ์'];
const IDEA_BACK = [
  { w: 'โค้ด', e: '💻' },
  { w: 'สไลด์', e: '📊' },
  { w: 'กาแฟ', e: '☕' },
  { w: 'ส่งงานตีสาม', e: '🌙' },
  { w: 'ชาบู', e: '🍲' },
  { w: 'แคปชั่น', e: '✍️' },
  { w: 'เกมมือถือ', e: '🎮' },
  { w: 'ประชุม', e: '🗣️' },
  { w: 'แก้บั๊ก', e: '🐞' },
  { w: 'ถ่ายรูป', e: '📸' },
  { w: 'ขนมหวาน', e: '🍰' },
  { w: 'นอนดึก', e: '🦉' },
];
function randomIdea() {
  const back = IDEA_BACK[Math.floor(Math.random() * IDEA_BACK.length)];
  return `${back.e} ${IDEA_FRONT[Math.floor(Math.random() * IDEA_FRONT.length)]}${back.w}`;
}

/* ───────────────────────── ส่วนที่ 2 · ตั้งฉายา (เครื่องปั๊ม + ปัดการ์ดโหวต) ───────────────────────── */

function TitlesSection({ data, busy, run }: SectionProps) {
  const { prices, wallet } = data;
  const [friendId, setFriendId] = useState<number | null>(null);
  const [label, setLabel] = useState('');
  const [rolling, setRolling] = useState(false);
  // ปั๊มสำเร็จ → ตราปั๊มบนการ์ดตัวอย่าง (key เปลี่ยน = เล่นแอนิเมชันใหม่)
  const [stamp, setStamp] = useState<{ key: number; label: string } | null>(null);
  // ฉายาที่เพิ่งติดตัวเพราะเสียงของเรา → ป๊อปอัปฉลองกลางจอ
  const [celebrate, setCelebrate] = useState<{ t: ShopTitle; q: ShopQuote; voters: ShopTitle['voters'] } | null>(null);
  const closeCelebrate = useCallback(() => setCelebrate(null), []);
  const friend = data.quotes.find((q) => q.userId === friendId) ?? null;
  const needed = prices.titleVotesToActivate;
  // มือถือ: แบ่งโหมดฉายาเป็น 3 แท็บย่อย ไม่ให้หน้ายาวต่อกัน ~2000px · จอใหญ่ (lg+) แสดงครบทุกส่วนเหมือนเดิม (ซ่อนด้วย max-lg: เท่านั้น)
  const [view, setView] = useState<TitleView>('vote');

  // ฉายาของเพื่อนที่ยังรอเสียง (ไม่รวมที่ตัวเองตั้ง/เห็นด้วยแล้ว) ใกล้ครบขึ้นก่อน → กองการ์ดปัดโหวต
  const waiting = useMemo(
    () =>
      data.quotes
        .filter((q) => !q.isMine)
        .flatMap((q) => q.titles.filter((t) => t.status === 'pending' && !t.createdByMe && !t.votedByMe).map((t) => ({ q, t })))
        .sort((a, b) => b.t.voteCount - a.t.voteCount),
    [data.quotes]
  );

  // ฉายาเพื่อนที่เราเห็นด้วยและติดตัวแล้ว (แผง "ฉายาที่คุณช่วยให้ติดตัว")
  const helped = useMemo(
    () =>
      data.quotes
        .filter((q) => !q.isMine)
        .flatMap((q) => q.titles.filter((t) => t.status === 'active' && t.votedByMe).map((t) => ({ q, t }))),
    [data.quotes]
  );

  // ฉายาที่เราปั๊มเองและยังรอเสียง (ติดตามความคืบหน้าในแผงข้างของกองการ์ด)
  const mine = useMemo(
    () => data.quotes.flatMap((q) => q.titles.filter((t) => t.createdByMe && t.status === 'pending').map((t) => ({ q, t }))),
    [data.quotes]
  );

  async function agree(t: ShopTitle): Promise<{ activated: boolean } | null> {
    const res = await run(`agree-${t.id}`, '/api/shop/title', { action: 'agree', titleId: t.id }, (r) =>
      r.activated ? '' : `เห็นด้วยกับ "${t.label}" แล้ว`
    );
    const q = data.quotes.find((x) => x.titles.some((y) => y.id === t.id));
    if (res?.activated && q) setCelebrate({ t, q, voters: t.voters });
    return res ? { activated: Boolean(res.activated) } : null;
  }

  async function create() {
    if (!friend || !label.trim()) return;
    const stamped = label.trim();
    const res = await run('create-title', '/api/shop/title', { action: 'create', ownerId: friend.userId, label }, () =>
      `ปั๊มฉายา "${stamped}" ให้ ${friend.name} แล้ว รอเพื่อนเห็นด้วยอีก ${needed} คน`
    );
    if (res) {
      setStamp((prev) => ({ key: (prev?.key ?? 0) + 1, label: stamped }));
      setLabel('');
    }
  }

  /** 🎲 หมุนคำแบบสล็อตสั้นๆ แล้วหยุดที่ไอเดียสุดท้าย */
  function rollIdea() {
    if (rolling) return;
    setRolling(true);
    let n = 0;
    const timer = setInterval(() => {
      setLabel(randomIdea());
      if (++n >= 9) {
        clearInterval(timer);
        setRolling(false);
      }
    }, 70);
  }

  const agreeButton = (t: ShopTitle) => (
    <button
      disabled={busy !== null || wallet.balance < prices.titleAgree}
      onClick={() => agree(t)}
      className={`${GAME_BTN} ${BTN.violet} px-3 py-1 text-xs`}
    >
      {busy === `agree-${t.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <ThumbsUp className="h-3.5 w-3.5" aria-hidden />} เห็นด้วย · {prices.titleAgree}
    </button>
  );

  return (
    // grid-cols-1 = minmax(0,1fr): ไม่ให้แถวรายชื่อเพื่อน (เลื่อนแนวนอน) ดันคอลัมน์จนกว้างเกินจอ
    <div className="grid grid-cols-1 gap-3 lg:gap-5">
      {/* มือถือ: แท็บย่อย โหวต / ปั๊ม / ของฉัน */}
      <div role="tablist" aria-label="เมนูฉายา" className="grid grid-cols-3 gap-1 rounded-2xl bg-violet-100/70 p-1 lg:hidden">
        {(
          [
            { id: 'vote', label: 'โหวตฉายา', n: waiting.length },
            { id: 'stamp', label: 'ปั๊มฉายา', n: null },
            { id: 'mine', label: 'ของฉัน', n: mine.length + helped.length },
          ] as { id: TitleView; label: string; n: number | null }[]
        ).map((v) => {
          const on = view === v.id;
          return (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setView(v.id)}
              className={`flex min-h-[40px] items-center justify-center gap-1 whitespace-nowrap rounded-xl px-1 text-xs font-bold transition-colors cursor-pointer ${
                on ? 'bg-white text-violet-700 shadow-sm' : 'text-violet-500'
              }`}
            >
              {v.label}
              {v.n !== null && v.n > 0 && (
                <span className={`rounded-full px-1.5 text-[11px] leading-4 ${on ? 'bg-violet-500 text-white' : 'bg-violet-200/70 text-violet-600'}`}>{v.n}</span>
              )}
            </button>
          );
        })}
      </div>

      {celebrate && (
        <TitleActivatedDialog
          label={celebrate.t.label}
          friendName={celebrate.q.name}
          avatarUrl={celebrate.q.avatarUrl}
          voters={celebrate.voters}
          titleClassName={cuteFont.className}
          onClose={closeCelebrate}
        />
      )}

      {/* ───── เครื่องปั๊มฉายา ───── */}
      <section
        id="title-stamp-machine"
        className={`${MODE.titles.card} min-w-0 scroll-mt-32 space-y-4 p-4 lg:p-5 ${view === 'stamp' ? '' : 'max-lg:hidden'}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={`${cuteFont.className} flex items-center gap-1.5 text-lg font-bold text-slate-900`}>
            <Tag className="h-5 w-5 text-violet-500" aria-hidden /> เครื่องปั๊มฉายา
          </h2>
          {/* จอแคบกว่า 360px: ช่องไฟแคบลงให้ 3 ขั้นยังอยู่บรรทัดเดียว · flex-wrap กันล้นไว้เป็นทางสุดท้าย */}
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-[360px]:gap-x-2.5 lg:gap-3">
            <StepBadge n={1} label="เลือกเพื่อน" done={Boolean(friend)} />
            <StepBadge n={2} label="ตั้งฉายา" done={Boolean(friend && label.trim())} />
            <StepBadge n={3} label={`เพื่อนเห็นด้วย ${needed} คน`} short={`รอ ${needed} เสียง`} done={false} />
          </div>
        </div>
        <FriendPicker quotes={data.quotes} selectedId={friendId} onSelect={setFriendId} />

        {friend ? (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 animate-fade-in md:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
            <StampPreview friend={friend} label={label.trim()} stamp={stamp} />

            <div className="min-w-0 space-y-3">
              {friend.titles.length > 0 && (
                <FriendTitleCloud
                  key={friend.userId}
                  friendName={friend.name}
                  titles={friend.titles}
                  needed={needed}
                  action={(t) =>
                    t.createdByMe ? (
                      <span className="text-xs font-semibold text-slate-400">คุณตั้ง</span>
                    ) : t.votedByMe ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-violet-500">
                        <Check className="h-3 w-3" /> เห็นด้วยแล้ว
                      </span>
                    ) : (
                      agreeButton(t)
                    )
                  }
                />
              )}

              <div>
                <p className="mb-1.5 flex items-center gap-1 text-xs font-bold text-slate-500">
                  <Wand2 className="h-3.5 w-3.5 text-violet-500" /> ไอเดียฉายา กดเพื่อใช้ได้เลย
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {TITLE_IDEAS.map((idea) => (
                    <button
                      key={idea}
                      onClick={() => setLabel(idea)}
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                        label === idea ? 'border-violet-400 bg-violet-50 text-violet-700' : 'border-slate-200 bg-white text-slate-600 hover:border-violet-200'
                      }`}
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  value={label}
                  maxLength={30}
                  onChange={(e) => setLabel(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && create()}
                  placeholder="พิมพ์ฉายาเอง (ไม่เกิน 30 ตัว)"
                  className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-violet-300 focus:outline-none focus:ring-2 focus:ring-violet-100"
                />
                <button
                  onClick={rollIdea}
                  disabled={rolling}
                  title="สุ่มไอเดียฉายา"
                  aria-label="สุ่มไอเดียฉายา"
                  className={`${GAME_BTN} ${BTN.white} shrink-0 px-3 py-2 text-base`}
                >
                  <Dices className={`h-4 w-4 ${rolling ? 'animate-spin' : ''}`} aria-hidden />
                </button>
              </div>
              <button
                onClick={create}
                disabled={!label.trim() || busy !== null || wallet.balance < prices.titleCreate}
                className={`${GAME_BTN} ${BTN.violet} w-full py-2.5 text-sm`}
              >
                {busy === 'create-title' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Stamp className="h-4 w-4" aria-hidden /> ปั๊ม! · <Coins className="h-4 w-4 text-amber-500" aria-hidden />
                    {prices.titleCreate}
                  </>
                )}
              </button>
              {wallet.balance < prices.titleCreate && <NotEnough need={prices.titleCreate} have={wallet.balance} />}
            </div>
          </div>
        ) : (
          <p className="flex items-center justify-center gap-1 rounded-2xl border border-dashed border-violet-200 bg-white/70 py-4 text-center text-xs text-slate-500">
            <ArrowUp className="h-3.5 w-3.5" aria-hidden /> เลือกเพื่อนด้านบนก่อน แล้วค่อยปั๊มฉายา
          </p>
        )}
      </section>

      {/* ───── ปัดการ์ดโหวตฉายา ───── */}
      <section className={`${MODE.titles.card} min-w-0 p-4 lg:p-5 ${view === 'stamp' ? 'max-lg:hidden' : ''}`}>
        <TitleSwipeDeck
          view={view}
          heading={
            <>
              <h2 className={`${cuteFont.className} flex items-center gap-1.5 text-lg font-bold text-slate-900`}>
                <Layers className="h-5 w-5 text-violet-500" aria-hidden /> ปัดการ์ดโหวตฉายา
              </h2>
              <p className="text-xs text-slate-500">
                ปัดขวา = เห็นด้วย ({prices.titleAgree} แต้ม) · ปัดซ้าย = ข้าม · เสียงที่ {needed} ทำให้ฉายาติดตัว
              </p>
            </>
          }
          items={waiting}
          helped={helped}
          mine={mine}
          myGeneration={data.quotes.find((q) => q.isMine)?.generation ?? null}
          needed={needed}
          price={prices.titleAgree}
          canAfford={wallet.balance >= prices.titleAgree}
          busy={busy !== null}
          onAgree={agree}
          onGoStamp={() => {
            // มือถือ: สลับไปแท็บย่อย "ปั๊มฉายา" ก่อน (เครื่องปั๊มซ่อนอยู่) แล้วค่อยเลื่อนไปหา
            setView('stamp');
            requestAnimationFrame(() => document.getElementById('title-stamp-machine')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
          }}
        />
      </section>
    </div>
  );
}

/** การ์ดตัวอย่างของเพื่อน: เห็นฉายาที่กำลังพิมพ์บนการ์ดสดๆ · ปั๊มสำเร็จมีตราปั๊มกระแทกลง */
function StampPreview({ friend, label, stamp }: { friend: ShopQuote; label: string; stamp: { key: number; label: string } | null }) {
  const active = friend.titles.filter((t) => t.status === 'active').sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
  return (
    <div className="relative overflow-hidden rounded-[24px] border border-violet-100 bg-gradient-to-b lg:border-2 from-violet-50 via-white to-pink-50/60 p-4 text-center">
      <p className="text-xs font-bold text-violet-400">ตัวอย่างบนการ์ด</p>
      <div className="mt-2 flex justify-center">
        <Avatar src={friend.avatarUrl} name={friend.name} size={72} />
      </div>
      <p className={`${cuteFont.className} mt-2 text-lg font-bold text-slate-900`}>{friend.name}</p>
      {friend.generation && <p className="text-xs text-slate-400">{friend.generation}</p>}

      <div className="mt-2 flex min-h-[28px] flex-wrap justify-center gap-1.5">
        {active.slice(0, 2).map((t) => (
          <TitleTag key={t.id} label={t.label} featured={t.isFeatured} />
        ))}
        {label ? (
          <TitleTag key={label} label={label} size="md" className="animate-shop-pop" />
        ) : (
          <TitleTag label="ฉายาใหม่…" size="md" placeholder />
        )}
      </div>
      <p className="mt-2 line-clamp-2 text-xs italic text-slate-400">&ldquo;{friend.quote}&rdquo;</p>

      {/* ตราปั๊ม: เล่นครั้งเดียวหลังปั๊มสำเร็จ */}
      {stamp && (
        <span
          key={stamp.key}
          className="pointer-events-none absolute inset-0 flex items-center justify-center animate-title-stamp"
          aria-hidden
        >
          <span className="-rotate-12 rounded-2xl border-4 border-rose-500/80 bg-white/70 px-4 py-2 text-center text-rose-600">
            <span className={`${cuteFont.className} block text-2xl font-bold`}>ปั๊มแล้ว!</span>
            <span className="block max-w-[200px] truncate text-xs font-bold">{stamp.label}</span>
          </span>
        </span>
      )}
    </div>
  );
}

/**
 * โหวตฉายาแบบปัดการ์ด — ซ้าย: กองการ์ด (ลากได้ / ปุ่ม / ปุ่มลูกศรคีย์บอร์ด) · ขวา: แผงสถิติ + ใกล้ติดตัว + ที่เคยช่วยให้ติดตัว
 * ข้ามเก็บไว้ในเครื่อง (รีเฟรชแล้วกลับมา) · เห็นด้วยแล้วข้อมูลโหลดใหม่ การ์ดใบนั้นหายไปเอง
 */
function TitleSwipeDeck({
  view,
  heading,
  items,
  helped,
  mine,
  myGeneration,
  needed,
  price,
  canAfford,
  busy,
  onAgree,
  onGoStamp,
}: {
  /** แท็บย่อยบนมือถือ: vote = กองการ์ด + อีกเสียงเดียว · mine = ฉายาที่ปั๊ม + ที่ช่วยให้ติดตัว (จอใหญ่ไม่สนค่านี้) */
  view: TitleView;
  heading: React.ReactNode;
  items: { q: ShopQuote; t: ShopTitle }[];
  /** ฉายาที่เราเห็นด้วยแล้วและติดตัวแล้ว (ผลงานของเรา) */
  helped: { q: ShopQuote; t: ShopTitle }[];
  /** ฉายาที่เราปั๊มเองและยังรอเสียง — คนตั้งกดเห็นด้วยเองไม่ได้ จึงไม่อยู่ในกองการ์ด แต่ติดตามได้ในแผงข้าง */
  mine: { q: ShopQuote; t: ShopTitle }[];
  myGeneration: string | null;
  needed: number;
  price: number;
  canAfford: boolean;
  busy: boolean;
  onAgree: (t: ShopTitle) => Promise<{ activated: boolean } | null>;
  onGoStamp: () => void;
}) {
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [priorityId, setPriorityId] = useState<number | null>(null);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [leaving, setLeaving] = useState<'left' | 'right' | null>(null);
  const [session, setSession] = useState({ agreed: 0, skipped: 0, activated: 0 });
  const startX = useRef<number | null>(null);

  // ตัวกรองรุ่น ('' = ทุกรุ่น) · ใช้กับกองการ์ดและแผง "อีกเสียงเดียว"
  const [gen, setGen] = useState('');
  const [genOpen, setGenOpen] = useState(false);
  const genCounts = new Map<string, number>();
  for (const { q } of items) if (q.generation) genCounts.set(q.generation, (genCounts.get(q.generation) ?? 0) + 1);
  const genOptions: { id: string; label: string; n: number; mine?: boolean }[] = [
    { id: '', label: 'ทุกรุ่น', n: items.length },
    ...(myGeneration ? [{ id: myGeneration, label: `รุ่นของฉัน · ${myGeneration}`, n: genCounts.get(myGeneration) ?? 0, mine: true }] : []),
    ...[...genCounts.entries()]
      .filter(([g]) => g !== myGeneration)
      .sort(([a], [b]) => a.localeCompare(b, 'th', { numeric: true }))
      .map(([g, n]) => ({ id: g, label: g, n })),
  ];
  const inGen = ({ q }: { q: ShopQuote }) => !gen || q.generation === gen;
  const filtered = items.filter(inGen);

  // ใบที่เลือกจาก "อีกเสียงเดียว" ขึ้นก่อน
  const queue = filtered
    .filter(({ t }) => !skipped.has(t.id))
    .sort((a, b) => Number(b.t.id === priorityId) - Number(a.t.id === priorityId));
  const top = queue[0];
  const almost = filtered.filter(({ t }) => needed - t.voteCount === 1 && !skipped.has(t.id));
  const SWIPE = 90; // ลากเกินกี่ px ถึงนับเป็นการปัด

  async function agreeTop() {
    if (!top || busy || !canAfford || leaving) return;
    setLeaving('right');
    await wait(220);
    const res = await onAgree(top.t);
    setLeaving(null);
    setDx(0);
    if (!res) return; // ไม่สำเร็จ → การ์ดกลับที่เดิม (ข้อความแจ้งผลขึ้นจาก run แล้ว)
    setSession((s) => ({ ...s, agreed: s.agreed + 1, activated: s.activated + Number(res.activated) }));
  }

  async function skipTop() {
    if (!top || leaving) return;
    setLeaving('left');
    await wait(220);
    setSkipped((prev) => new Set(prev).add(top.t.id));
    setSession((s) => ({ ...s, skipped: s.skipped + 1 }));
    setLeaving(null);
    setDx(0);
  }

  // ปุ่มลูกศร ← ข้าม / → เห็นด้วย (ไม่ทำงานตอนพิมพ์ในช่องกรอก) — ผูกใหม่ทุกครั้งที่ render ให้ใช้การ์ดใบปัจจุบัน
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        skipTop();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        agreeTop();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function onPointerDown(e: React.PointerEvent) {
    if (leaving || busy) return;
    startX.current = e.clientX;
    setDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (startX.current === null) return;
    setDx(e.clientX - startX.current);
  }
  function onPointerUp() {
    if (startX.current === null) return;
    startX.current = null;
    setDragging(false);
    if (dx > SWIPE && canAfford) agreeTop();
    else if (dx < -SWIPE) skipTop();
    else setDx(0);
  }

  const offset = leaving === 'right' ? 520 : leaving === 'left' ? -520 : dx;
  const likeOpacity = Math.min(Math.max(offset / SWIPE, 0), 1);
  const skipOpacity = Math.min(Math.max(-offset / SWIPE, 0), 1);

  return (
    <>
    <div className={`flex flex-wrap items-start justify-between gap-3 ${view === 'mine' ? 'max-lg:hidden' : ''}`}>
      <div className="min-w-0">{heading}</div>
      {items.length > 0 && (
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setGenOpen((o) => !o)}
            aria-haspopup="listbox"
            aria-expanded={genOpen}
            className={`flex min-w-[150px] items-center justify-between gap-2 rounded-2xl border-2 px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
              gen ? 'border-violet-300 bg-violet-50 text-violet-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <GraduationCap className="h-3.5 w-3.5" />
              {gen || 'ทุกรุ่น'}
            </span>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${genOpen ? 'rotate-180' : ''}`} />
          </button>
          {genOpen && (
            <>
              {/* คลิกที่อื่นเพื่อปิด */}
              <button type="button" aria-label="ปิดตัวเลือกรุ่น" className="fixed inset-0 z-20 cursor-default" onClick={() => setGenOpen(false)} />
              <ul
                role="listbox"
                className="absolute right-0 top-full z-30 mt-1.5 max-h-64 w-56 overflow-y-auto rounded-2xl border-2 border-slate-100 bg-white p-1.5 animate-fade-in"
              >
                {genOptions.map((o) => (
                  <li key={o.id || 'all'} role="option" aria-selected={gen === o.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setGen(o.id);
                        setPriorityId(null);
                        setGenOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold transition-colors cursor-pointer ${
                        gen === o.id ? 'bg-violet-500 text-white' : 'text-slate-600 hover:bg-violet-50'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1">
                        {o.mine && <Star className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden />}
                        <span className="truncate">{o.label}</span>
                      </span>
                      <span className={gen === o.id ? 'text-violet-100' : 'text-slate-400'}>{o.n} ใบ</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
    <div className={`mt-4 grid grid-cols-1 gap-3 lg:mt-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-4 ${view === 'mine' ? 'max-lg:mt-0' : ''}`}>
      {/* ───── กองการ์ด (พื้นลายจุด ให้พื้นที่ไม่โล่ง) ───── */}
      <div
        className={`relative flex min-h-[400px] flex-col items-center justify-center gap-4 overflow-hidden rounded-[24px] border border-violet-100 px-3 py-4 lg:border-2 lg:px-4 lg:py-5 ${
          view === 'mine' ? 'max-lg:hidden' : ''
        }`}
        style={{
          background:
            'radial-gradient(circle, rgba(167,139,250,0.22) 1.5px, transparent 1.6px) 0 0 / 20px 20px, linear-gradient(160deg, #F5F3FF, #FDF2F8)',
        }}
      >
        {top ? (
          <>
            {/* จำนวนที่เหลือ: จอใหญ่ป้ายเล็กมุมขวาบน · มือถือวางเหนือกองการ์ด (มุมขวาบนชนการ์ดใบบน) · z-20 กันโดนการ์ดบัง */}
            <span className="relative z-20 -mb-1 self-end rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-bold text-violet-600 ring-1 ring-violet-100 lg:absolute lg:right-3 lg:top-3 lg:mb-0">
              เหลือ {queue.length} ใบ
            </span>
            <div className="relative h-[292px] w-full max-w-[260px]">
              {/* ใบที่ซ้อนอยู่ด้านหลัง เอียงคนละทางให้เห็นเป็นกอง */}
              {queue.slice(1, 3).map(({ t }, i) => (
                <div
                  key={t.id}
                  className="absolute inset-0 rounded-[24px] border-2 border-violet-100 bg-white"
                  style={{ transform: i === 0 ? 'rotate(-5deg) translateY(6px)' : 'rotate(6deg) translateY(10px)', zIndex: 2 - i }}
                  aria-hidden
                />
              ))}

              {/* ใบบนสุด (ลากได้) */}
              <div
                key={top.t.id}
                role="group"
                aria-label={`ฉายา ${top.t.label} ของ ${top.q.name}`}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                className={`absolute inset-0 z-10 flex cursor-grab touch-pan-y select-none flex-col items-center rounded-[24px] border-2 border-violet-200 bg-gradient-to-b from-white via-white to-violet-50 p-4 text-center active:cursor-grabbing ${
                  dragging ? '' : 'transition-transform duration-200'
                } ${leaving ? 'opacity-0 transition-[transform,opacity] duration-200' : ''}`}
                style={{ transform: `translateX(${offset}px) rotate(${offset / 18}deg)` }}
              >
                <span
                  className="absolute left-4 top-4 flex -rotate-12 items-center gap-1.5 rounded-xl border-4 border-emerald-500 bg-white/80 px-2 py-0.5 text-sm font-extrabold text-emerald-600"
                  style={{ opacity: likeOpacity }}
                  aria-hidden
                >
                  <ThumbsUp className="h-4 w-4" /> เห็นด้วย
                </span>
                <span
                  className="absolute right-4 top-4 flex rotate-12 items-center gap-1.5 rounded-xl border-4 border-slate-400 bg-white/80 px-2 py-0.5 text-sm font-extrabold text-slate-500"
                  style={{ opacity: skipOpacity }}
                  aria-hidden
                >
                  ข้าม <X className="h-4 w-4" strokeWidth={3} />
                </span>
                {needed - top.t.voteCount === 1 && (
                  <span className="absolute -top-3 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-orange-500 px-3 py-0.5 text-xs font-extrabold text-white animate-shop-bob">
                    <Flame className="h-3.5 w-3.5" aria-hidden /> อีกเสียงเดียวติดตัว!
                  </span>
                )}

                <div className="mt-3">
                  <Avatar src={top.q.avatarUrl} name={top.q.name} size={60} />
                </div>
                <p className={`${cuteFont.className} mt-1.5 text-base font-bold text-slate-900`}>{top.q.name}</p>
                {top.q.generation && <p className="text-xs text-slate-400">{top.q.generation}</p>}
                <TitleTag label={top.t.label} size="md" className="mt-2.5" />
                <div className="mt-2.5 flex items-center gap-2 text-xs font-semibold text-slate-500">
                  <VoterSlots voters={top.t.voters} needed={needed} />
                  ขาดอีก {Math.max(0, needed - top.t.voteCount)}
                </div>
                <p className="mt-2 line-clamp-1 max-w-full px-1 text-xs leading-5 italic text-slate-400">&ldquo;{top.q.quote}&rdquo;</p>
                <p className="mt-auto pt-2 text-xs text-slate-400">ตั้งโดย {top.t.createdByName ?? 'ผู้ใช้ที่ลบบัญชีแล้ว'}</p>
              </div>
            </div>

            <div className="relative z-20 mt-2 grid w-full max-w-[260px] grid-cols-2 gap-2.5">
              <button
                onClick={skipTop}
                disabled={leaving !== null}
                aria-label="ข้ามใบนี้"
                className="group/skip inline-flex h-12 flex-col items-center justify-center rounded-2xl border-2 border-slate-200 bg-white text-sm font-bold leading-tight text-slate-600 transition-all hover:-translate-y-0.5 hover:border-rose-300 hover:text-rose-500 active:translate-y-0 active:scale-95 disabled:opacity-45 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <X className="h-4 w-4" strokeWidth={3} /> ข้าม
                </span>
                <span className="text-[11px] font-semibold text-slate-400 group-hover/skip:text-rose-400">ไม่เสียแต้ม</span>
              </button>
              <button
                onClick={agreeTop}
                disabled={!canAfford || busy || leaving !== null}
                aria-label={`เห็นด้วย ใช้ ${price} แต้ม`}
                className="inline-flex h-12 flex-col items-center justify-center rounded-2xl border-2 border-violet-500 bg-violet-500 text-sm font-bold leading-tight text-white transition-all hover:-translate-y-0.5 hover:border-violet-400 hover:bg-violet-400 active:translate-y-0 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ThumbsUp className="h-4 w-4" strokeWidth={2.5} />}
                  เห็นด้วย
                </span>
                <span className="text-[11px] font-semibold text-violet-100">ใช้ {price} แต้ม</span>
              </button>
            </div>
            {!canAfford && <p className="text-xs font-semibold text-rose-500">แต้มไม่พอ ต้องใช้ {price} แต้มต่อเสียง</p>}
          </>
        ) : (
          /* ───── โหวตครบแล้ว: ชวนทำอย่างอื่นต่อ ───── */
          <div className="flex max-w-sm flex-col items-center text-center">
            <div className="relative h-24 w-32" aria-hidden>
              <span className="absolute left-2 top-3 h-20 w-14 -rotate-12 rounded-2xl border-2 border-violet-200 bg-white" />
              <span className="absolute right-2 top-3 h-20 w-14 rotate-12 rounded-2xl border-2 border-pink-200 bg-white" />
              <span className="absolute left-1/2 top-0 flex h-20 w-14 -translate-x-1/2 items-center justify-center rounded-2xl border-2 border-violet-300 bg-white animate-shop-bob">
                <CircleCheck className="h-6 w-6 text-violet-500" />
              </span>
            </div>
            <p className={`${cuteFont.className} mt-3 text-xl font-bold text-slate-800`}>
              {gen && filtered.length === 0 ? `${gen} ไม่มีฉายารอเสียงจากคุณ` : gen ? `${gen} ปัดครบแล้ว!` : 'โหวตครบทุกใบแล้ว!'}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {session.agreed > 0 ? `รอบนี้คุณเห็นด้วย ${session.agreed} ฉายา` : 'ตอนนี้ไม่มีฉายาที่รอเสียงจากคุณ'} · มีฉายาใหม่เมื่อไหร่จะขึ้นมาให้ปัดอีก
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button onClick={onGoStamp} className={`${GAME_BTN} ${BTN.violet} px-4 py-2 text-sm`}>
                <Stamp className="h-4 w-4" aria-hidden /> ไปปั๊มฉายาให้เพื่อน
              </button>
              {gen && (
                <button onClick={() => setGen('')} className={`${GAME_BTN} ${BTN.white} px-4 py-2 text-sm`}>
                  <GraduationCap className="h-4 w-4" aria-hidden /> ดูทุกรุ่น
                </button>
              )}
              {skipped.size > 0 && (
                <button onClick={() => setSkipped(new Set())} className={`${GAME_BTN} ${BTN.white} px-4 py-2 text-sm`}>
                  <Undo2 className="h-4 w-4" aria-hidden /> ดูใบที่ข้าม ({skipped.size})
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ───── แผงข้าง ───── */}
      <aside className="space-y-3">
        <div className={`rounded-2xl border border-orange-100 bg-orange-50/60 p-3 lg:border-2 ${view === 'mine' ? 'max-lg:hidden' : ''}`}>
          <p className="flex items-center gap-1.5 text-sm font-extrabold text-orange-700">
            <Flame className="h-4 w-4 shrink-0" aria-hidden /> อีกเสียงเดียวติดตัว
          </p>
          {almost.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">ยังไม่มีฉายาที่ขาดอีกเสียงเดียว</p>
          ) : (
            <ul className="mt-2 max-h-[150px] space-y-1.5 overflow-y-auto overscroll-contain pr-1">
              {almost.map(({ q, t }) => (
                <li key={t.id}>
                  <button
                    onClick={() => setPriorityId(t.id)}
                    className="flex w-full items-center gap-2 rounded-xl bg-white px-2 py-1.5 text-left hover:ring-2 hover:ring-orange-200 cursor-pointer"
                    title="ดึงการ์ดใบนี้ขึ้นมาโหวตก่อน"
                  >
                    <Avatar src={q.avatarUrl} name={q.name} size={26} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-slate-700">{t.label}</span>
                      <span className="block truncate text-xs text-slate-400">{q.name}</span>
                    </span>
                    <span className="shrink-0 text-xs font-bold text-orange-600">โหวต →</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={`rounded-2xl border border-violet-100 bg-white p-3 lg:border-2 ${view === 'vote' ? 'max-lg:hidden' : ''}`}>
          <p className="flex items-center gap-1.5 text-sm font-extrabold text-violet-700">
            <Mailbox className="h-4 w-4 shrink-0" aria-hidden /> ฉายาที่คุณปั๊ม · รอเพื่อนเห็นด้วย ({mine.length})
          </p>
          <p className="text-xs text-slate-400">คนตั้งกดเห็นด้วยเองไม่ได้ จึงไม่อยู่ในกองการ์ด</p>
          {mine.length === 0 ? (
            <p className="mt-1.5 text-xs text-slate-500">ยังไม่มี · ลองปั๊มฉายาให้เพื่อนดูสิ</p>
          ) : (
            <ul className="mt-2 max-h-[150px] space-y-1.5 overflow-y-auto overscroll-contain pr-1">
              {mine.map(({ q, t }) => (
                <li key={t.id} className="flex items-center gap-2 rounded-xl bg-violet-50/60 px-2 py-1.5">
                  <Avatar src={q.avatarUrl} name={q.name} size={26} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-slate-700">{t.label}</span>
                    <span className="block truncate text-xs text-slate-400">{q.name}</span>
                  </span>
                  {/* มือถือ: รูปใหญ่ขึ้น (24px) + บอกจำนวนเป็นตัวเลข · จอใหญ่คงเดิม */}
                  <span className="flex shrink-0 items-center gap-1 lg:hidden">
                    <VoterSlots voters={t.voters} needed={needed} size={24} />
                    <span className="text-xs font-bold tabular-nums text-violet-600">
                      {t.voteCount}/{needed}
                    </span>
                  </span>
                  <span className="hidden lg:inline-flex">
                    <VoterSlots voters={t.voters} needed={needed} size={16} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={`rounded-2xl border border-emerald-100 bg-emerald-50/50 p-3 lg:border-2 ${view === 'vote' ? 'max-lg:hidden' : ''}`}>
          <p className="flex items-center gap-1.5 text-sm font-extrabold text-emerald-700">
            <Medal className="h-4 w-4 shrink-0" aria-hidden /> ฉายาที่คุณช่วยให้ติดตัว ({helped.length})
          </p>
          {helped.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">ยังไม่มี · เห็นด้วยกับฉายาเพื่อนให้ครบ {needed} เสียงดูสิ</p>
          ) : (
            <div className="mt-2 flex max-h-[92px] flex-wrap gap-1.5 overflow-y-auto overscroll-contain pr-1">
              {helped.map(({ q, t }) => (
                <span key={t.id} title={`ฉายาของ ${q.name}`} className="inline-flex max-w-full">
                  <TitleTag label={t.label} featured={t.isFeatured} />
                </span>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
    </>
  );
}

/**
 * ฉายาที่มีอยู่ของเพื่อน: กลุ่มป้ายแขวน (ไม่ทำให้การ์ดยาวขึ้นเรื่อยๆ)
 * โชว์ 6 ป้ายแรก ที่เหลือกด "+N ดูทั้งหมด" · กดป้าย → กล่องรายละเอียดใต้กลุ่มป้าย (คนเห็นด้วย / คนตั้ง / ปุ่มเห็นด้วย)
 */
const CLOUD_LIMIT = 6;
function FriendTitleCloud({
  friendName,
  titles,
  needed,
  action,
}: {
  friendName: string;
  titles: ShopTitle[];
  needed: number;
  action: (t: ShopTitle) => React.ReactNode;
}) {
  const [openId, setOpenId] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  // ติดตัวแล้วขึ้นก่อน แล้วตามด้วยเสียงมาก
  const sorted = [...titles].sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || b.voteCount - a.voteCount);
  const shown = showAll ? sorted : sorted.slice(0, CLOUD_LIMIT);
  const hidden = sorted.length - shown.length;
  const open = titles.find((t) => t.id === openId) ?? null;

  return (
    <div>
      <p className="mb-1.5 text-xs font-bold text-slate-500">
        ฉายาที่มีอยู่ของ {friendName} ({titles.length}) · กดที่ป้ายเพื่อดู/เห็นด้วย
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        {shown.map((t) => {
          const selected = openId === t.id;
          return (
            <button
              key={t.id}
              type="button"
              aria-expanded={selected}
              onClick={() => setOpenId(selected ? null : t.id)}
              className={`max-w-full rounded-lg transition-transform cursor-pointer hover:-translate-y-0.5 focus:outline-none ${selected ? '-translate-y-0.5' : ''}`}
            >
              <TitleTag
                label={t.label}
                featured={t.isFeatured}
                selected={selected}
                suffix={t.status === 'active' ? '✓' : `${t.voteCount}/${needed}`}
              />
            </button>
          );
        })}
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-bold text-violet-600 hover:bg-violet-100 cursor-pointer"
          >
            +{hidden} ดูทั้งหมด
          </button>
        )}
        {showAll && sorted.length > CLOUD_LIMIT && (
          <button
            type="button"
            onClick={() => setShowAll(false)}
            className="rounded-full px-2 py-1 text-xs font-semibold text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            ย่อ
          </button>
        )}
      </div>

      {open && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-violet-50/70 px-3 py-2.5 ring-2 ring-violet-100 animate-fade-in">
          <div className="min-w-0">
            <TitleTag label={open.label} featured={open.isFeatured} size="md" wrap />
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-500">
              <VoterSlots voters={open.voters} needed={needed} size={22} />
              {open.status === 'active' ? `ติดตัวแล้ว · ${open.voteCount} เสียง` : `ขาดอีก ${Math.max(0, needed - open.voteCount)} เสียง`}
              <span className="text-slate-400">· ตั้งโดย {open.createdByName ?? 'ผู้ใช้ที่ลบบัญชีแล้ว'}</span>
            </p>
          </div>
          <div className="shrink-0">{action(open)}</div>
        </div>
      )}
    </div>
  );
}


/* ───────────────────────── ส่วนที่ 3 · ตู้สุ่มสติกเกอร์ ───────────────────────── */

/** รอแบบ promise (ใช้จัดจังหวะแอนิเมชันตู้กาชา) */
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function StickersSection({ data, busy, run }: SectionProps) {
  const { prices, wallet, odds } = data;
  const [result, setResult] = useState<{ sticker: ShopSticker; isDuplicate: boolean; quantity: number } | null>(null);
  const [phase, setPhase] = useState<GachaPhase>('idle');
  const [dropRarity, setDropRarity] = useState<ShopSticker['rarity'] | null>(null);
  // เปลี่ยนทุกครั้งที่เผยผล → การ์ดผลเล่นแอนิเมชันใหม่แม้ได้สติกเกอร์เดิม
  const [revealKey, setRevealKey] = useState(0);
  const [showReveal, setShowReveal] = useState(false);
  const closeReveal = useCallback(() => setShowReveal(false), []);
  const [freshIds, setFreshIds] = useState<Set<number>>(new Set());
  // ได้สติกเกอร์ตำนาน → ยิงพลุ (key เปลี่ยน = ยิงชุดใหม่ แม้ได้ตำนานติดกัน)
  const [confettiKey, setConfettiKey] = useState<number | null>(null);
  const endConfetti = useCallback(() => setConfettiKey(null), []);
  const [stickerId, setStickerId] = useState<number | null>(null);
  const [friendId, setFriendId] = useState<number | null>(null);
  // อัลบั้มอยู่ในป๊อปอัป — null = ปิด, ค่าอื่น = แท็บที่เปิดก่อน
  const [albumTab, setAlbumTab] = useState<StickerAlbumTab | null>(null);
  const closeAlbum = useCallback(() => {
    setAlbumTab(null);
    // เปิดดูแล้ว = เห็นแบบใหม่แล้ว ป้าย "ใหม่" บนปุ่มหายไป
    setFreshIds(new Set());
  }, []);
  const owned = data.album.filter((s) => s.owned);
  const progress = albumProgress(data.album);
  // ใช้แล้วหมดไป (migration 053) — แปะได้เฉพาะแบบที่ยังเหลือชิ้น
  const stickable = owned.filter((s) => s.quantity > 0);
  // กล่องเลือก: กรองตามระดับ · ที่ยังเหลือชิ้นขึ้นก่อน ที่ใช้หมดแล้วไปท้ายแถว (ยังโชว์ให้รู้ว่าเคยมี)
  const [rarity, setRarity] = useState<RarityFilterValue>('all');
  const pickable = filterByRarity(
    [...owned].sort((a, b) => Number(a.quantity === 0) - Number(b.quantity === 0)),
    rarity
  );
  const activeCount = data.album.filter((s) => s.active).length;
  const friend = data.quotes.find((q) => q.userId === friendId) ?? null;
  const chosen = stickable.find((s) => s.id === stickerId) ?? null;
  const animating = phase === 'spinning' || phase === 'dropping' || phase === 'shaking' || phase === 'opening';
  const canDraw = busy === null && !animating && wallet.balance >= prices.stickerDraw && activeCount > 0;

  // ข้ามแอนิเมชัน: ทุกช่วงที่รออยู่จบทันที แล้วไปเผยผลเลย (ยังต้องรอ API ตอบก่อนเสมอ)
  const skipper = useRef<{ on: boolean; wake: (() => void)[]; startedAt: number }>({ on: false, wake: [], startedAt: 0 });
  function pause(ms: number) {
    const s = skipper.current;
    if (s.on) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        s.wake = s.wake.filter((f) => f !== done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      s.wake.push(done);
    });
  }
  function skip() {
    const s = skipper.current;
    // กันดับเบิลคลิกปุ่มหมุนแล้วกลายเป็นข้ามทันที
    if (Date.now() - s.startedAt < 400) return;
    s.on = true;
    s.wake.splice(0).forEach((f) => f());
  }

  /**
   * หมุนตู้: คันโยกเร่ง+แคปซูลวน (อย่างน้อย 1.5 วิ ระหว่างรอ API) → แคปซูลหล่น (โดมเรืองใบ้ระดับ)
   * → สั่นลุ้น (ของหายากนานกว่า) → แตก → เผยผล · ไม่บอกผลในข้อความแจ้งก่อน ให้ลุ้นที่ตู้
   */
  async function draw() {
    if (!canDraw) return;
    skipper.current = { on: false, wake: [], startedAt: Date.now() };
    setShowReveal(false);
    setResult(null);
    setDropRarity(null);
    setPhase('spinning');
    const started = Date.now();
    // โหลดข้อมูลใหม่ (อัลบั้ม/แต้ม) หลังเผยผลแล้วเท่านั้น — ไม่ให้อัลบั้มเฉลยก่อนแคปซูลเปิด
    let revealed: () => void = () => {};
    const afterReveal = new Promise<void>((resolve) => (revealed = resolve));
    const res = await run('draw', '/api/shop/sticker', { action: 'draw' }, () => '', { refreshAfter: afterReveal });
    if (!res) {
      setPhase('idle');
      return;
    }
    const rarity: ShopSticker['rarity'] = res.sticker.rarity;
    await pause(Math.max(0, GACHA_TIMING.minSpinMs - (Date.now() - started)));
    setDropRarity(rarity);
    setPhase('dropping');
    await pause(GACHA_TIMING.dropMs);
    setPhase('shaking');
    await pause(GACHA_TIMING.shakeMs[rarity]);
    setPhase('opening');
    await pause(GACHA_TIMING.openMs[rarity]);
    revealed();
    setResult({ sticker: res.sticker, isDuplicate: res.isDuplicate, quantity: res.quantity });
    setRevealKey((k) => k + 1);
    setPhase('reveal');
    setShowReveal(true);
    if (!res.isDuplicate) setFreshIds((prev) => new Set(prev).add(res.sticker.id));
    if (res.sticker.rarity === 'legendary') {
      setConfettiKey(Date.now());
      // มือถือที่รองรับ: สั่นตามจังหวะกระแทก (iPhone ไม่รองรับ — ข้ามไปเฉยๆ)
      navigator.vibrate?.([80, 50, 160]);
    }
  }

  async function stick() {
    if (!chosen || !friend) return;
    await run('stick', '/api/shop/sticker', { action: 'stick', stickerId: chosen.id, toUserId: friend.userId }, (d) => ({
      message:
        d.remaining > 0
          ? `แปะ ${chosen.name} ในหนังสือรุ่นของ ${friend.name} แล้ว (เหลือ ${d.remaining} ชิ้น) เขาจะได้รับแจ้งเตือน`
          : `แปะ ${chosen.name} ในหนังสือรุ่นของ ${friend.name} แล้ว (ชิ้นสุดท้าย) เขาจะได้รับแจ้งเตือน`,
      link: { href: `/search?user=${friend.userId}`, label: `ดูหนังสือรุ่นของ ${friend.name}` },
    }));
    // ไม่ล้างที่เลือกไว้ — ยังเหลือชิ้นก็แปะซ้ำ/แปะให้คนอื่นต่อได้เลย · ใช้หมดแล้ว chosen กลายเป็น null เอง (stickable กรองออก)
  }

  return (
    // จอใหญ่: ตู้กาชาสูง 2 แถวทางซ้าย · ขวาบน = แปะสติกเกอร์ · ขวาล่าง = อัลบั้ม (ยืดให้ขอบล่างตรงกับตู้ — 2 ฝั่งสมมาตร)
    // จอเล็ก: เรียงตามลำดับใน DOM คือ ตู้ → อัลบั้ม → แปะสติกเกอร์ (หมุนเสร็จเปิดดูอัลบั้มได้เลย)
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:gap-5 xl:grid-cols-[380px_minmax(0,1fr)] xl:grid-rows-[auto_1fr]">
      {/* ยิงเฉพาะตอนได้ SSR — แบบระเบิดออกรอบทิศ */}
      {confettiKey !== null && <Confetti key={confettiKey} burst onDone={endConfetti} />}
      {/* ตู้กาชา */}
      <section className="space-y-3 rounded-3xl border border-pink-200 bg-gradient-to-b from-pink-50 via-white to-sky-50/60 p-3 text-center lg:space-y-4 lg:rounded-[28px] lg:border-2 lg:p-5 xl:row-span-2 xl:flex xl:flex-col xl:justify-center">
        <div className="relative">
          <h2 className={`${cuteFont.className} flex items-center justify-center gap-1.5 text-xl font-bold text-pink-600`}>
            <Dices className="h-5 w-5" aria-hidden /> ตู้กาชาสติกเกอร์
          </h2>
          <p className="text-xs text-slate-500" aria-live="polite">
            {phase === 'spinning'
              ? 'กำลังหมุน… ลุ้นๆ!'
              : phase === 'dropping' || phase === 'shaking'
                ? dropRarity === 'legendary'
                  ? 'แคปซูลสีทอง!? ✦ ✦ ✦'
                  : dropRarity === 'rare'
                    ? 'แคปซูลสีม่วง! ลุ้นๆ…'
                    : 'แคปซูลหล่นออกมาแล้ว!'
                : phase === 'opening'
                  ? 'เปิดแคปซูล…'
                  : (
                    // มือถือซ่อนคำอธิบายตอนรอหมุน — ประหยัดที่ให้ปุ่ม "หมุนตู้เลย" อยู่ในจอแรกพร้อมตัวตู้
                    // (ข้อความสถานะระหว่างหมุน/เปิดแคปซูลด้านบนยังแสดงทุกขนาดจอ)
                    <span className="max-lg:hidden">หมุนคันโยกหรือกดปุ่มด้านล่างเพื่อลุ้น</span>
                  )}
          </p>
          <GachaSoundToggle className="absolute -right-1 -top-1" />
        </div>

        {/* มือถือ: ย่อตู้เหลือ 70% (464→325px) ให้ตู้กับปุ่มหมุนอยู่ในจอเดียว — ตู้ใช้พิกัดตายตัวและคันโยกเป็นปุ่มกด (ไม่มีการลาก/วัดพิกัดเมาส์) จึงย่อด้วย scale ได้ปลอดภัย
            กรอบนอกจองที่เท่าขนาดหลังย่อ (scale ไม่เปลี่ยนพื้นที่ในเลย์เอาต์) · จอใหญ่ scale-100 ขนาดเดิม */}
        <div className="mx-auto h-[325px] w-[168px] lg:h-auto lg:w-auto">
          <div className="w-[240px] origin-top-left scale-[0.7] lg:w-auto lg:scale-none">
            <GachaMachine phase={phase} dropRarity={dropRarity} canDraw={canDraw} price={prices.stickerDraw} onDraw={draw} onSkip={skip} />
          </div>
        </div>

        {/* ผลสุ่ม: ป๊อปอัปกลางจอ (พลุตำนานอยู่ชั้นบนกว่า) */}
        {showReveal && result && (
          <GachaRevealDialog
            key={revealKey}
            sticker={result.sticker}
            isDuplicate={result.isDuplicate}
            quantity={result.quantity}
            refund={prices.stickerDuplicateRefund}
            price={prices.stickerDraw}
            canDrawAgain={canDraw}
            titleClassName={cuteFont.className}
            onClose={closeReveal}
            onDrawAgain={() => {
              closeReveal();
              draw();
            }}
          />
        )}

        <div className="flex justify-center gap-1.5 text-xs font-bold">
          {(Object.keys(odds) as (keyof typeof odds)[]).map((r) => (
            <span key={r} className={`rounded-full px-2.5 py-0.5 lg:py-1 ${RARITY_STYLE[r].badge}`}>
              {RARITY_STYLE[r].label} {odds[r]}%
            </span>
          ))}
        </div>
        {/* ระหว่างแอนิเมชัน ปุ่มนี้กลายเป็นปุ่มข้าม (สำหรับคนหมุนรัวๆ) */}
        <button
          onClick={animating ? skip : draw}
          disabled={animating ? false : !canDraw}
          className={`${GAME_BTN} ${BTN.pink} ${DISABLED_BTN} w-full py-3 text-base`}
        >
          {animating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> กำลังลุ้น… แตะเพื่อข้าม
              <FastForward className="h-4 w-4" aria-hidden />
            </>
          ) : (
            <>
              <Dices className="h-4 w-4" aria-hidden /> {result ? 'หมุนอีกรอบ!' : 'หมุนตู้เลย!'} ·{' '}
              <Coins className="h-4 w-4 text-amber-500" aria-hidden />
              {prices.stickerDraw}
            </>
          )}
        </button>
        {activeCount === 0 ? (
          <p className="text-xs text-slate-400">ตู้ยังไม่มีสติกเกอร์ รอแอดมินเติม</p>
        ) : wallet.balance < prices.stickerDraw ? (
          <NotEnough need={prices.stickerDraw} have={wallet.balance} />
        ) : (
          <p className="text-xs text-slate-400">ได้ซ้ำคืน {prices.stickerDuplicateRefund} แต้ม ไม่เสียเปล่า</p>
        )}
      </section>

      {/* อัลบั้ม: ตัวเต็มอยู่ในป๊อปอัป เปิดได้ 2 ทาง (ของที่มี / ทุกแบบในตู้) — การ์ดนี้บอกแค่ความคืบหน้า */}
      <section className={`${MODE.stickers.card} flex min-w-0 flex-col justify-center p-4 lg:p-5 xl:col-start-2 xl:row-start-2`}>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="min-w-[200px] flex-1">
            <h2 className={`${cuteFont.className} flex items-center gap-1.5 text-lg font-bold text-slate-900`}>
              <Album className="h-5 w-5 text-pink-500" aria-hidden /> อัลบั้มสติกเกอร์
            </h2>
            <div className="mt-1.5 flex items-center gap-2.5">
              <div className="h-3 w-full max-w-[240px] overflow-hidden rounded-full border-2 border-pink-100 bg-pink-50">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-pink-400 to-amber-300 transition-all"
                  style={{ width: `${progress.total ? (progress.owned / progress.total) * 100 : 0}%` }}
                />
              </div>
              <span className="shrink-0 text-xs font-bold text-slate-500">
                สะสมแล้ว {progress.owned}/{progress.total} แบบ
              </span>
            </div>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto">
            <button type="button" onClick={() => setAlbumTab('mine')} className={`${GAME_BTN} ${BTN.white} relative px-3.5 py-2.5 text-xs`}>
              <Album className="h-4 w-4 shrink-0 text-pink-500" aria-hidden /> อัลบั้มของฉัน
              {freshIds.size > 0 && (
                <span className="absolute -right-1.5 -top-2 rounded-full bg-rose-500 px-1.5 text-xs font-extrabold text-white">ใหม่ {freshIds.size}</span>
              )}
            </button>
            <button type="button" onClick={() => setAlbumTab('machine')} className={`${GAME_BTN} ${BTN.white} px-3.5 py-2.5 text-xs`}>
              <LayoutGrid className="h-4 w-4 shrink-0 text-pink-500" aria-hidden /> ดูสติกเกอร์ในตู้
            </button>
          </div>
        </div>
      </section>

      {albumTab && <StickerAlbumDialog album={data.album} freshIds={freshIds} initialTab={albumTab} onClose={closeAlbum} />}

      <div className="min-w-0 xl:col-start-2 xl:row-start-1">
        {/* แปะบนคำคม: ซ้าย = 2 ขั้นตอน · ขวา = ตัวอย่างบนการ์ดเพื่อน (ถ่วงน้ำหนักกับตู้กาชาฝั่งซ้ายของหน้า) */}
        <section className={`${MODE.stickers.card} min-w-0 space-y-4 p-4 lg:space-y-5 lg:p-6`}>
          <div>
            <h2 className={`${cuteFont.className} flex items-center gap-1.5 text-lg font-bold text-slate-900`}>
              <Sparkles className="h-5 w-5 shrink-0 text-pink-500" aria-hidden />
              {/* มือถือ: หัวข้อสั้นให้อยู่บรรทัดเดียว (เดิม "เพื่อน" ตกบรรทัดเดี่ยวๆ ที่ 390px) */}
              <span className="lg:hidden">แปะสติกเกอร์ให้เพื่อน</span>
              <span className="hidden lg:inline">แปะสติกเกอร์ในหนังสือรุ่นเพื่อน</span>
            </h2>
            <p className="text-xs text-slate-500">แปะ 1 ครั้งใช้ 1 ชิ้น · มีกี่ชิ้นแปะได้เท่านั้น แปะให้เพื่อนคนเดิมซ้ำได้</p>
          </div>
          {owned.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 py-6 text-center">
              <Gift className="mx-auto mb-1 h-6 w-6 text-slate-300" strokeWidth={1.5} aria-hidden />
              <p className="text-xs text-slate-400">ยังไม่มีสติกเกอร์ ลองหมุนตู้ก่อน</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_200px] 2xl:grid-cols-[minmax(0,1fr)_240px]">
                <div className="min-w-0 space-y-5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                      <StepHeading n={1} label="เลือกสติกเกอร์" done={Boolean(chosen)} />
                      <RarityFilter items={owned} value={rarity} onChange={setRarity} />
                    </div>
                    {pickable.length === 0 ? (
                      <p className="mt-2.5 rounded-2xl bg-slate-50 py-6 text-center text-xs text-slate-400">
                        ไม่มีสติกเกอร์ระดับ {rarity === 'all' ? '' : RARITY_STYLE[rarity].label}
                      </p>
                    ) : (
                      // แถวเดียวเลื่อนแนวนอน: มีสติกเกอร์มากแค่ไหนกล่องก็สูงเท่าเดิม (ไม่ดันหน้าจนเสียสมดุลกับตู้กาชา)
                      <ScrollTray label="สติกเกอร์ของฉัน">
                        {pickable.map((s) => {
                          const selected = stickerId === s.id;
                          const usedUp = s.quantity === 0;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => setStickerId(s.id)}
                              disabled={usedUp}
                              aria-pressed={selected}
                              aria-label={`${s.name} เหลือ ${s.quantity} ชิ้น`}
                              title={usedUp ? `${s.name} ใช้หมดแล้ว สุ่มเพิ่มได้ที่ตู้` : `เลือก ${s.name} (เหลือ ${s.quantity} ชิ้น)`}
                              className={`relative flex w-[84px] shrink-0 flex-col items-center gap-1 rounded-2xl border-2 px-2 py-2.5 text-center transition-all cursor-pointer disabled:cursor-not-allowed ${
                                usedUp
                                  ? 'border-slate-100 bg-slate-50'
                                  : selected
                                    ? 'border-pink-400 bg-pink-50 ring-4 ring-pink-100'
                                    : 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-pink-200'
                              }`}
                            >
                              <span className={usedUp ? 'opacity-40 grayscale' : ''}>
                                <StickerFace sticker={s} size={40} />
                              </span>
                              {/* มือถือ: ชื่อได้ 2 บรรทัดให้อ่านออก · จอใหญ่บรรทัดเดียวตัดท้ายเหมือนเดิม */}
                              <span className={`line-clamp-2 w-full break-words text-xs font-bold leading-tight lg:hidden ${usedUp ? 'text-slate-400' : 'text-slate-700'}`}>{s.name}</span>
                              <span className={`hidden w-full truncate text-xs font-bold lg:block ${usedUp ? 'text-slate-400' : 'text-slate-700'}`}>{s.name}</span>
                              {usedUp ? (
                                <span className="text-xs font-semibold text-slate-400">หมดแล้ว</span>
                              ) : (
                                <span className="flex items-center gap-1">
                                  <span className={`rounded-full px-1.5 text-xs font-bold ${RARITY_STYLE[s.rarity].badge}`}>{RARITY_STYLE[s.rarity].label}</span>
                                  {/* มือถือ: จำนวนชิ้นอยู่ในการ์ดข้างป้ายระดับ (เดิมยื่นออกนอกมุมการ์ด) */}
                                  <span className="rounded-full bg-slate-800 px-1.5 text-xs font-extrabold text-white lg:hidden">×{s.quantity}</span>
                                </span>
                              )}
                              {/* จำนวนชิ้นที่เหลือ (จอใหญ่) */}
                              {!usedUp && (
                                <span className="absolute -left-1.5 -top-1.5 hidden min-w-6 rounded-full bg-slate-800 px-1.5 text-center text-xs font-extrabold leading-5 text-white lg:block">
                                  ×{s.quantity}
                                </span>
                              )}
                              {selected && (
                                <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-pink-500 text-white lg:-right-1.5 lg:-top-1.5">
                                  <Check className="h-3 w-3" aria-hidden />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </ScrollTray>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    <StepHeading n={2} label="เลือกเพื่อน" done={Boolean(friend)} />
                    <FriendPicker quotes={data.quotes} selectedId={friendId} onSelect={setFriendId} accent="pink" />
                  </div>
                </div>
                <StickerPreview friend={friend} sticker={chosen} />
              </div>
              <button
                onClick={stick}
                disabled={!chosen || !friend || busy !== null}
                title={stickable.length === 0 ? 'สติกเกอร์ใช้หมดทุกแบบแล้ว สุ่มเพิ่มที่ตู้เพื่อแปะต่อ' : undefined}
                className={`${GAME_BTN} ${BTN.pink} ${DISABLED_BTN} w-full py-3 text-sm`}
              >
                {chosen && <StickerFace sticker={chosen} size={22} />}
                {chosen && friend
                  ? `แปะในหนังสือรุ่นของ ${friend.name} · ใช้ 1 ชิ้น`
                  : stickable.length === 0
                    ? 'สติกเกอร์ใช้หมดแล้ว สุ่มเพิ่มที่ตู้'
                    : 'เลือกสติกเกอร์และเพื่อนก่อน'}
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/** หัวข้อขั้นตอนในกล่องแปะสติกเกอร์ — ทำขั้นนั้นแล้วเลขกลายเป็นเครื่องหมายถูก */
function StepHeading({ n, label, done }: { n: number; label: string; done: boolean }) {
  return (
    <p className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
      <span
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
          done ? 'bg-emerald-500 text-white' : 'bg-pink-100 text-pink-600'
        }`}
      >
        {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : n}
      </span>
      {label}
    </p>
  );
}

/** ตัวอย่างบนการ์ดเพื่อน: เห็นสติกเกอร์ที่เลือกแปะมุมคำคมของเพื่อนที่เลือก (ยังไม่เลือกเป็นกรอบว่าง) */
function StickerPreview({ friend, sticker }: { friend: ShopQuote | null; sticker: ShopSticker | null }) {
  return (
    <div className="flex flex-col rounded-[24px] border border-pink-100 bg-gradient-to-b from-pink-50 via-white to-sky-50/60 p-4 text-center lg:border-2">
      <p className="text-xs font-bold text-pink-400">ตัวอย่างในหนังสือรุ่นเพื่อน</p>
      <div className="flex flex-1 flex-col items-center justify-center">
        {friend ? (
          <>
            <div className="mt-2">
              <Avatar src={friend.avatarUrl} name={friend.name} size={64} />
            </div>
            <p className={`${cuteFont.className} mt-1.5 max-w-full truncate text-base font-bold text-slate-900`}>{friend.name}</p>
            {friend.generation && <p className="text-xs text-slate-400">{friend.generation}</p>}
          </>
        ) : (
          <>
            <div className="mt-2 flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-pink-200 bg-white text-pink-300">
              <UserRound className="h-7 w-7" aria-hidden />
            </div>
            <p className="mt-1.5 text-sm font-bold text-slate-400">ยังไม่ได้เลือกเพื่อน</p>
          </>
        )}
        {/* pr-10: เว้นที่มุมขวาให้สติกเกอร์ ไม่ทับท้ายคำคม */}
        <div className="relative mt-4 w-full rounded-2xl border border-amber-200/60 bg-amber-50/80 py-3 pl-3.5 pr-10">
          <p className={`line-clamp-3 text-xs italic ${friend ? 'text-amber-950' : 'text-amber-900/40'}`}>
            &ldquo;{friend ? friend.quote : 'ข้อความของเพื่อนจะขึ้นตรงนี้'}&rdquo;
          </p>
          {sticker ? (
            <span key={`${sticker.id}-${friend?.userId ?? 0}`} className="absolute -right-3 -top-5 rotate-12 animate-shop-pop drop-shadow-md">
              <StickerFace sticker={sticker} size={52} />
            </span>
          ) : (
            <span
              // มือถือ: วงกลม "?" อยู่ในช่องว่างขวาของกล่องคำคม (เดิมทับขอบกล่อง) · จอใหญ่ยื่นมุมเหมือนเดิม
              className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 rotate-12 items-center justify-center rounded-full border-2 border-dashed border-pink-300 bg-white text-sm font-extrabold text-pink-300 lg:-right-2 lg:-top-4 lg:h-10 lg:w-10 lg:translate-y-0"
              aria-hidden
            >
              ?
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

