'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sizedSrc } from '@/lib/image-src';
import Link from 'next/link';
import {
  Album,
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
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { ContentWarningModal, toContentWarning, type ContentWarning } from '@/components/ui/content-warning-modal';
import {
  Badge,
  IconTile,
  PageHeader,
  RANK_MEDAL_TEXT,
  SectionHeader,
  buttonClass,
  cardClass,
  cardInteractiveClass,
  cx,
  inputClass,
  type TileTone,
} from '@/components/ui/primitives';
import { GachaIcon, MyCardIcon, TitleTagIcon } from './mode-icons';
import { RARITY_STYLE, type ShopOverview, type ShopQuote, type ShopSticker, type ShopTitle } from '../types';
import {
  GACHA_TIMING,
  GachaMachine,
  GachaMultiRevealDialog,
  GachaRevealDialog,
  GachaSoundToggle,
  bestRarity,
  type GachaDrawResult,
  type GachaPhase,
} from './gacha-machine';
import {
  Avatar,
  Confetti,
  RARITY_UI,
  SHOP_BADGE,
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

/** การ์ดชั้นเดียวของหน้านี้ (ตาม design system v2: พื้น surface ขอบ line มุม 16px เงานุ่ม) */
const CARD = cardClass;

/** ปุ่มรอง (secondary) แบบช่องในแคบลง px-3 — ปุ่มเปิดอัลบั้ม 2 ปุ่มวางคู่กันบนจอ 360px ได้ไม่ล้น */
const ALBUM_BTN = buttonClass('secondary', 'sm', 'h-10 px-3! cursor-pointer');

/** ป้ายราคาเหรียญทอง (พื้นทอง ตัวเข้ม on-warning 8.3:1 ทั้งสองโหมด) */
const COIN_CHIP = 'inline-flex items-center gap-1 rounded-full bg-warning px-2 py-0.5 text-xs font-semibold tabular-nums text-on-warning';

/**
 * ปุ่มบนการ์ดกระเป๋าแต้ม (พื้นไล่สีแบรนด์): ปุ่มรอง = พื้นขาวโปร่ง ไม่มีขอบ · ปุ่มหลัก = พื้นขาว ตัวม่วง (#7C3AED บนขาว 5.7:1 ทั้งสองโหมด)
 * มุมมน 12px เท่ากล่องไอคอนแต้มข้างๆ — เจ้าของเว็บไม่ชอบแคปซูลขอบขาวซ้อนวงกลมตกแต่ง ("กลมๆ มันดูออก" 28 ธ.ค. 2569)
 */
// จอ 320px: ไอคอนซ่อน + px-2 ให้ 3 ปุ่มอยู่บรรทัดเดียวโดยไม่ตัดคำ "วิธี/เล่น" (WALLET_ICON)
const WALLET_BTN =
  'inline-flex min-h-10 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 text-sm font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40 min-[360px]:px-3.5 sm:flex-none';
const WALLET_ICON = 'hidden h-4 w-4 shrink-0 min-[360px]:block';
const WALLET_GHOST = cx(WALLET_BTN, 'bg-white/15 text-on-primary hover:bg-white/25');
const WALLET_SOLID = cx(WALLET_BTN, 'bg-white text-primary shadow-sm hover:bg-white/90');

/**
 * ปุ่มหลักที่กดไม่ได้ต้องดูออกทันที: พื้นเทา ตัวจาง ไม่มีเงา (เดิมไล่สีจาง + ตัวขาว ดูเหมือนยังกดได้)
 * ใช้ ! ให้ชนะ bg-brand (background-image) และ opacity ของ buttonClass — ใช้กับปุ่มหมุนตู้/แปะสติกเกอร์
 */
const DISABLED_BTN = 'disabled:bg-none! disabled:bg-surface-2! disabled:text-fg-muted! disabled:opacity-100! disabled:shadow-none!';

/** ไอเดียฉายาให้กดใช้ (ไม่มีอีโมจินำหน้า — เจ้าของเว็บขอเอาอีโมจิตกแต่งออกทั้งหมด) */
const TITLE_IDEAS = [
  'สายฮาประจำรุ่น',
  'นกฮูกคืนส่งงาน',
  'สายโค้ดเทพ',
  'เจ้าแม่สไลด์',
  'นักชิมประจำคณะ',
  'สายเที่ยวไม่หยุด',
  'มนุษย์กาแฟ',
  'นักร้องประจำคณะ',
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
      <div className={`${CARD} mx-auto max-w-lg p-6 text-center`}>
        <p className="text-sm font-medium text-danger-fg">{loadError}</p>
        <button onClick={load} className={buttonClass('secondary', 'md', 'mt-4 cursor-pointer')}>
          <RefreshCw className="h-4 w-4" aria-hidden /> ลองใหม่
        </button>
      </div>
    );
  }
  if (!data) {
    return (
      // โครงรอโหลด: การ์ดกระเป๋าแต้ม → การ์ดเลือกโหมด 3 ใบ → การ์ดเนื้อหา (ตรงกับหน้าตาจริง · ไม่มีแถวหัวหน้าที่มองเห็นแล้ว)
      <div className="space-y-4 animate-pulse lg:space-y-6" aria-hidden>
        <div className="h-[184px] rounded-card bg-line sm:h-[124px]" />
        {/* จอเล็กกว่า lg: แถบเลือกโหมดแถวเดียว · จอใหญ่: การ์ดโหมด 3 ใบ */}
        <div className="h-[52px] rounded-full bg-line lg:hidden" />
        <div className="hidden grid-cols-3 gap-3 lg:grid">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-[92px] rounded-card bg-line" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 rounded-card bg-line" />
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

  // ไอคอนโหมด = ภาพวาดน่ารักชุดเดิม (mode-icons.tsx) — เจ้าของเว็บขอใช้ไอคอนเก่าแทนไอคอนสำเร็จรูป (28 ธ.ค. 2569)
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
      `สุ่ม 1 ครั้ง = ${prices.stickerDraw} แต้ม · สุ่ม 10 ครั้งรวด = ${prices.stickerDraw * 10} แต้ม (โอกาสเท่ากันทุกครั้ง)`,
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
    // fade-in (opacity อย่างเดียว) — ไม่ใช้ transform ที่ราก ไม่งั้น toast/dialog แบบ fixed จะยึดกล่องนี้แทนจอ
    // มือถือช่องไฟแคบลง ให้เห็นเนื้อหาโหมดในจอแรกมากขึ้น
    <div className="animate-fade-in space-y-4 lg:space-y-6">
      {/* h1 สำหรับโปรแกรมอ่านหน้าจอ (ไม่มีแถวหัวหน้าที่มองเห็น) */}
      <PageHeader title="ละลายแต้ม" />

      {/* ───── กระเป๋าแต้ม: การ์ดฮีโร่พื้นไล่สีแบรนด์ ตัวหนังสือขาว (จอใหญ่ติดด้านบนตอนเลื่อน · จอเล็กกว่า lg แถบเลือกโหมดด้านล่างเป็นตัวที่ติดแทน) ───── */}
      <section className="relative z-20 lg:sticky lg:top-3" aria-label="กระเป๋าแต้ม">
        <div className="relative overflow-hidden rounded-card bg-brand px-4 py-4 text-on-primary shadow-glow-sm sm:px-6 sm:py-5">
          <div className="relative flex flex-wrap items-center gap-x-8 gap-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/20" aria-hidden>
                <Coins className="h-6 w-6" />
              </span>
              <div className="relative">
                <p className="text-sm font-medium">แต้มของฉัน</p>
                <p key={wallet.balance} className="mt-1 text-4xl font-bold leading-none tabular-nums animate-shop-pop">
                  {wallet.balance}
                </p>
                {delta && (
                  <span
                    key={delta.key}
                    className="absolute left-full top-6 ml-2 whitespace-nowrap rounded-full bg-white/20 px-2 py-0.5 text-xs font-semibold tabular-nums animate-shop-float"
                  >
                    {delta.value > 0 ? `+${delta.value}` : delta.value}
                  </span>
                )}
              </div>
            </div>

            <div className="min-w-[190px] flex-1 sm:max-w-sm">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 font-semibold">
                  <Star className="h-3.5 w-3.5 fill-current" aria-hidden /> LV {level}
                </span>
                <span>อีก {POINTS_PER_LEVEL - (wallet.lifetime % POINTS_PER_LEVEL)} แต้ม เลเวลอัป</span>
              </div>
              {/* แถบเลเวล: เนื้อขาวบนรางขาวโปร่ง */}
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/25">
                <div className="h-full rounded-full bg-white transition-all" style={{ width: `${Math.max(levelPct, 4)}%` }} />
              </div>
              {lastTx && lastMeta && (
                <p className="mt-1.5 truncate text-xs">
                  ล่าสุด: {lastMeta.icon} {lastMeta.label}{' '}
                  <span className="font-semibold tabular-nums">{lastTx.points > 0 ? `+${lastTx.points}` : lastTx.points}</span>
                </p>
              )}
            </div>

            {/* จอ 360px: gap-1.5 ให้ 3 ปุ่มอยู่บรรทัดเดียว ไม่ตัดคำ */}
            <div className="flex w-full gap-1.5 sm:ml-auto sm:w-auto sm:gap-2">
              <button onClick={() => setShowHistory(true)} className={WALLET_GHOST}>
                <History className={WALLET_ICON} aria-hidden /> ประวัติ
              </button>
              <button onClick={() => setShowRules(true)} className={WALLET_GHOST}>
                <CircleHelp className={WALLET_ICON} aria-hidden /> วิธีเล่น
              </button>
              {/* ปุ่มหลักของแถบนี้ = ไปเก็บแต้ม (ประวัติ/วิธีเล่น เป็นปุ่มรอง) */}
              <Link href="/feed" className={WALLET_SOLID}>
                <Target className={WALLET_ICON} aria-hidden /> เก็บแต้ม
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ───── มือถือ/แท็บเล็ต: แถบเลือกโหมดแถวเดียว ติดใต้แถบเมนูตอนเลื่อน (จอใหญ่ใช้การ์ดโหมด 3 ใบด้านล่าง) ───── */}
      <nav className="glass sticky top-14 z-[25] -mx-3.5 border-b border-line px-3.5 py-2 sm:-mx-6 sm:px-6 lg:hidden" aria-label="เลือกโหมด">
        <div role="tablist" aria-label="เลือกโหมด" className="grid grid-cols-3 gap-1 rounded-full bg-surface-2 p-1">
          {tabs.map((t) => {
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(t.id)}
                className={cx(
                  'flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full px-1 text-xs font-semibold transition-[background-color,box-shadow,color]',
                  on ? 'bg-brand text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface hover:text-fg',
                )}
              >
                {/* จอแคบกว่า 380px ซ่อนไอคอน ให้ชื่อโหมดไม่ถูกตัด ("การ์ดของฉั…") */}
                <t.Art className="h-6 w-6 shrink-0 max-[379px]:hidden" />
                <span>{t.label}</span>
                {t.price > 0 && (
                  <span
                    className={cx(
                      'rounded-full px-1.5 text-[11px] font-semibold leading-4 tabular-nums',
                      on ? 'bg-white/20' : 'bg-warning text-on-warning',
                    )}
                  >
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

      {/* ───── เลือกโหมด (จอใหญ่): การ์ดกดได้ 3 ใบ — โหมดที่เล่นอยู่ = วงขอบสีแบรนด์ ───── */}
      <nav className="hidden grid-cols-3 gap-2 sm:gap-3 lg:grid" aria-label="เลือกโหมด">
        {tabs.map((t) => {
          const on = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-current={on ? 'page' : undefined}
              className={cx(
                cardClass,
                cardInteractiveClass,
                'flex min-w-0 cursor-pointer flex-col items-center gap-2 p-3 text-center sm:flex-row sm:gap-3 sm:p-4 sm:text-left',
                on && 'border-transparent ring-2 ring-primary'
              )}
            >
              <span
                aria-hidden
                className={cx(
                  'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-transform duration-200 sm:h-14 sm:w-14',
                  on ? 'bg-primary-soft' : 'bg-surface-2',
                )}
              >
                <t.Art className="h-10 w-10 sm:h-12 sm:w-12" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cx('block text-sm font-semibold leading-tight sm:text-base', on ? 'text-primary-soft-fg' : 'text-fg')}>
                  {t.label}
                </span>
                <span className="mt-0.5 hidden text-xs text-fg-muted sm:line-clamp-1">{t.desc}</span>
                {t.price > 0 && (
                  <span className={cx(COIN_CHIP, 'mt-1.5')}>
                    <Coins className="h-3.5 w-3.5" aria-hidden /> {t.price}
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
          className="fixed inset-x-3 bottom-24 z-[70] mx-auto flex max-w-sm items-center gap-2.5 rounded-card border border-line bg-surface px-4 py-3 text-sm font-medium text-fg shadow-pop animate-shop-pop lg:bottom-6"
        >
          {toast.tone === 'success' ? (
            <CircleCheck className="h-5 w-5 shrink-0 text-success-fg" aria-hidden />
          ) : (
            <CircleAlert className="h-5 w-5 shrink-0 text-danger-fg" aria-hidden />
          )}
          <span className="min-w-0 flex-1 break-words">
            {toast.message}
            {toast.link && (
              <Link href={toast.link.href} className="mt-1 block text-sm font-medium text-link underline underline-offset-2">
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
    <p className="text-xs text-danger-fg">
      แต้มไม่พอ ขาดอีก {need - have} แต้ม ·{' '}
      <Link href="/feed" className="-my-2 inline-flex min-h-9 items-center px-1 font-medium underline underline-offset-2">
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
      <div className={cx(CARD, 'p-8 text-center sm:p-10')}>
        <IconTile icon={IdCard} tone="brand" size="lg" />
        <p className="mt-3 text-lg font-bold text-fg">ยังไม่มีการ์ดในหนังสือรุ่น</p>
        <p className="mt-1 text-sm text-fg-muted">เขียนคำคมและเผยแพร่หนังสือรุ่นก่อน เพื่อนถึงจะส่งดาว ตั้งฉายา และแปะสติกเกอร์ให้คุณได้</p>
        <Link href="/search" className={buttonClass('primary', 'md', 'mt-5')}>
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
          {/* การ์ดเด่นของหน้า (มีได้ 1 ใบ): ขอบไล่สี · มือถือ padding แคบลง (สติกเกอร์อยู่ในกรอบการ์ด) */}
          <div className="relative space-y-4 rounded-card border-brand p-4 text-center shadow-card lg:p-7">
            <QuoteCardBody quote={me} rank={rank} />
            <p className="flex items-center justify-center gap-1 text-sm font-semibold text-fg">
              <Star className={`h-5 w-5 ${me.totalStars > 0 ? 'fill-warning text-warning' : 'text-fg-muted'}`} aria-hidden />
              {me.totalStars} <span className="font-normal text-fg-muted">ดาว</span>
            </p>
          </div>
          <StickerScatter key={me.userId} pieces={me.placements} removal={removal} closeCorner={false} contained moreHref="#friend-stickers" />
        </div>
        {/* จอสัมผัสไม่มีการชี้ (hover) — มือถือบอกให้ "แตะ" แทน */}
        <p className="mt-3 text-center text-xs text-fg-muted lg:mt-6">
          <span className="lg:hidden">แตะที่สติกเกอร์รอบการ์ดเพื่อดูว่าใครแปะ</span>
          <span className="hidden lg:inline">ชี้ที่สติกเกอร์รอบการ์ดเพื่อดูว่าใครแปะ</span> · ลบได้ {prices.stickerRemove} แต้ม
        </p>
      </div>

      <div className="space-y-4 lg:space-y-5">
        {/* มือถือ: สรุปเป็นป้ายเล็กแถวเดียว (ดาวโชว์บนการ์ดแล้ว ไม่ซ้ำ) */}
        <div className="flex flex-wrap justify-center gap-2 lg:hidden">
          <Badge tone="primary">
            <Tag className="h-3.5 w-3.5" aria-hidden /> ฉายาติดตัว <span className="tabular-nums">{activeTitles}</span>
          </Badge>
          <Badge tone="primary">
            <Sparkles className="h-3.5 w-3.5" aria-hidden /> สติกเกอร์ <span className="tabular-nums">{me.placements.length}</span>
          </Badge>
        </div>
        {/* สรุปของที่ได้รับ (จอใหญ่) */}
        <section className={cx(CARD, 'hidden grid-cols-3 divide-x divide-line py-4 text-center lg:grid')}>
          {(
            [
              { Icon: Star, tone: 'amber', n: me.totalStars, label: 'ดาวที่ได้รับ' },
              { Icon: Tag, tone: 'brand', n: activeTitles, label: 'ฉายาติดตัว' },
              { Icon: Sparkles, tone: 'pink', n: me.placements.length, label: 'สติกเกอร์' },
            ] satisfies { Icon: typeof Star; tone: TileTone; n: number; label: string }[]
          ).map((s) => (
            <div key={s.label} className="flex flex-col items-center gap-1.5 px-2">
              <IconTile icon={s.Icon} tone={s.tone} size="sm" />
              <p className="text-2xl font-bold leading-none tabular-nums">
                <span className="text-gradient">{s.n}</span>
              </p>
              <p className="text-xs font-medium text-fg-muted">{s.label}</p>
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
  // เหรียญอันดับ 1–3 = ไอคอนเหรียญสีทอง/เงิน/ทองแดง (แบบเดิม)
  const medal = rank !== undefined && rank >= 1 && rank <= 3 ? { color: RANK_MEDAL_TEXT[rank - 1] } : null;
  return (
    <>
      <div className="relative mx-auto w-fit">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={sizedSrc(quote.avatarUrl, 128) || DEFAULT_AVATAR} width={128} height={128} alt={quote.name} className="mx-auto h-24 w-24 rounded-card bg-surface-2 object-cover lg:h-32 lg:w-32" />
        {medal && (
          <span
            className={`absolute -right-3 -top-3 flex h-11 w-11 items-center justify-center rounded-full bg-surface shadow-card ${medal.color}`}
            title={`ดาวเด่นอันดับ ${rank}`}
            aria-hidden
          >
            <Medal className="h-6 w-6" aria-hidden />
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {quote.generation && <Badge tone="primary">{quote.generation}</Badge>}
          {medal && (
            <span className={`${SHOP_BADGE} bg-surface-2 text-fg`}>
              <Medal className={`h-3.5 w-3.5 ${medal.color}`} aria-hidden /> อันดับ {rank}
            </span>
          )}
        </div>
        <h2 className="break-words text-xl font-bold text-fg">{quote.name}</h2>
        {titles.length > 0 && (
          <div className="flex flex-wrap justify-center gap-1.5">
            {titles.map((t) => (
              <TitleTag key={t.id} label={t.label} featured={t.isFeatured} size={t.isFeatured ? 'md' : 'sm'} />
            ))}
          </div>
        )}
      </div>

      <div className="rounded-control bg-surface-2 p-4">
        <p className="text-4xl font-bold leading-none" aria-hidden>
          <span className="text-gradient">“</span>
        </p>
        <p className="break-words text-base font-medium italic leading-relaxed text-fg">{quote.quote}</p>
      </div>
    </>
  );
}

/** ฉายาของฉัน — ตั้งเป็นฉายาหลัก / ลบ (จ่ายเท่ามูลค่าฉายา) · ย้ายมาจากโหมดตั้งฉายา */
function MyTitles({ me, data, busy, run }: SectionProps & { me: ShopQuote }) {
  const { prices, wallet } = data;
  const needed = prices.titleVotesToActivate;
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);

  // ปุ่มตั้งเป็นฉายาหลัก — จอใหญ่อยู่มุมขวาบนของรายการ · มือถืออยู่แถวปุ่มด้านล่างคู่กับ "ลบออก" (ผู้เรียกห่อด้วยกล่องซ่อน/แสดงตามจอ)
  const featureButton = (t: ShopTitle) => (
    <button
      disabled={busy !== null}
      onClick={() =>
        run(`feature-${t.id}`, '/api/shop/title', { action: 'feature', titleId: t.isFeatured ? null : t.id }, () =>
          t.isFeatured ? 'เลิกโชว์ฉายาแล้ว' : `โชว์ "${t.label}" เป็นฉายาหลักแล้ว`
        )
      }
      className={
        t.isFeatured
          ? 'inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary-soft px-3.5 text-sm font-semibold text-primary-soft-fg transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 max-lg:min-h-9'
          : buttonClass('secondary', 'sm', 'shrink-0 whitespace-nowrap cursor-pointer max-lg:min-h-9')
      }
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
    <section className={`${CARD} p-4 sm:p-5`}>
      <SectionHeader title="ฉายาของฉัน" icon={Tag} tone="brand" />
      {me.titles.length === 0 ? (
        <p className="mt-3 rounded-control bg-surface-2 py-5 text-center text-sm text-fg-muted">ยังไม่มีใครตั้งฉายาให้คุณ</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {me.titles.map((t) => (
            <li key={t.id} className="py-3 last:pb-0">
              {/* แถวบนตัดบรรทัดได้: ช่องแคบ ปุ่มฉายาหลักลงบรรทัดใหม่ แทนการบีบข้อความจนเหลือตัวอักษรเดียวต่อบรรทัด */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 basis-40">
                  <TitleTag label={t.label} featured={t.isFeatured} />
                  {/* รูปคนเห็นด้วยไม่หด (shrink-0 ใน VoterSlots) — ข้อความที่ไม่พอที่ขึ้นบรรทัดใหม่ใต้รูป ไม่ทับและไม่ถูกบีบ */}
                  <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-fg-muted">
                    <VoterSlots voters={t.voters} needed={needed} size={20} />
                    <span>
                      {t.status === 'active' ? 'ติดตัวแล้ว' : 'รอเสียง'} · ตั้งโดย {t.createdByName ?? 'ผู้ใช้ที่ลบบัญชีแล้ว'}
                    </span>
                  </p>
                </div>
                {t.status === 'active' && <span className="ml-auto hidden lg:block">{featureButton(t)}</span>}
              </div>
              {confirmRemoveId === t.id ? (
                <div className="mt-2 flex flex-wrap items-center gap-2 rounded-control bg-danger-soft px-3 py-2 text-sm">
                  <span className="font-medium text-danger-fg">ลบออกใช้ {t.value} แต้ม?</span>
                  <button onClick={() => setConfirmRemoveId(null)} className={buttonClass('secondary', 'sm', 'cursor-pointer')}>
                    ยกเลิก
                  </button>
                  <button
                    disabled={busy !== null || wallet.balance < t.value}
                    onClick={async () => {
                      await run(`remove-${t.id}`, '/api/shop/title', { action: 'remove', titleId: t.id }, (r) => `ลบฉายา "${t.label}" แล้ว (ใช้ ${r.cost} แต้ม)`);
                      setConfirmRemoveId(null);
                    }}
                    className={buttonClass('danger', 'sm', 'cursor-pointer')}
                  >
                    ลบ
                  </button>
                  {wallet.balance < t.value && <span className="w-full text-xs text-danger-fg">แต้มไม่พอ (มี {wallet.balance})</span>}
                </div>
              ) : (
                <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <button
                    onClick={() => setConfirmRemoveId(t.id)}
                    className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-fg-muted transition-colors hover:text-danger-fg cursor-pointer max-lg:min-h-9"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden /> ไม่ชอบ? ลบออก ({t.value} แต้ม)
                  </button>
                  {t.status === 'active' && <span className="lg:hidden">{featureButton(t)}</span>}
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
    // id: ปลายทางของป้าย "+N" บนการ์ด (มือถือ) · scroll-mt เผื่อแถบเมนู + แถบเลือกโหมดที่ติดด้านบน
    <section id="friend-stickers" className={`${CARD} scroll-mt-36 p-4 sm:p-5`}>
      <SectionHeader title="สติกเกอร์จากเพื่อน" icon={Sparkles} tone="pink" />
      <p className="mt-1.5 text-xs text-fg-muted">
        ลบได้ชิ้นละ {removal.cost} แต้ม (คืนให้คนแปะ {removal.refund} แต้ม)
      </p>
      {me.placements.length === 0 ? (
        <p className="mt-3 rounded-control bg-surface-2 py-5 text-center text-sm text-fg-muted">ยังไม่มีใครแปะสติกเกอร์ให้คุณ</p>
      ) : (
        // โชว์ราว 3 แถว ที่เหลือเลื่อนดูในกล่อง · grid-cols-1 (= minmax(0,1fr)) ไม่ให้ชื่อยาวดันคอลัมน์จนล้นจอมือถือ
        <ul className="mt-3 grid max-h-[268px] grid-cols-1 gap-2 overflow-y-auto overscroll-contain pr-1 sm:grid-cols-2">
          {me.placements.map((p) => (
            <li key={p.placementId} className="flex items-center gap-3 rounded-control bg-surface-2 p-2.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-control bg-surface">
                <StickerFace sticker={p} size={36} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="break-words text-sm font-medium text-fg">{p.name}</span>
                  <span className={RARITY_UI[p.rarity].badge}>{RARITY_STYLE[p.rarity].label}</span>
                </p>
                <p className="break-words text-xs text-fg-muted">แปะโดย {p.fromName ?? 'ผู้ใช้ที่ลบบัญชีแล้ว'}</p>
                {confirmId === p.placementId ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-medium text-danger-fg">ลบใช้ {removal.cost} แต้ม?</span>
                    <button onClick={() => setConfirmId(null)} className={buttonClass('secondary', 'sm', 'cursor-pointer')}>
                      ยกเลิก
                    </button>
                    <button
                      disabled={!removal.canAfford || removingId !== null}
                      onClick={() => remove(p.placementId)}
                      className={buttonClass('danger', 'sm', 'cursor-pointer')}
                    >
                      {removingId === p.placementId ? 'กำลังลบ…' : 'ลบ'}
                    </button>
                    {!removal.canAfford && <span className="w-full text-danger-fg">แต้มไม่พอ</span>}
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmId(p.placementId)}
                    className="mt-0.5 inline-flex min-h-8 items-center gap-1 text-xs font-medium text-fg-muted transition-colors hover:text-danger-fg cursor-pointer max-lg:min-h-9"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden /> ลบออก · <Coins className="h-3.5 w-3.5" aria-hidden />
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
            className={`max-w-none shrink-0 rounded-full border-2 border-surface bg-surface-2 object-cover ${i > 0 ? '-ml-1.5' : ''}`}
            style={{ width: size, height: size }}
          />
        ) : (
          <span
            key={`empty-${i}`}
            className={`flex shrink-0 items-center justify-center rounded-full border-2 border-dashed border-control bg-surface-2 text-xs font-medium text-fg-muted ${i > 0 ? '-ml-1.5' : ''}`}
            style={{ width: size, height: size }}
          >
            ?
          </span>
        );
      })}
      {extra > 0 && <span className="ml-1 text-xs font-semibold text-fg-muted">+{extra}</span>}
    </span>
  );
}

/** short = ป้ายสั้นบนมือถือ ให้ 3 ขั้นอยู่แถวเดียวที่ 360px (จอใหญ่ใช้ label เต็ม) */
function StepBadge({ n, label, short, done }: { n: number; label: string; short?: string; done: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium min-[360px]:text-xs lg:gap-1.5 ${
        done ? 'text-success-fg' : 'text-fg-muted'
      }`}
    >
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
          done ? 'bg-success text-white' : 'bg-primary-soft text-primary-soft-fg'
        }`}
      >
        {done ? <Check className="h-3 w-3" aria-hidden /> : n}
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

/** คำสำหรับปุ่มสุ่มไอเดียฉายา (หน้า + หลัง) — ไม่มีอีโมจินำหน้า */
const IDEA_FRONT = ['สาย', 'เทพ', 'เจ้าแม่', 'ราชา', 'มนุษย์', 'เซียน', 'นักล่า', 'ตัวตึง', 'ขุนพล', 'จอมยุทธ์'];
const IDEA_BACK = ['โค้ด', 'สไลด์', 'กาแฟ', 'ส่งงานตีสาม', 'ชาบู', 'แคปชั่น', 'เกมมือถือ', 'ประชุม', 'แก้บั๊ก', 'ถ่ายรูป', 'ขนมหวาน', 'นอนดึก'];
function randomIdea() {
  const back = IDEA_BACK[Math.floor(Math.random() * IDEA_BACK.length)];
  return `${IDEA_FRONT[Math.floor(Math.random() * IDEA_FRONT.length)]}${back}`;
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

  /** หมุนคำแบบสล็อตสั้นๆ แล้วหยุดที่ไอเดียสุดท้าย */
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
      className={buttonClass('primary', 'sm', 'shrink-0 cursor-pointer')}
    >
      {busy === `agree-${t.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ThumbsUp className="h-3.5 w-3.5" aria-hidden />} เห็นด้วย · {prices.titleAgree}
    </button>
  );

  return (
    // grid-cols-1 = minmax(0,1fr): ไม่ให้แถวรายชื่อเพื่อน (เลื่อนแนวนอน) ดันคอลัมน์จนกว้างเกินจอ
    <div className="grid grid-cols-1 gap-3 lg:gap-5">
      {/* มือถือ: แท็บย่อย โหวต / ปั๊ม / ของฉัน (ชั้นรองจากแถบเลือกโหมด: ช่องที่เลือก = พื้น surface ไม่ใช่ไล่สีแบรนด์) */}
      <div role="tablist" aria-label="เมนูฉายา" className="grid grid-cols-3 gap-1 rounded-full bg-surface-2 p-1 lg:hidden">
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
              className={cx(
                'flex min-h-10 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full px-1 text-xs font-semibold transition-[background-color,box-shadow,color]',
                on ? 'bg-surface text-primary-soft-fg shadow-card' : 'text-fg-muted hover:text-fg',
              )}
            >
              {v.label}
              {v.n !== null && v.n > 0 && (
                <span className="rounded-full bg-primary-soft px-1.5 text-[11px] font-semibold leading-4 tabular-nums text-primary-soft-fg">{v.n}</span>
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
          titleClassName=""
          onClose={closeCelebrate}
        />
      )}

      {/* ───── เครื่องปั๊มฉายา ───── */}
      <section
        id="title-stamp-machine"
        className={cx(CARD, 'min-w-0 scroll-mt-32 space-y-4 p-4 sm:p-5', view !== 'stamp' && 'max-lg:hidden')}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionHeader as="h2" title="เครื่องปั๊มฉายา" icon={Stamp} tone="brand" />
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
                      <span className="text-xs font-medium text-fg-muted">คุณตั้ง</span>
                    ) : t.votedByMe ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-success-fg">
                        <Check className="h-3.5 w-3.5" aria-hidden /> เห็นด้วยแล้ว
                      </span>
                    ) : (
                      agreeButton(t)
                    )
                  }
                />
              )}

              <div>
                <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-fg-muted">
                  <Wand2 className="h-3.5 w-3.5" aria-hidden /> ไอเดียฉายา กดเพื่อใช้ได้เลย
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {TITLE_IDEAS.map((idea) => (
                    <button
                      key={idea}
                      onClick={() => setLabel(idea)}
                      className={`inline-flex min-h-8 items-center rounded-full border px-3 text-sm font-medium transition-[background-color,box-shadow,color] cursor-pointer ${
                        label === idea
                          ? 'border-transparent bg-brand text-on-primary shadow-glow-sm'
                          : 'border-line bg-surface text-fg-muted hover:bg-surface-2 hover:text-fg'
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
                  className={`${inputClass} min-w-0 flex-1`}
                />
                <button
                  onClick={rollIdea}
                  disabled={rolling}
                  title="สุ่มไอเดียฉายา"
                  aria-label="สุ่มไอเดียฉายา"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-control bg-surface text-fg transition-colors hover:bg-surface-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Dices className={`h-4 w-4 ${rolling ? 'animate-spin' : ''}`} aria-hidden />
                </button>
              </div>
              <button
                onClick={create}
                disabled={!label.trim() || busy !== null || wallet.balance < prices.titleCreate}
                className={buttonClass('primary', 'md', 'w-full cursor-pointer')}
              >
                {busy === 'create-title' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <>
                    <Stamp className="h-4 w-4" aria-hidden /> ปั๊ม! · <Coins className="h-4 w-4" aria-hidden />
                    {prices.titleCreate}
                  </>
                )}
              </button>
              {wallet.balance < prices.titleCreate && <NotEnough need={prices.titleCreate} have={wallet.balance} />}
            </div>
          </div>
        ) : (
          <p className="flex items-center justify-center gap-1 rounded-control bg-surface-2 px-3 py-4 text-center text-sm text-fg-muted">
            <ArrowUp className="h-4 w-4 shrink-0" aria-hidden /> เลือกเพื่อนด้านบนก่อน แล้วค่อยปั๊มฉายา
          </p>
        )}
      </section>

      {/* ───── ปัดการ์ดโหวตฉายา ───── */}
      <section className={cx(CARD, 'min-w-0 p-4 sm:p-5', view === 'stamp' && 'max-lg:hidden')}>
        <TitleSwipeDeck
          view={view}
          heading={
            <>
              <SectionHeader as="h2" title="ปัดการ์ดโหวตฉายา" icon={Layers} tone="blue" />
              <p className="mt-1.5 text-xs text-fg-muted">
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
    <div className="relative overflow-hidden rounded-control bg-surface-2 p-4 text-center">
      <p className="text-xs font-medium text-fg-muted">ตัวอย่างบนการ์ด</p>
      <div className="mt-2 flex justify-center">
        <Avatar src={friend.avatarUrl} name={friend.name} size={72} />
      </div>
      <p className="mt-2 break-words text-lg font-semibold text-fg">{friend.name}</p>
      {friend.generation && <p className="text-xs text-fg-muted">{friend.generation}</p>}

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
      <p className="mt-2 line-clamp-2 text-xs italic text-fg-muted">&ldquo;{friend.quote}&rdquo;</p>

      {/* ตราปั๊ม: เล่นครั้งเดียวหลังปั๊มสำเร็จ (แอนิเมชันปั๊มคงไว้) */}
      {stamp && (
        <span
          key={stamp.key}
          className="pointer-events-none absolute inset-0 flex items-center justify-center animate-title-stamp"
          aria-hidden
        >
          <span className="-rotate-12 rounded-control border-4 border-primary bg-surface/90 px-4 py-2 text-center text-link">
            <span className="block text-2xl font-bold">ปั๊มแล้ว!</span>
            <span className="block max-w-[200px] truncate text-xs font-semibold">{stamp.label}</span>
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
    {/* มือถือ: หัวข้อกับตัวกรองเรียงลงมา (ตัวกรองกว้างเต็ม เมนูไม่หลุดขอบจอ) · จอใหญ่: วางข้างกัน · แท็บย่อย "ของฉัน" (มือถือ) ซ่อนส่วนกองการ์ด */}
    <div className={cx('flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between', view === 'mine' && 'max-lg:hidden')}>
      <div className="min-w-0">{heading}</div>
      {items.length > 0 && (
        <div className="relative sm:shrink-0">
          <button
            type="button"
            onClick={() => setGenOpen((o) => !o)}
            aria-haspopup="listbox"
            aria-expanded={genOpen}
            className={`flex min-h-10 min-w-[150px] items-center justify-between gap-2 rounded-full border px-3.5 text-sm font-semibold transition-[background-color,box-shadow,color] cursor-pointer ${
              gen ? 'border-transparent bg-brand text-on-primary shadow-glow-sm' : 'border-control bg-surface text-fg hover:bg-surface-2'
            }`}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <GraduationCap className="h-4 w-4 shrink-0" aria-hidden />
              {gen || 'ทุกรุ่น'}
            </span>
            <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${genOpen ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          {genOpen && (
            <>
              {/* คลิกที่อื่นเพื่อปิด */}
              <button type="button" aria-label="ปิดตัวเลือกรุ่น" className="fixed inset-0 z-20 cursor-default" onClick={() => setGenOpen(false)} />
              <ul
                role="listbox"
                className="absolute right-0 top-full z-30 mt-1.5 max-h-64 w-56 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-pop animate-fade-in"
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
                      className={`flex min-h-9 w-full items-center justify-between gap-2 rounded-control px-3 py-1.5 text-left text-sm transition-colors cursor-pointer ${
                        gen === o.id ? 'bg-primary-soft font-medium text-primary-soft-fg' : 'text-fg hover:bg-surface-2'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1">
                        {o.mine && <Star className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                        <span className="min-w-0 break-words">{o.label}</span>
                      </span>
                      <span className={`shrink-0 tabular-nums ${gen === o.id ? '' : 'text-fg-muted'}`}>{o.n} ใบ</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
    <div className={cx('mt-4 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-4', view === 'mine' && 'max-lg:mt-0')}>
      {/* ───── กองการ์ด ───── */}
      <div
        className={cx(
          'relative flex min-h-[400px] flex-col items-center justify-center gap-4 overflow-hidden rounded-control bg-surface-2 px-3 py-4 lg:px-4 lg:py-5',
          view === 'mine' && 'max-lg:hidden',
        )}
      >
        {top ? (
          <>
            {/* จำนวนที่เหลือ: จอใหญ่ป้ายเล็กมุมขวาบน · มือถือวางเหนือกองการ์ด (มุมขวาบนชนการ์ดใบบน) · z-20 กันโดนการ์ดบัง */}
            <Badge tone="primary" className="relative z-20 -mb-1 self-end tabular-nums lg:absolute lg:right-3 lg:top-3 lg:mb-0">
              เหลือ {queue.length} ใบ
            </Badge>
            <div className="relative h-[292px] w-full max-w-[260px]">
              {/* ใบที่ซ้อนอยู่ด้านหลัง เอียงคนละทางให้เห็นเป็นกอง */}
              {queue.slice(1, 3).map(({ t }, i) => (
                <div
                  key={t.id}
                  className="absolute inset-0 rounded-card border border-line bg-surface"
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
                className={`absolute inset-0 z-10 flex cursor-grab touch-pan-y select-none flex-col items-center rounded-card border border-line bg-surface p-4 text-center shadow-card active:cursor-grabbing ${
                  dragging ? '' : 'transition-transform duration-200'
                } ${leaving ? 'opacity-0 transition-[transform,opacity] duration-200' : ''}`}
                style={{ transform: `translateX(${offset}px) rotate(${offset / 18}deg)` }}
              >
                <span
                  className="absolute left-4 top-4 flex -rotate-12 items-center gap-1.5 rounded-control border-4 border-success bg-surface/90 px-2 py-0.5 text-sm font-semibold text-success-fg"
                  style={{ opacity: likeOpacity }}
                  aria-hidden
                >
                  <ThumbsUp className="h-4 w-4" /> เห็นด้วย
                </span>
                <span
                  className="absolute right-4 top-4 flex rotate-12 items-center gap-1.5 rounded-control border-4 border-control bg-surface/90 px-2 py-0.5 text-sm font-semibold text-fg-muted"
                  style={{ opacity: skipOpacity }}
                  aria-hidden
                >
                  ข้าม <X className="h-4 w-4" strokeWidth={3} />
                </span>
                {needed - top.t.voteCount === 1 && (
                  <span className={`${SHOP_BADGE} absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap bg-warning text-on-warning`}>
                    <Flame className="h-3.5 w-3.5" aria-hidden /> อีกเสียงเดียวติดตัว!
                  </span>
                )}

                <div className="mt-3">
                  <Avatar src={top.q.avatarUrl} name={top.q.name} size={60} />
                </div>
                <p className="mt-1.5 line-clamp-2 max-w-full break-words text-base font-semibold text-fg">{top.q.name}</p>
                {top.q.generation && <p className="text-xs text-fg-muted">{top.q.generation}</p>}
                <TitleTag label={top.t.label} size="md" className="mt-2.5" />
                <div className="mt-2.5 flex items-center gap-2 text-xs font-medium text-fg-muted">
                  <VoterSlots voters={top.t.voters} needed={needed} />
                  ขาดอีก {Math.max(0, needed - top.t.voteCount)}
                </div>
                <p className="mt-2 line-clamp-1 max-w-full px-1 text-xs leading-5 italic text-fg-muted">&ldquo;{top.q.quote}&rdquo;</p>
                <p className="mt-auto pt-2 text-xs text-fg-muted">ตั้งโดย {top.t.createdByName ?? 'ผู้ใช้ที่ลบบัญชีแล้ว'}</p>
              </div>
            </div>

            <div className="relative z-20 mt-2 grid w-full max-w-[260px] grid-cols-2 gap-2.5">
              <button
                onClick={skipTop}
                disabled={leaving !== null}
                aria-label="ข้ามใบนี้"
                className={buttonClass('secondary', 'md', 'h-12 leading-tight cursor-pointer')}
              >
                <span className="flex flex-col items-center">
                  <span className="inline-flex items-center gap-1.5">
                    <X className="h-4 w-4" strokeWidth={3} aria-hidden /> ข้าม
                  </span>
                  <span className="text-xs font-normal text-fg-muted">ไม่เสียแต้ม</span>
                </span>
              </button>
              <button
                onClick={agreeTop}
                disabled={!canAfford || busy || leaving !== null}
                aria-label={`เห็นด้วย ใช้ ${price} แต้ม`}
                className={buttonClass('primary', 'md', 'h-12 leading-tight cursor-pointer')}
              >
                <span className="flex flex-col items-center">
                  <span className="inline-flex items-center gap-1.5">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ThumbsUp className="h-4 w-4" strokeWidth={2.5} aria-hidden />}
                    เห็นด้วย
                  </span>
                  <span className="text-xs font-normal">ใช้ {price} แต้ม</span>
                </span>
              </button>
            </div>
            {!canAfford && <p className="text-xs font-medium text-danger-fg">แต้มไม่พอ ต้องใช้ {price} แต้มต่อเสียง</p>}
          </>
        ) : (
          /* ───── โหวตครบแล้ว: ชวนทำอย่างอื่นต่อ ───── */
          <div className="flex max-w-sm flex-col items-center text-center">
            <div className="relative h-24 w-32" aria-hidden>
              <span className="absolute left-2 top-3 h-20 w-14 -rotate-12 rounded-control border border-line bg-surface" />
              <span className="absolute right-2 top-3 h-20 w-14 rotate-12 rounded-control border border-line bg-surface" />
              <span className="absolute left-1/2 top-0 flex h-20 w-14 -translate-x-1/2 items-center justify-center rounded-control border border-line bg-surface shadow-card">
                <CircleCheck className="h-6 w-6 text-success-fg" />
              </span>
            </div>
            <p className="mt-3 text-lg font-bold text-fg">
              {gen && filtered.length === 0 ? `${gen} ไม่มีฉายารอเสียงจากคุณ` : gen ? `${gen} ปัดครบแล้ว!` : 'โหวตครบทุกใบแล้ว!'}
            </p>
            <p className="mt-1 text-sm text-fg-muted">
              {session.agreed > 0 ? `รอบนี้คุณเห็นด้วย ${session.agreed} ฉายา` : 'ตอนนี้ไม่มีฉายาที่รอเสียงจากคุณ'} · มีฉายาใหม่เมื่อไหร่จะขึ้นมาให้ปัดอีก
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button onClick={onGoStamp} className={buttonClass('primary', 'md', 'cursor-pointer')}>
                <Stamp className="h-4 w-4" aria-hidden /> ไปปั๊มฉายาให้เพื่อน
              </button>
              {gen && (
                <button onClick={() => setGen('')} className={buttonClass('secondary', 'md', 'cursor-pointer')}>
                  <GraduationCap className="h-4 w-4" aria-hidden /> ดูทุกรุ่น
                </button>
              )}
              {skipped.size > 0 && (
                <button onClick={() => setSkipped(new Set())} className={buttonClass('secondary', 'md', 'cursor-pointer')}>
                  <Undo2 className="h-4 w-4" aria-hidden /> ดูใบที่ข้าม ({skipped.size})
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ───── แผงข้าง (กลุ่มคั่นด้วยเส้น ไม่ซ้อนกล่อง) — มือถือ: แท็บย่อย "โหวต" โชว์กลุ่มแรก · "ของฉัน" โชว์ 2 กลุ่มหลัง ───── */}
      <aside className="divide-y divide-line">
        <div className={cx('pb-4', view === 'mine' && 'max-lg:hidden', view === 'vote' && 'max-lg:border-b-0! max-lg:pb-0')}>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-fg">
            <Flame className="h-4 w-4 shrink-0 text-danger-fg" aria-hidden /> อีกเสียงเดียวติดตัว
          </p>
          {almost.length === 0 ? (
            <p className="mt-1 text-xs text-fg-muted">ยังไม่มีฉายาที่ขาดอีกเสียงเดียว</p>
          ) : (
            <ul className="mt-2 max-h-[150px] space-y-0.5 overflow-y-auto overscroll-contain pr-1">
              {almost.map(({ q, t }) => (
                <li key={t.id}>
                  <button
                    onClick={() => setPriorityId(t.id)}
                    className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-surface-2 cursor-pointer"
                    title="ดึงการ์ดใบนี้ขึ้นมาโหวตก่อน"
                  >
                    <Avatar src={q.avatarUrl} name={q.name} size={26} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 break-words text-sm font-medium text-fg">{t.label}</span>
                      <span className="block truncate text-xs text-fg-muted">{q.name}</span>
                    </span>
                    <span className="shrink-0 text-xs font-medium text-link">โหวต →</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={cx('py-4', view === 'vote' && 'max-lg:hidden', view === 'mine' && 'max-lg:pt-0')}>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-fg">
            <Mailbox className="h-4 w-4 shrink-0 text-accent" aria-hidden /> ฉายาที่คุณปั๊ม · รอเพื่อนเห็นด้วย ({mine.length})
          </p>
          <p className="mt-0.5 text-xs text-fg-muted">คนตั้งกดเห็นด้วยเองไม่ได้ จึงไม่อยู่ในกองการ์ด</p>
          {mine.length === 0 ? (
            <p className="mt-1.5 text-xs text-fg-muted">ยังไม่มี · ลองปั๊มฉายาให้เพื่อนดูสิ</p>
          ) : (
            <ul className="mt-2 max-h-[150px] space-y-0.5 overflow-y-auto overscroll-contain pr-1">
              {mine.map(({ q, t }) => (
                <li key={t.id} className="flex items-center gap-2 rounded-control px-2 py-1.5">
                  <Avatar src={q.avatarUrl} name={q.name} size={26} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 break-words text-sm font-medium text-fg">{t.label}</span>
                    <span className="block truncate text-xs text-fg-muted">{q.name}</span>
                  </span>
                  {/* มือถือ: รูปใหญ่ขึ้น (24px) + บอกจำนวนเป็นตัวเลข · จอใหญ่คงเดิม */}
                  <span className="flex shrink-0 items-center gap-1 lg:hidden">
                    <VoterSlots voters={t.voters} needed={needed} size={24} />
                    <span className="text-xs font-semibold tabular-nums text-primary-soft-fg">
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

        <div className={cx('pt-4', view === 'vote' && 'max-lg:hidden')}>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-fg">
            <Medal className="h-4 w-4 shrink-0 text-warning-fg" aria-hidden /> ฉายาที่คุณช่วยให้ติดตัว ({helped.length})
          </p>
          {helped.length === 0 ? (
            <p className="mt-1 text-xs text-fg-muted">ยังไม่มี · เห็นด้วยกับฉายาเพื่อนให้ครบ {needed} เสียงดูสิ</p>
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
      <p className="mb-1.5 text-xs font-medium text-fg-muted">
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
              className="max-w-full rounded-control cursor-pointer"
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
            className="inline-flex min-h-8 items-center rounded-full px-2.5 text-xs font-semibold text-link transition-colors hover:bg-surface-2 cursor-pointer"
          >
            +{hidden} ดูทั้งหมด
          </button>
        )}
        {showAll && sorted.length > CLOUD_LIMIT && (
          <button
            type="button"
            onClick={() => setShowAll(false)}
            className="inline-flex min-h-8 items-center rounded-full px-2.5 text-xs font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer"
          >
            ย่อ
          </button>
        )}
      </div>

      {open && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface-2 px-3 py-2.5 animate-fade-in">
          <div className="min-w-0">
            <TitleTag label={open.label} featured={open.isFeatured} size="md" wrap />
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs font-medium text-fg-muted">
              <VoterSlots voters={open.voters} needed={needed} size={22} />
              {open.status === 'active' ? `ติดตัวแล้ว · ${open.voteCount} เสียง` : `ขาดอีก ${Math.max(0, needed - open.voteCount)} เสียง`}
              <span className="font-normal">· ตั้งโดย {open.createdByName ?? 'ผู้ใช้ที่ลบบัญชีแล้ว'}</span>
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
  // ผลสุ่ม 10 ครั้งรวด (null = ครั้งล่าสุดเป็นสุ่มเดี่ยว)
  const [multi, setMulti] = useState<GachaDrawResult[] | null>(null);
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
  // สุ่ม 10 ครั้งรวด = ราคาเต็ม 10 เท่า (ไม่มีส่วนลด) ต้องมีแต้มพอทั้งก้อน
  const multiPrice = prices.stickerDraw * 10;
  const canDraw10 = canDraw && wallet.balance >= multiPrice;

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
  async function draw(count: 1 | 10 = 1) {
    if (count === 10 ? !canDraw10 : !canDraw) return;
    skipper.current = { on: false, wake: [], startedAt: Date.now() };
    setShowReveal(false);
    setResult(null);
    setMulti(null);
    setDropRarity(null);
    setPhase('spinning');
    const started = Date.now();
    // โหลดข้อมูลใหม่ (อัลบั้ม/แต้ม) หลังเผยผลแล้วเท่านั้น — ไม่ให้อัลบั้มเฉลยก่อนแคปซูลเปิด
    let revealed: () => void = () => {};
    const afterReveal = new Promise<void>((resolve) => (revealed = resolve));
    const res = await run('draw', '/api/shop/sticker', count === 10 ? { action: 'draw', count: 10 } : { action: 'draw' }, () => '', {
      refreshAfter: afterReveal,
    });
    if (!res) {
      setPhase('idle');
      return;
    }
    const results: GachaDrawResult[] = count === 10 ? res.results : [res];
    // สุ่ม 10 ครั้ง: แคปซูลเดียวแทนทั้งชุด ใบ้สีตามใบที่ดีที่สุด
    const rarity: ShopSticker['rarity'] = bestRarity(results);
    await pause(Math.max(0, GACHA_TIMING.minSpinMs - (Date.now() - started)));
    setDropRarity(rarity);
    setPhase('dropping');
    await pause(GACHA_TIMING.dropMs);
    setPhase('shaking');
    await pause(GACHA_TIMING.shakeMs[rarity]);
    setPhase('opening');
    await pause(GACHA_TIMING.openMs[rarity]);
    revealed();
    if (count === 10) setMulti(results);
    else setResult({ sticker: res.sticker, isDuplicate: res.isDuplicate, quantity: res.quantity });
    setRevealKey((k) => k + 1);
    setPhase('reveal');
    setShowReveal(true);
    const fresh = results.filter((r) => !r.isDuplicate).map((r) => r.sticker.id);
    if (fresh.length > 0) setFreshIds((prev) => new Set([...prev, ...fresh]));
    // สุ่ม 10 ครั้ง: ยิงพลุตอน SSR ขึ้นจอใหญ่แทน (ใบใหม่หรือได้ซ้ำก็ตาม) (onBigReveal) ไม่ยิงก่อนเห็นของ
    if (count === 1 && rarity === 'legendary') celebrateSsr();
  }

  function celebrateSsr() {
    setConfettiKey(Date.now());
    // มือถือที่รองรับ: สั่นตามจังหวะกระแทก (iPhone ไม่รองรับ — ข้ามไปเฉยๆ)
    navigator.vibrate?.([80, 50, 160]);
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
      {/* max-sm:overflow-x-clip: แสงเอฟเฟกต์ SR/SSR รอบโดม (กว้าง ~470px) เกินจอมือถือ — ตัดที่ขอบการ์ด ไม่ให้หน้าเลื่อนแนวนอนได้
          (ป๊อปอัปเผยผลเป็น fixed ไม่โดนตัด) */}
      <section className={`${CARD} space-y-3 p-4 text-center max-sm:overflow-x-clip sm:p-5 lg:space-y-4 xl:row-span-2 xl:flex xl:flex-col xl:justify-center`}>
        {/* px-10: เว้นที่ให้ปุ่มเสียงมุมขวาบน ไม่ทับหัวข้อบนจอแคบ */}
        <div className="relative px-10">
          {/* หัวการ์ดแบบกึ่งกลาง (หน้าตาเดียวกับ SectionHeader) */}
          <h2 className="flex items-center justify-center gap-2.5 text-base font-semibold text-fg">
            <IconTile icon={Dices} tone="brand" size="sm" /> ตู้กาชาสติกเกอร์
          </h2>
          <p className="mt-1.5 text-sm text-fg-muted" aria-live="polite">
            {phase === 'spinning'
              ? 'กำลังหมุน… ลุ้นๆ!'
              : phase === 'dropping' || phase === 'shaking'
                ? dropRarity === 'legendary'
                  ? 'แคปซูลสีทอง!?'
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
            <GachaMachine phase={phase} dropRarity={dropRarity} canDraw={canDraw} price={prices.stickerDraw} onDraw={() => draw(1)} onSkip={skip} />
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
            titleClassName=""
            onClose={closeReveal}
            onDrawAgain={() => {
              closeReveal();
              draw(1);
            }}
          />
        )}
        {showReveal && multi && (
          <GachaMultiRevealDialog
            key={revealKey}
            results={multi}
            refundPerDuplicate={prices.stickerDuplicateRefund}
            price={multiPrice}
            canDrawAgain={canDraw10}
            onBigReveal={(r) => r.sticker.rarity === 'legendary' && celebrateSsr()}
            onClose={closeReveal}
            onDrawAgain={() => {
              closeReveal();
              draw(10);
            }}
          />
        )}

        <div className="flex flex-wrap justify-center gap-1.5">
          {(Object.keys(odds) as (keyof typeof odds)[]).map((r) => (
            <span key={r} className={`${RARITY_UI[r].badge} tabular-nums`}>
              {RARITY_STYLE[r].label} {odds[r]}%
            </span>
          ))}
        </div>
        {/* ระหว่างแอนิเมชัน ปุ่มหมุนกลายเป็นปุ่มข้ามปุ่มเดียว (สำหรับคนหมุนรัวๆ) · ปกติ: หมุน 1 ครั้ง | หมุน 10 ครั้ง */}
        {animating ? (
          <button onClick={skip} className={buttonClass('primary', 'lg', 'w-full cursor-pointer')}>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> กำลังลุ้น… แตะเพื่อข้าม
            <FastForward className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          // 2 ปุ่มคู่กัน (จอแคบมากเรียงบน-ล่าง) · ตัวหนังสือ 14px บรรทัดเดียว — การ์ดตู้บนจอใหญ่กว้างแค่ 380px
          <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
            <button
              onClick={() => draw(1)}
              disabled={!canDraw}
              className={buttonClass('primary', 'lg', cx('cursor-pointer gap-1.5! whitespace-nowrap px-3! text-sm!', DISABLED_BTN))}
            >
              <Dices className="h-4 w-4 shrink-0" aria-hidden /> หมุน 1 ครั้ง
              <span className="inline-flex items-center gap-0.5 tabular-nums opacity-90">
                · <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {prices.stickerDraw}
              </span>
            </button>
            <button
              onClick={() => draw(10)}
              disabled={!canDraw10}
              className={buttonClass(
                'secondary',
                'lg',
                cx('cursor-pointer gap-1.5! whitespace-nowrap border-primary! px-3! text-sm! text-link!', DISABLED_BTN, 'disabled:border-control!'),
              )}
            >
              <Layers className="h-4 w-4 shrink-0" aria-hidden /> หมุน 10 ครั้ง
              <span className="inline-flex items-center gap-0.5 tabular-nums opacity-90">
                · <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {multiPrice}
              </span>
            </button>
          </div>
        )}
        {activeCount === 0 ? (
          <p className="text-xs text-fg-muted">ตู้ยังไม่มีสติกเกอร์ รอแอดมินเติม</p>
        ) : wallet.balance < prices.stickerDraw ? (
          <NotEnough need={prices.stickerDraw} have={wallet.balance} />
        ) : (
          <p className="text-xs text-fg-muted">
            ได้ซ้ำคืน {prices.stickerDuplicateRefund} แต้ม ไม่เสียเปล่า
            {wallet.balance < multiPrice && ` · หมุน 10 ครั้งต้องมี ${multiPrice} แต้ม`}
          </p>
        )}
      </section>

      {/* อัลบั้ม: ตัวเต็มอยู่ในป๊อปอัป เปิดได้ 2 ทาง (ของที่มี / ทุกแบบในตู้) — การ์ดนี้บอกแค่ความคืบหน้า */}
      <section className={`${CARD} flex min-w-0 flex-col justify-center p-4 sm:p-5 xl:col-start-2 xl:row-start-2`}>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="min-w-[200px] flex-1">
            <SectionHeader as="h2" title="อัลบั้มสติกเกอร์" icon={Album} tone="cyan" />
            <div className="mt-2.5 flex items-center gap-2.5">
              <div className="h-2 w-full max-w-[240px] overflow-hidden rounded-full bg-surface-2">
                <div
                  className="h-full rounded-full bg-vivid transition-all"
                  style={{ width: `${progress.total ? (progress.owned / progress.total) * 100 : 0}%` }}
                />
              </div>
              <span className="shrink-0 text-xs font-medium tabular-nums text-fg-muted">
                สะสมแล้ว {progress.owned}/{progress.total} แบบ
              </span>
            </div>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto">
            <button type="button" onClick={() => setAlbumTab('mine')} className={`${ALBUM_BTN} relative`}>
              <Album className="h-4 w-4 shrink-0" aria-hidden /> อัลบั้มของฉัน
              {freshIds.size > 0 && (
                <span className={`${SHOP_BADGE} absolute -right-1.5 -top-2 whitespace-nowrap bg-brand text-on-primary`}>ใหม่ {freshIds.size}</span>
              )}
            </button>
            <button type="button" onClick={() => setAlbumTab('machine')} className={ALBUM_BTN}>
              <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden /> ดูสติกเกอร์ในตู้
            </button>
          </div>
        </div>
      </section>

      {albumTab && <StickerAlbumDialog album={data.album} freshIds={freshIds} initialTab={albumTab} onClose={closeAlbum} />}

      <div className="min-w-0 xl:col-start-2 xl:row-start-1">
        {/* แปะบนคำคม: ซ้าย = 2 ขั้นตอน · ขวา = ตัวอย่างบนการ์ดเพื่อน (ถ่วงน้ำหนักกับตู้กาชาฝั่งซ้ายของหน้า) */}
        <section className={`${CARD} min-w-0 space-y-4 p-4 sm:p-5 lg:space-y-5`}>
          <div>
            <SectionHeader
              as="h2"
              icon={Sparkles}
              tone="rose"
              title={
                <>
                  {/* มือถือ: หัวข้อสั้นให้อยู่บรรทัดเดียว (เดิม "เพื่อน" ตกบรรทัดเดี่ยวๆ ที่ 390px) */}
                  <span className="lg:hidden">แปะสติกเกอร์ให้เพื่อน</span>
                  <span className="hidden lg:inline">แปะสติกเกอร์ในหนังสือรุ่นเพื่อน</span>
                </>
              }
            />
            <p className="mt-1.5 text-xs text-fg-muted">แปะ 1 ครั้งใช้ 1 ชิ้น · มีกี่ชิ้นแปะได้เท่านั้น แปะให้เพื่อนคนเดิมซ้ำได้</p>
          </div>
          {owned.length === 0 ? (
            <div className="rounded-control bg-surface-2 py-6 text-center">
              <Gift className="mx-auto mb-1 h-6 w-6 text-fg-muted" strokeWidth={1.5} aria-hidden />
              <p className="text-sm text-fg-muted">ยังไม่มีสติกเกอร์ ลองหมุนตู้ก่อน</p>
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
                      <p className="mt-2.5 rounded-control bg-surface-2 py-6 text-center text-sm text-fg-muted">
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
                              className={`relative flex w-[84px] shrink-0 flex-col items-center gap-1 rounded-control px-2 py-2.5 text-center transition-colors cursor-pointer disabled:cursor-not-allowed ${
                                usedUp
                                  ? 'bg-surface-2'
                                  : selected
                                    ? 'bg-primary-soft ring-2 ring-primary'
                                    : 'bg-surface-2 hover:bg-primary-soft'
                              }`}
                            >
                              <span className={usedUp ? 'opacity-40 grayscale' : ''}>
                                <StickerFace sticker={s} size={40} />
                              </span>
                              <span className={`line-clamp-2 w-full break-words text-xs font-medium ${usedUp ? 'text-fg-muted' : 'text-fg'}`}>{s.name}</span>
                              {/* mt-auto: ป้ายระดับชิดล่างการ์ดเท่ากันทุกใบ แม้ชื่อยาว 1 หรือ 2 บรรทัด */}
                              {usedUp ? (
                                <span className="mt-auto text-xs font-medium text-fg-muted">หมดแล้ว</span>
                              ) : (
                                // มือถือ: จำนวนชิ้นอยู่ในการ์ดข้างป้ายระดับ (เดิมยื่นออกนอกมุมการ์ด) · ไม่พอที่ขึ้นบรรทัดใหม่ทั้งป้าย
                                <span className="mt-auto flex flex-wrap items-center justify-center gap-1 [&>span]:shrink-0 [&>span]:whitespace-nowrap">
                                  <span className={RARITY_UI[s.rarity].badge}>{RARITY_STYLE[s.rarity].label}</span>
                                  <span className={`${SHOP_BADGE} bg-fg text-surface tabular-nums lg:hidden`}>×{s.quantity}</span>
                                </span>
                              )}
                              {/* จำนวนชิ้นที่เหลือ (จอใหญ่) */}
                              {!usedUp && (
                                <span className="absolute -left-1.5 -top-1.5 hidden items-center rounded-full bg-fg px-2 py-0.5 text-xs font-semibold tabular-nums text-surface lg:inline-flex">
                                  ×{s.quantity}
                                </span>
                              )}
                              {selected && (
                                <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-on-primary lg:-right-1.5 lg:-top-1.5">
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
                className={buttonClass('primary', 'md', cx('w-full py-2 text-center cursor-pointer', DISABLED_BTN))}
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
    <p className="flex items-center gap-2 text-sm font-semibold text-fg">
      <span
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
          done ? 'bg-success text-white' : 'bg-primary-soft text-primary-soft-fg'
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
    <div className="flex flex-col rounded-control bg-surface-2 p-4 text-center">
      <p className="text-xs font-medium text-fg-muted">ตัวอย่างในหนังสือรุ่นเพื่อน</p>
      <div className="flex flex-1 flex-col items-center justify-center">
        {friend ? (
          <>
            <div className="mt-2">
              <Avatar src={friend.avatarUrl} name={friend.name} size={64} />
            </div>
            <p className="mt-1.5 line-clamp-2 max-w-full break-words text-base font-semibold text-fg">{friend.name}</p>
            {friend.generation && <p className="text-xs text-fg-muted">{friend.generation}</p>}
          </>
        ) : (
          <>
            <div className="mt-2 flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-control bg-surface text-fg-muted">
              <UserRound className="h-7 w-7" aria-hidden />
            </div>
            <p className="mt-1.5 text-sm font-medium text-fg-muted">ยังไม่ได้เลือกเพื่อน</p>
          </>
        )}
        {/* pr-10: เว้นที่มุมขวาให้สติกเกอร์ ไม่ทับท้ายคำคม */}
        <div className="relative mt-4 w-full rounded-control bg-surface py-3 pl-3.5 pr-10">
          <p className={`line-clamp-3 text-xs italic ${friend ? 'text-fg' : 'text-fg-subtle'}`}>
            &ldquo;{friend ? friend.quote : 'ข้อความของเพื่อนจะขึ้นตรงนี้'}&rdquo;
          </p>
          {sticker ? (
            <span key={`${sticker.id}-${friend?.userId ?? 0}`} className="absolute -right-3 -top-5 rotate-12 animate-shop-pop drop-shadow-md">
              <StickerFace sticker={sticker} size={52} />
            </span>
          ) : (
            <span
              // มือถือ: วงกลม "?" อยู่ในช่องว่างขวาของกล่องคำคม (เดิมทับขอบกล่อง) · จอใหญ่ยื่นมุมเหมือนเดิม
              className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 rotate-12 items-center justify-center rounded-full border-2 border-dashed border-control bg-surface text-sm font-semibold text-fg-muted lg:-right-2 lg:-top-4 lg:h-10 lg:w-10 lg:translate-y-0"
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

