'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Mali } from 'next/font/google';
import { Check, ChevronDown, GraduationCap, Loader2, Lock, RefreshCw, Sparkles, Star, Trash2, Wand2, X } from 'lucide-react';
import { notifyPointsUpdated } from '@/lib/events';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { ModalPortal } from '@/components/ui/modal-portal';
import { ContentWarningModal, toContentWarning, type ContentWarning } from '@/components/ui/content-warning-modal';
import { RARITY_STYLE, type ShopOverview, type ShopQuote, type ShopSticker, type ShopTitle } from '../types';
import { GachaMachine, GachaRevealDialog, type GachaPhase } from './gacha-machine';
import { Avatar, Confetti, StickerScatter, FriendPicker, PointsHistoryDialog, RulesDialog, StickerFace, pointReasonMeta } from './shop-parts';

type Tab = 'stars' | 'titles' | 'stickers';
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

const BTN = {
  amber: 'bg-amber-400 text-amber-950  hover:bg-amber-300 ',
  violet: 'bg-violet-500 text-white  hover:bg-violet-400 ',
  pink: 'bg-pink-500 text-white  hover:bg-pink-400 ',
  mint: 'bg-emerald-400 text-emerald-950  hover:bg-emerald-300 ',
  white: 'border-2 border-slate-200 bg-white text-slate-700  hover:bg-slate-50 ',
};

/** สีประจำโหมด: ดาว = เหลืองซันนี่, ฉายา = ม่วงองุ่น, ตู้กาชา = ชมพูบับเบิลกัม */
const MODE: Record<Tab, { tileOn: string; tileOff: string; iconBg: string; chip: string; card: string }> = {
  stars: {
    tileOn: 'border-amber-500 bg-amber-400 text-amber-950 ',
    tileOff: 'border-amber-200 bg-white text-slate-700 ',
    iconBg: 'bg-amber-100',
    chip: 'bg-amber-100 text-amber-700',
    card: 'rounded-[28px] border-2 border-amber-200 bg-white ',
  },
  titles: {
    tileOn: 'border-violet-600 bg-violet-500 text-white ',
    tileOff: 'border-violet-200 bg-white text-slate-700 ',
    iconBg: 'bg-violet-100',
    chip: 'bg-violet-100 text-violet-700',
    card: 'rounded-[28px] border-2 border-violet-200 bg-white ',
  },
  stickers: {
    tileOn: 'border-pink-600 bg-pink-500 text-white ',
    tileOff: 'border-pink-200 bg-white text-slate-700 ',
    iconBg: 'bg-pink-100',
    chip: 'bg-pink-100 text-pink-700',
    card: 'rounded-[28px] border-2 border-pink-200 bg-white ',
  },
};

/** สีพาสเทลของการ์ดคำคม — ชุดเดียวกับการ์ดหน้าหนังสือรุ่น (yearbook-grid.tsx) */
const CARD_TINTS = [
  { grad: 'from-rose-100 via-pink-50 to-white', badge: 'bg-rose-100 text-rose-700 border-rose-200' },
  { grad: 'from-sky-100 via-blue-50 to-white', badge: 'bg-sky-100 text-sky-700 border-sky-200' },
  { grad: 'from-violet-100 via-purple-50 to-white', badge: 'bg-violet-100 text-violet-700 border-violet-200' },
  { grad: 'from-emerald-100 via-teal-50 to-white', badge: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  { grad: 'from-amber-100 via-yellow-50 to-white', badge: 'bg-amber-100 text-amber-700 border-amber-200' },
  { grad: 'from-indigo-100 via-blue-50 to-white', badge: 'bg-indigo-100 text-indigo-700 border-indigo-200' },
  { grad: 'from-fuchsia-100 via-pink-50 to-white', badge: 'bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200' },
  { grad: 'from-cyan-100 via-sky-50 to-white', badge: 'bg-cyan-100 text-cyan-700 border-cyan-200' },
] as const;
/** จำนวนการ์ดคำคมที่โชว์ต่อครั้งตอนดูทุกรุ่น (3 คอลัมน์ × 3 แถว) */
const QUOTES_PER_PAGE = 9;

/** ค่าในฟิลเตอร์รุ่นสำหรับคนที่ไม่ได้ระบุรุ่น */
const NO_GEN = '__none__';

/** เหรียญดาวเด่น 3 อันดับแรก (แปะมุมรูปบนการ์ดคำคม) */
const MEDALS = [
  { emoji: '🥇', ring: 'bg-yellow-300', chip: 'border-yellow-300 bg-yellow-100 text-yellow-800' },
  { emoji: '🥈', ring: 'bg-slate-200', chip: 'border-slate-300 bg-slate-100 text-slate-700' },
  { emoji: '🥉', ring: 'bg-orange-200', chip: 'border-orange-300 bg-orange-100 text-orange-800' },
];
/** การ์ดของตัวเอง (หนังสือรุ่นใช้โทนเหลืองเหมือนกัน) */
const MY_CARD_TINT = { grad: 'from-amber-50 via-yellow-50 to-white', badge: 'bg-amber-100 text-amber-700 border-amber-200' };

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
  const [tab, setTab] = useState<Tab>('stars');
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
      if (opts?.refreshDelayMs) setTimeout(refresh, opts.refreshDelayMs);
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
        <div className="grid gap-4 md:grid-cols-2">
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

  const tabs: { id: Tab; emoji: string; label: string; desc: string; price: number }[] = [
    {
      id: 'stars',
      emoji: '⭐',
      label: 'ส่งดาว',
      desc: 'ชอบคำคมไหน ส่งดาวให้เลย',
      price: prices.star,
    },
    {
      id: 'titles',
      emoji: '🏷️',
      label: 'ตั้งฉายา',
      desc: 'ตั้งฉายาขำๆ ให้เพื่อนร่วมรุ่น',
      price: prices.titleCreate,
    },
    {
      id: 'stickers',
      emoji: '🎰',
      label: 'ตู้กาชา',
      desc: 'ลุ้นของหายาก สะสมให้ครบอัลบั้ม',
      price: prices.stickerDraw,
    },
  ];

  const quests = [
    { emoji: '👍', label: 'ถูกใจโพสต์', reward: '+1', href: '/feed' },
    { emoji: '💬', label: 'คอมเมนต์แรก', reward: '+1', href: '/feed' },
    { emoji: '🗳️', label: 'โหวตโพล', reward: '+3–10', href: '/feed' },
    { emoji: '🌟', label: 'คำคมได้ดาว', reward: `+${prices.starReward}`, href: '/search' },
  ];

  const rules: Record<Tab, string[]> = {
    stars: [
      `ให้ดาว 1 ดวง = ${prices.star} แต้ม`,
      'ส่งให้กี่คนก็ได้ไม่จำกัด แต่คนเดิมส่งได้วันละ 1 ดวง (พรุ่งนี้ส่งให้คนเดิมได้อีก)',
      `เจ้าของคำคมได้ +${prices.starReward} แต้ม และได้แจ้งเตือน`,
      'กดดาวที่หน้าหนังสือรุ่นก็นับรวมกัน',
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
      `ธรรมดา ${data.odds.common}% · หายาก ${data.odds.rare}% · ตำนาน ${data.odds.legendary}%`,
      `ได้ซ้ำคืน ${prices.stickerDuplicateRefund} แต้ม (ได้ชิ้นเพิ่มด้วย)`,
      'แปะบนคำคมเพื่อน/คอมเมนต์ฟีด ใช้ 1 ชิ้น ไม่เสียแต้ม',
    ],
  };

  return (
    <div
      className="animate-slide-up space-y-5 rounded-[36px] p-3 sm:p-5"
      style={{
        // โทนเดียวกับหน้าหนังสือรุ่น: ม่วง → ชมพู → ฟ้า อ่อนๆ
        background: 'linear-gradient(160deg, #F5F3FF 0%, #FDF2F8 50%, #F0F9FF 100%)',
      }}
    >
      <header className="flex items-end justify-between gap-3 px-1">
        <div>
          <h1 className={`${cuteFont.className} flex items-center gap-2 text-2xl font-bold text-slate-900 sm:text-3xl`}>
            <span className="inline-block animate-shop-bob" aria-hidden>
              🕹️
            </span>
            ละลายแต้ม
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">เลือกโหมดแล้วเล่นได้เลย ใช้แต้มเติมความทรงจำในหนังสือรุ่น</p>
        </div>
      </header>

      {/* ───── การ์ดผู้เล่น (ติดด้านบนตอนเลื่อน: มือถือ/แท็บเล็ตใต้แถบเมนู · จอใหญ่ชิดบน กว้างเต็มแถว) ───── */}
      <section className="relative z-20 sm:sticky sm:top-[60px] lg:top-3" aria-label="กระเป๋าแต้ม">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[26px] border-2 border-amber-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-amber-300 bg-gradient-to-b from-yellow-200 to-amber-400 text-2xl animate-shop-bob"
              aria-hidden
            >
              🪙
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
              <span className="rounded-full bg-violet-500 px-2 py-0.5 text-white">⭐ LV {level}</span>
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
              📜 ประวัติ
            </button>
            <button onClick={() => setShowRules(true)} className={`${GAME_BTN} ${BTN.white} flex-1 px-3.5 py-2 text-xs sm:flex-none`}>
              ❓ วิธีเล่น
            </button>
            <Link href="/feed" className={`${GAME_BTN} ${BTN.mint} flex-1 px-3.5 py-2 text-xs sm:flex-none`}>
              🎯 เก็บแต้ม
            </Link>
          </div>
        </div>
      </section>

      {/* ───── ภารกิจเก็บแต้ม ───── */}
      <section aria-label="ภารกิจเก็บแต้ม" className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 scrollbar-hide lg:overflow-visible">
        <span className={`${cuteFont.className} shrink-0 text-sm font-bold text-slate-700`}>🎯 ภารกิจ</span>
        {quests.map((q) => (
          <Link
            key={q.label}
            href={q.href}
            className="flex shrink-0 items-center gap-1.5 rounded-full border-2 border-white bg-white/90 py-1 pl-2.5 pr-1 text-xs font-bold text-slate-600 transition-transform hover:-translate-y-0.5"
          >
            <span className="whitespace-nowrap">
              <span aria-hidden>{q.emoji}</span> {q.label}
            </span>
            <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-amber-700">🪙 {q.reward}</span>
          </Link>
        ))}
      </section>

      {/* ───── เลือกโหมด ───── */}
      <nav className="grid grid-cols-3 gap-2.5 sm:gap-4" aria-label="เลือกโหมด">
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
                <span aria-hidden className="absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900 px-2 py-0.5 text-xs font-bold text-white sm:left-auto sm:right-3 sm:translate-x-0">
                  ▶ กำลังเล่น
                </span>
              )}
              <span
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl transition-transform group-hover:scale-110 group-hover:-rotate-6 sm:h-14 sm:w-14 sm:text-3xl ${
                  on ? 'bg-white/30' : theme.iconBg
                }`}
                aria-hidden
              >
                {t.emoji}
              </span>
              <span className="min-w-0">
                <span className={`${cuteFont.className} block text-base font-bold leading-tight sm:text-lg`}>{t.label}</span>
                <span className={`hidden text-xs sm:block ${on ? 'opacity-90' : 'text-slate-400'}`}>{t.desc}</span>
                <span className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${on ? 'bg-white/30' : theme.chip}`}>
                  🪙 {t.price}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      {tab === 'stars' && <StarsSection data={data} busy={busy} run={run} />}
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
          <span className="text-2xl" aria-hidden>{toast.tone === 'success' ? '🎉' : '😵'}</span>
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
              icon: '🪙',
              title: 'วิธีหาแต้ม',
              items: [
                '👍 ถูกใจโพสต์ +1 (ยกเลิกถูกใจ −1)',
                '💬 คอมเมนต์แรกในแต่ละโพสต์ +1',
                '🗳️ โหวตโพล +3–10 ตามที่โพลกำหนด',
                `⭐ คำคมของคุณได้ดาว +${prices.starReward}`,
                'ใช้แต้มแล้วเลเวลไม่ลด (เลเวลคิดจากแต้มสะสม)',
              ],
            },
            { id: 'stars', icon: '⭐', title: 'ดาวให้คำคม', items: rules.stars, active: tab === 'stars' },
            { id: 'titles', icon: '🏷️', title: 'ฉายาจากเพื่อน', items: rules.titles, active: tab === 'titles' },
            { id: 'stickers', icon: '🎁', title: 'ตู้สุ่มสติกเกอร์', items: rules.stickers, active: tab === 'stickers' },
          ]}
        />
      )}
      {contentWarning && <ContentWarningModal warning={contentWarning} onClose={() => setContentWarning(null)} />}
    </div>
  );
}

type RunOptions = { refreshDelayMs?: number };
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
      <Link href="/feed" className="font-bold underline underline-offset-2">
        ไปเก็บแต้ม
      </Link>
    </p>
  );
}

/**
 * ตัวเลือกรุ่น — ปุ่มแคปซูลโทนเหลือง (สีเดียวกับโหมดส่งดาว) + รายการรุ่นสั้นๆ (ทุกรุ่น / รุ่น N / ไม่ระบุรุ่น พร้อมจำนวน)
 * ไม่มีเงา (หน้าละลายแต้มเอาเงาออกทั้งหน้า) ใช้ขอบแทน
 */
function GenerationPicker({
  generations,
  total,
  value,
  onChange,
}: {
  /** [ชื่อรุ่น หรือ NO_GEN, จำนวนคำคม] เรียงแล้ว */
  generations: [string, number][];
  total: number;
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // ปิดเมื่อคลิกนอกกรอบ / กด Esc
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const label = (g: string) => (g === NO_GEN ? 'ไม่ระบุรุ่น' : g);

  function pick(g: string) {
    onChange(g);
    setOpen(false);
  }

  return (
    <div className="relative min-w-0" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`inline-flex max-w-full items-center gap-1.5 rounded-full border-2 px-3.5 py-1.5 text-xs font-bold transition-all active:scale-95 cursor-pointer ${
          value ? 'border-amber-400 bg-amber-400 text-amber-950' : 'border-amber-200 bg-white text-slate-600 hover:border-amber-300 hover:text-amber-700'
        }`}
      >
        <GraduationCap className={`h-4 w-4 shrink-0 ${value ? 'text-amber-900' : 'text-amber-500'}`} />
        <span className="truncate">{value ? `กำลังดู: ${label(value)}` : 'เลือกรุ่น (ทุกรุ่น)'}</span>
        <ChevronDown className={`h-3.5 w-3.5 opacity-70 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          className="animate-fade-in absolute right-0 top-full z-40 mt-2 flex max-h-[60vh] w-52 flex-col gap-1 overflow-y-auto rounded-3xl border-2 border-amber-200 bg-white p-2 scrollbar-hide"
          role="listbox"
          aria-label="เลือกรุ่น"
        >
          {[['', total] as [string, number], ...generations].map(([g, n]) => {
            const selected = value === g;
            return (
              <button
                key={g || 'all'}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => pick(g)}
                className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                  selected ? 'bg-amber-400 text-amber-950' : 'text-slate-700 hover:bg-amber-50'
                }`}
              >
                <span>{g ? label(g) : '🎓 ทุกรุ่น'}</span>
                <span className={selected ? 'opacity-80' : 'text-slate-400'}>{n}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── ส่วนที่ 1 · ดาวให้คำคม ───────────────────────── */

function StarsSection({ data, busy, run }: SectionProps) {
  const { prices, wallet } = data;
  const canAfford = wallet.balance >= prices.star;
  const [justStarred, setJustStarred] = useState<number | null>(null);

  // อันดับดาวเด่น (จาก API: ดาวมากก่อน เท่ากันใครได้ก่อนขึ้นก่อน) → ใช้เรียงการ์ดและแปะเหรียญ 3 อันดับแรก
  const rankOf = useMemo(() => new Map(data.ranking.map((r) => [r.userId, r.rank])), [data.ranking]);
  const sorted = useMemo(
    () =>
      [...data.quotes].sort((a, b) => {
        const ra = rankOf.get(a.userId) ?? Infinity;
        const rb = rankOf.get(b.userId) ?? Infinity;
        return ra !== rb ? ra - rb : b.totalStars - a.totalStars;
      }),
    [data.quotes, rankOf]
  );
  // ฟิลเตอร์รุ่น: '' = ทุกรุ่น, NO_GEN = ไม่ระบุรุ่น, อื่นๆ = ชื่อรุ่น (เช่น "รุ่น 25")
  const [gen, setGen] = useState('');
  const generations = useMemo(() => {
    const count = new Map<string, number>();
    for (const q of data.quotes) {
      const key = q.generation ?? NO_GEN;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
    // เรียงตามเลขรุ่น (รุ่น 2 มาก่อนรุ่น 10) ส่วน "ไม่ระบุรุ่น" ไว้ท้ายสุด
    return [...count.entries()].sort(([a], [b]) => {
      if (a === NO_GEN) return 1;
      if (b === NO_GEN) return -1;
      return a.localeCompare(b, 'th', { numeric: true });
    });
  }, [data.quotes]);
  // รุ่นที่เลือกไว้หายไปจากรายการ (เช่น ข้อมูลโหลดใหม่) → กลับไปทุกรุ่น
  const activeGen = gen && generations.some(([g]) => g === gen) ? gen : '';

  const quotes = sorted.filter((q) => !activeGen || (q.generation ?? NO_GEN) === activeGen);

  // ทุกรุ่น: โชว์ทีละ 9 ใบ (3 แถว) กดดูเพิ่มเติมได้ · เลือกรุ่นแล้วโชว์ครบทุกใบ
  const [limit, setLimit] = useState(QUOTES_PER_PAGE);
  const shown = activeGen ? quotes : quotes.slice(0, limit);
  const remaining = quotes.length - shown.length;
  function changeGen(value: string) {
    setGen(value);
    setLimit(QUOTES_PER_PAGE);
  }

  // ป๊อปอัปคำคม (กดการ์ด) — เก็บแค่ id แล้วหาข้อมูลล่าสุดทุกครั้ง ส่งดาวแล้วยอดในป๊อปอัปอัปเดตตาม
  const [openId, setOpenId] = useState<number | null>(null);
  const openQuote = data.quotes.find((q) => q.userId === openId) ?? null;
  const closeQuote = useCallback(() => setOpenId(null), []);

  const starAction = (q: ShopQuote) =>
    q.isMine ? (
      <span className="text-xs font-semibold text-slate-400">คำคมของคุณ</span>
    ) : q.starredToday ? (
      <span
        className={`inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-700 ${
          justStarred === q.userId ? 'animate-shop-pop' : ''
        }`}
      >
        <Check className="h-3.5 w-3.5" /> ส่งแล้ว · พรุ่งนี้ส่งได้อีก
      </span>
    ) : (
      <button
        disabled={!canAfford || busy !== null}
        onClick={(e) => {
          e.stopPropagation(); // ไม่ให้กดปุ่มแล้วเปิดป๊อปอัปการ์ดไปด้วย
          giveStar(q);
        }}
        title={canAfford ? `ให้ดาวคำคมนี้ (${prices.star} แต้ม)` : `แต้มไม่พอ ต้องใช้ ${prices.star} แต้ม`}
        className={`${GAME_BTN} ${BTN.amber} px-4 py-1.5 text-xs`}
      >
        {busy === `star-${q.userId}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Star className="h-3.5 w-3.5 fill-amber-950" />}
        ส่งดาว · 🪙{prices.star}
      </button>
    );

  async function giveStar(q: ShopQuote) {
    const res = await run(`star-${q.userId}`, '/api/shop/star', { receiverId: q.userId }, () => `ให้ดาวกับคำคมของ ${q.name} แล้ว ⭐`);
    if (res) setJustStarred(q.userId);
  }

  return (
    <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={`${cuteFont.className} text-lg font-bold text-slate-800`}>
            ⭐ ส่งดาวให้คำคมที่ชอบ
          </p>
          <div className="flex flex-wrap items-center gap-2">
          <GenerationPicker
            generations={generations}
            total={data.quotes.length}
            value={activeGen}
            onChange={changeGen}
          />
          </div>
        </div>

        {data.quotes.length === 0 ? (
          <EmptyQuotes />
        ) : quotes.length === 0 ? (
          <div className="rounded-[24px] border-2 border-dashed border-amber-300 bg-amber-50/70 p-8 text-center">
            <p className="text-3xl">🎓</p>
            <p className="mt-1 text-sm font-bold text-slate-700">ยังไม่มีคำคมของ{activeGen === NO_GEN ? 'คนที่ไม่ระบุรุ่น' : activeGen}</p>
            <button onClick={() => changeGen('')} className="mt-2 text-xs font-bold text-amber-700 underline underline-offset-2 cursor-pointer">
              ดูทุกรุ่น
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {shown.map((q, i) => (
              <QuoteCard
                key={q.userId}
                quote={q}
                tint={CARD_TINTS[i % CARD_TINTS.length]}
                rank={q.totalStars > 0 ? rankOf.get(q.userId) : undefined}
                onOpen={() => setOpenId(q.userId)}
              >
                {starAction(q)}
              </QuoteCard>
            ))}
          </div>
        )}
        {remaining > 0 && (
          <div className="flex justify-center pt-2">
            <button
              onClick={() => setLimit((n) => n + QUOTES_PER_PAGE)}
              className={`${GAME_BTN} ${BTN.white} px-6 py-2.5 text-sm`}
            >
              ดูเพิ่มเติม
            </button>
          </div>
        )}
        {!canAfford && <NotEnough need={prices.star} have={wallet.balance} />}
        {openQuote && (
          <QuotePopup
            quote={openQuote}
            rank={openQuote.totalStars > 0 ? rankOf.get(openQuote.userId) : undefined}
            onClose={closeQuote}
          >
            {starAction(openQuote)}
          </QuotePopup>
        )}
    </div>
  );
}

/** ป๊อปอัปคำคม (กดการ์ดในโหมดส่งดาว) — แสดงเฉพาะคำคม ไม่มีข้อมูลที่ทำงาน · สติกเกอร์จากเพื่อนแปะรอบการ์ด */
function QuotePopup({
  quote,
  rank,
  onClose,
  children,
}: {
  quote: ShopQuote;
  rank?: number;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const titles = quote.titles.filter((t) => t.status === 'active').sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
  const medal = rank !== undefined && rank <= 3 ? MEDALS[rank - 1] : null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm animate-fade-in" onClick={onClose}>
        {/* กรอบนอก (ไม่ตัดขอบ) ให้สติกเกอร์ยื่นออกนอกการ์ดได้ */}
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quote-popup-title"
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-md animate-scale-up"
        >
          <div className="relative max-h-[90vh] space-y-4 overflow-y-auto rounded-[36px] border border-slate-100 bg-white p-6 text-center sm:p-7">
            <button
              aria-label="ปิด"
              onClick={onClose}
              className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="relative mx-auto w-fit">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={quote.avatarUrl || DEFAULT_AVATAR}
                alt={quote.name}
                className="mx-auto h-32 w-32 rounded-3xl object-cover ring-4 ring-amber-100"
              />
              {medal && (
                <span
                  className={`absolute -right-3 -top-3 flex h-11 w-11 rotate-6 items-center justify-center rounded-full border-2 border-white text-[28px] ${medal.ring}`}
                  title={`ดาวเด่นอันดับ ${rank}`}
                  aria-hidden
                >
                  {medal.emoji}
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
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-extrabold ${medal.chip}`}>🏆 อันดับ {rank}</span>
                )}
                {quote.isMine && (
                  <span className="rounded-full border border-amber-300 bg-amber-400 px-2 py-0.5 text-xs font-extrabold text-amber-900">✨ ของฉัน</span>
                )}
              </div>
              <h2 id="quote-popup-title" className={`${cuteFont.className} text-2xl font-bold text-slate-900`}>
                {quote.name}
              </h2>
              {titles.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5">
                  {titles.map((t) => (
                    <span
                      key={t.id}
                      className={`max-w-full truncate rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        t.isFeatured ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white' : 'border border-violet-200 bg-violet-50 text-violet-700'
                      }`}
                    >
                      🏷️ {t.label}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* คำคม */}
            <div className="rounded-2xl border border-amber-200/60 bg-amber-50/80 p-5">
              <p className="text-3xl leading-none text-amber-400" aria-hidden>
                “
              </p>
              <p className="text-base font-bold italic leading-relaxed text-amber-950">{quote.quote}</p>
            </div>

            <div className="flex items-center justify-center gap-3">
              <span className="inline-flex items-center gap-1 text-sm font-extrabold text-amber-600">
                <Star className={`h-5 w-5 ${quote.totalStars > 0 ? 'fill-amber-400 text-amber-400' : 'text-amber-300'}`} />
                {quote.totalStars} <span className="font-semibold text-slate-400">ดาว</span>
              </span>
              {children}
            </div>
          </div>

          <StickerScatter key={quote.userId} stickers={quote.stickers} />
        </div>
      </div>
    </ModalPortal>
  );
}

/** การ์ดคำคม — หน้าตาเดียวกับการ์ดหน้าหนังสือรุ่น (รูปซ้ายเต็มความสูง, ป้ายรุ่น, ชื่อ, ฉายา, คำคม) */
function QuoteCard({
  quote,
  tint,
  rank,
  onOpen,
  children,
}: {
  quote: ShopQuote;
  tint: (typeof CARD_TINTS)[number];
  /** อันดับดาวเด่น — 1–3 ได้เหรียญ */
  rank?: number;
  /** กดการ์ด → เปิดป๊อปอัปคำคม */
  onOpen?: () => void;
  children?: React.ReactNode;
}) {
  const featured = quote.titles.find((t) => t.isFeatured && t.status === 'active');
  const look = quote.isMine ? MY_CARD_TINT : tint;
  const medal = rank !== undefined && rank <= 3 ? MEDALS[rank - 1] : null;
  return (
    <article
      onClick={onOpen}
      onKeyDown={(e) => {
        if (onOpen && (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
          e.preventDefault();
          onOpen();
        }
      }}
      role={onOpen ? 'button' : undefined}
      tabIndex={onOpen ? 0 : undefined}
      aria-label={onOpen ? `ดูคำคมของ ${quote.name}` : undefined}
      // isolate: เหรียญ/ข้อมูล (z-10, z-20) ในการ์ดอยู่ในชั้นของการ์ดเอง ไม่ลอยทับการ์ดแต้มที่ติดด้านบน (z-20)
      className={`group relative isolate flex flex-row items-stretch overflow-hidden rounded-2xl border border-white/80 bg-gradient-to-r transition-all duration-300 hover:-translate-y-0.5 ${
        onOpen ? 'cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-200' : ''
      } ${look.grad}`}
    >
      <div className="pointer-events-none absolute -bottom-6 -right-6 h-20 w-20 rounded-full bg-white/40 blur-xl" />

      {/* เหรียญดาวเด่น มุมขวาบน (ไม่บังรูป และไม่ชนปุ่มส่งดาวที่มุมขวาล่าง) */}
      {medal && (
        <span
          className={`absolute right-2.5 top-2.5 z-20 flex h-11 w-11 rotate-6 items-center justify-center rounded-full border-2 border-white text-[28px] ${medal.ring}`}
          title={`ดาวเด่นอันดับ ${rank}`}
          aria-hidden
        >
          {medal.emoji}
        </span>
      )}

      {/* รูปสี่เหลี่ยมด้านซ้าย ยืดเต็มความสูงการ์ด */}
      <div className="relative w-[96px] shrink-0 overflow-hidden rounded-l-2xl sm:w-[110px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={quote.avatarUrl || DEFAULT_AVATAR}
          alt={quote.name}
          className="h-full w-full object-cover object-top"
          style={{ minHeight: 150 }}
        />
      </div>

      {/* ข้อมูล · แถวล่างตรึงไว้ (จำนวนดาว + ปุ่ม) */}
      <div className={`relative z-10 flex min-w-0 flex-1 flex-col justify-center gap-1.5 pb-12 pl-4 pt-3.5 ${medal ? 'pr-14' : 'pr-4'}`}>
        <div className="flex flex-wrap items-center gap-1.5">
          {quote.generation && (
            <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-extrabold tracking-wider ${look.badge}`}>
              {quote.generation}
            </span>
          )}
          {medal && (
            <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-extrabold ${medal.chip}`}>🏆 อันดับ {rank}</span>
          )}
          {quote.isMine && (
            <span className="inline-block rounded-full border border-amber-300 bg-amber-400 px-2 py-0.5 text-xs font-extrabold text-amber-900">✨ ของฉัน</span>
          )}
        </div>

        <h3 className="truncate text-sm font-bold leading-snug text-slate-800 sm:text-base">{quote.name}</h3>

        {featured && (
          <span className="w-fit max-w-full truncate rounded-full bg-gradient-to-r from-purple-500 to-pink-500 px-2.5 py-0.5 text-xs font-bold text-white">
            🏷️ {featured.label}
          </span>
        )}

        <p className="line-clamp-2 text-xs italic leading-relaxed text-slate-600 sm:text-sm">&ldquo;{quote.quote}&rdquo;</p>

        {quote.stickers.length > 0 && (
          <span className="flex flex-wrap gap-1">
            {quote.stickers.map((s) => (
              <span key={s.id} className="inline-flex items-center rounded-full bg-white/70 pr-1.5" title={s.name}>
                <StickerFace sticker={s} size={20} />
                {s.count > 1 && <span className="text-xs font-bold text-slate-500">×{s.count}</span>}
              </span>
            ))}
          </span>
        )}

        <span className="absolute bottom-3.5 left-4 inline-flex items-center gap-1 text-xs font-extrabold text-amber-600">
          <Star className={`h-4 w-4 ${quote.totalStars > 0 ? 'fill-amber-400 text-amber-400' : 'text-amber-300'}`} />
          {quote.totalStars} <span className="font-semibold text-slate-400">ดาว</span>
        </span>
        <div className="absolute bottom-2.5 right-3">{children}</div>
      </div>
    </article>
  );
}

function EmptyQuotes() {
  return (
    <div className="rounded-[24px] border-2 border-dashed border-amber-300 bg-white/80 p-8 text-center">
      <p className="text-3xl">📖</p>
      <p className="mt-1 text-sm font-bold text-slate-700">ยังไม่มีคำคมในหนังสือรุ่น</p>
      <p className="mt-1 text-xs text-slate-400">เขียนคำคมของคุณในหนังสือรุ่นก่อน แล้วชวนเพื่อนมาให้ดาว</p>
      <Link href="/search" className={`${GAME_BTN} ${BTN.amber} mt-4 px-4 py-2 text-xs`}>
        ไปหน้าหนังสือรุ่น
      </Link>
    </div>
  );
}

/* ───────────────────────── ส่วนที่ 2 · ฉายาจากเพื่อน ───────────────────────── */

/** จุดนับเสียงเห็นด้วย ●●○ (ครบ 3 = ติดตัว เกินจากนั้นแสดงเป็นตัวเลข) */
function VoteDots({ count, needed }: { count: number; needed: number }) {
  return (
    <span className="inline-flex items-center gap-1" aria-label={`เห็นด้วย ${count} จาก ${needed}`}>
      {Array.from({ length: needed }).map((_, i) => (
        <span key={i} className={`h-2 w-2 rounded-full ${i < count ? 'bg-violet-500' : 'bg-slate-200'}`} />
      ))}
      {count > needed && <span className="text-xs font-bold text-violet-600">+{count - needed}</span>}
    </span>
  );
}

function StepBadge({ n, label, done }: { n: number; label: string; done: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${done ? 'text-emerald-600' : 'text-slate-400'}`}>
      <span
        className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${
          done ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-400'
        }`}
      >
        {done ? <Check className="h-3 w-3" /> : n}
      </span>
      {label}
    </span>
  );
}

function TitlesSection({ data, busy, run }: SectionProps) {
  const { prices, wallet } = data;
  const [friendId, setFriendId] = useState<number | null>(null);
  const [label, setLabel] = useState('');
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);
  const friend = data.quotes.find((q) => q.userId === friendId) ?? null;
  const me = data.quotes.find((q) => q.isMine) ?? null;
  const needed = prices.titleVotesToActivate;

  // ฉายาของเพื่อนที่ยังรอเสียง — ชวนช่วยกด (ไม่รวมที่ตัวเองตั้ง/เห็นด้วยแล้ว) ใกล้ครบขึ้นก่อน
  const waiting = useMemo(
    () =>
      data.quotes
        .filter((q) => !q.isMine)
        .flatMap((q) => q.titles.filter((t) => t.status === 'pending' && !t.createdByMe && !t.votedByMe).map((t) => ({ q, t })))
        .sort((a, b) => b.t.voteCount - a.t.voteCount)
        .slice(0, 8),
    [data.quotes]
  );

  function agree(titleId: number, titleLabel: string) {
    run(`agree-${titleId}`, '/api/shop/title', { action: 'agree', titleId }, (r) =>
      r.activated ? `ครบ ${needed} เสียง! "${titleLabel}" ติดตัวแล้ว 🎉` : `เห็นด้วยกับ "${titleLabel}" แล้ว`
    );
  }

  async function create() {
    if (!friend || !label.trim()) return;
    const res = await run('create-title', '/api/shop/title', { action: 'create', ownerId: friend.userId, label }, () =>
      `ตั้งฉายา "${label.trim()}" ให้ ${friend.name} แล้ว รอเพื่อนเห็นด้วยอีก ${needed} คน`
    );
    if (res) setLabel('');
  }

  const agreeButton = (t: ShopTitle) => (
    <button
      disabled={busy !== null || wallet.balance < prices.titleAgree}
      onClick={() => agree(t.id, t.label)}
      className={`${GAME_BTN} ${BTN.violet} px-3 py-1 text-xs`}
    >
      {busy === `agree-${t.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : '👍'} เห็นด้วย · {prices.titleAgree}
    </button>
  );

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
      <div className="space-y-5">
        {/* ตั้งฉายาให้เพื่อน */}
        <section className={`${MODE.titles.card} space-y-4 p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className={`${cuteFont.className} text-lg font-bold text-slate-900`}>🏷️ ตั้งฉายาให้เพื่อน</h2>
            <div className="flex flex-wrap items-center gap-3">
              <StepBadge n={1} label="เลือกเพื่อน" done={Boolean(friend)} />
              <StepBadge n={2} label="ตั้งฉายา" done={Boolean(friend && label.trim())} />
              <StepBadge n={3} label={`เพื่อนเห็นด้วย ${needed} คน`} done={false} />
            </div>
          </div>
          <FriendPicker quotes={data.quotes} selectedId={friendId} onSelect={setFriendId} />

          {friend ? (
            <div className="space-y-3 rounded-2xl bg-white p-4 ring-2 ring-violet-100 animate-fade-in">
              <div className="flex items-center gap-2.5">
                <Avatar src={friend.avatarUrl} name={friend.name} size={32} />
                <p className="text-sm font-bold text-slate-800">ฉายาของ {friend.name}</p>
              </div>
              {friend.titles.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">ยังไม่มีใครตั้งฉายาให้ {friend.name} เป็นคนแรกเลย ✨</p>
              ) : (
                <ul className="space-y-1.5">
                  {friend.titles.map((t) => (
                    <TitleRow key={t.id} title={t} needed={needed}>
                      {t.createdByMe ? (
                        <span className="text-xs font-semibold text-slate-400">คุณตั้ง</span>
                      ) : t.votedByMe ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-violet-500">
                          <Check className="h-3 w-3" /> เห็นด้วยแล้ว
                        </span>
                      ) : (
                        agreeButton(t)
                      )}
                    </TitleRow>
                  ))}
                </ul>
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
                  placeholder="หรือพิมพ์ฉายาเอง (ไม่เกิน 30 ตัว)"
                  className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-violet-300 focus:outline-none focus:ring-2 focus:ring-violet-100"
                />
                <button
                  onClick={create}
                  disabled={!label.trim() || busy !== null || wallet.balance < prices.titleCreate}
                  className={`${GAME_BTN} ${BTN.violet} shrink-0 px-4 py-2 text-xs`}
                >
                  {busy === 'create-title' ? <Loader2 className="h-4 w-4 animate-spin" /> : `ตั้งฉายา · ${prices.titleCreate}`}
                </button>
              </div>
              {label.trim() && (
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  ตัวอย่างบนการ์ด:
                  <span className="rounded-full bg-gradient-to-r from-violet-500 to-pink-500 px-2.5 py-0.5 font-bold text-white">🏷️ {label.trim()}</span>
                </p>
              )}
              {wallet.balance < prices.titleCreate && <NotEnough need={prices.titleCreate} have={wallet.balance} />}
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed border-violet-200 bg-white/70 py-4 text-center text-xs text-slate-500">
              👆 เลือกเพื่อนด้านบนก่อน แล้วค่อยตั้งฉายา
            </p>
          )}
        </section>

        {/* ฉายาที่รอเสียง */}
        <section className={`${MODE.titles.card} p-5`}>
          <h2 className={`${cuteFont.className} text-lg font-bold text-slate-900`}>🤝 ช่วยเพื่อนให้ฉายาติดตัว</h2>
          <p className="text-xs text-slate-500">ฉายาที่ใกล้ครบขึ้นก่อน กดเห็นด้วย {prices.titleAgree} แต้ม</p>
          {waiting.length === 0 ? (
            <p className="mt-3 rounded-2xl bg-slate-50 py-6 text-center text-xs text-slate-400">ตอนนี้ไม่มีฉายาที่รอเสียงจากคุณ</p>
          ) : (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {waiting.map(({ q, t }) => (
                <li key={t.id} className="flex flex-col gap-2 rounded-2xl bg-violet-50/70 p-3 ring-2 ring-violet-100">
                  <div className="flex items-center gap-2">
                    <Avatar src={q.avatarUrl} name={q.name} size={28} />
                    <span className="min-w-0 truncate text-xs font-semibold text-slate-500">ฉายาของ {q.name}</span>
                  </div>
                  <p className="truncate text-sm font-extrabold text-slate-800">🏷️ {t.label}</p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                      <VoteDots count={t.voteCount} needed={needed} /> ขาดอีก {Math.max(0, needed - t.voteCount)}
                    </span>
                    {agreeButton(t)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* ฉายาของฉัน */}
      <aside className="space-y-4 xl:sticky xl:top-32">
        <section className="rounded-[28px] border-2 border-violet-200 bg-gradient-to-br from-violet-50 via-white to-pink-50/60 p-4">
          <h3 className={`${cuteFont.className} flex items-center gap-1.5 text-base font-bold text-violet-800`}>
            <Sparkles className="h-4 w-4" /> ฉายาของฉัน
          </h3>
          {!me ? (
            <p className="mt-2 text-xs text-slate-500">
              เขียนคำคมในหนังสือรุ่นก่อน เพื่อนถึงจะตั้งฉายาให้ได้{' '}
              <Link href="/search" className="font-bold text-indigo-600">
                ไปหนังสือรุ่น
              </Link>
            </p>
          ) : me.titles.length === 0 ? (
            <div className="mt-3 rounded-2xl bg-white/80 py-5 text-center">
              <p className="text-2xl">🏷️</p>
              <p className="text-xs text-slate-500">ยังไม่มีใครตั้งฉายาให้คุณ</p>
            </div>
          ) : (
            <ul className="mt-3 space-y-2">
              {me.titles.map((t) => (
                <li key={t.id} className={`rounded-2xl bg-white p-3 ring-1 ${t.isFeatured ? 'ring-violet-400' : 'ring-violet-100'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-800">🏷️ {t.label}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
                        <VoteDots count={t.voteCount} needed={needed} />
                        {t.status === 'active' ? 'ติดตัวแล้ว' : 'รอเสียง'} · ตั้งโดย {t.createdByName ?? 'ผู้ใช้ที่ลบบัญชีแล้ว'}
                      </p>
                    </div>
                    {t.status === 'active' && (
                      <button
                        disabled={busy !== null}
                        onClick={() =>
                          run(`feature-${t.id}`, '/api/shop/title', { action: 'feature', titleId: t.isFeatured ? null : t.id }, () =>
                            t.isFeatured ? 'เลิกโชว์ฉายาแล้ว' : `โชว์ "${t.label}" เป็นฉายาหลักแล้ว`
                          )
                        }
                        className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold cursor-pointer ${
                          t.isFeatured ? 'bg-gradient-to-r from-violet-500 to-pink-500 text-white' : 'bg-violet-50 text-violet-700 hover:bg-violet-100'
                        }`}
                      >
                        {t.isFeatured ? '★ ฉายาหลัก' : 'ตั้งเป็นฉายาหลัก'}
                      </button>
                    )}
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
                        className="rounded-full bg-rose-600 px-2.5 py-0.5 font-bold text-white disabled:opacity-40 cursor-pointer"
                      >
                        ลบ
                      </button>
                      <button onClick={() => setConfirmRemoveId(null)} className="font-semibold text-slate-500 cursor-pointer">
                        ยกเลิก
                      </button>
                      {wallet.balance < t.value && <span className="w-full text-rose-500">แต้มไม่พอ (มี {wallet.balance})</span>}
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmRemoveId(t.id)}
                      className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" /> ไม่ชอบ? ลบออก ({t.value} แต้ม)
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}

function TitleRow({ title, needed, children }: { title: ShopTitle; needed: number; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-slate-50/80 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-slate-800">🏷️ {title.label}</p>
        <p className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-slate-400">
          <VoteDots count={title.voteCount} needed={needed} />
          {title.status === 'active' ? (
            <span className="text-emerald-600">ติดตัวแล้ว · {title.voteCount} เสียง</span>
          ) : (
            `ขาดอีก ${Math.max(0, needed - title.voteCount)} เสียง`
          )}
        </p>
      </div>
      <div className="shrink-0">{children}</div>
    </li>
  );
}

/* ───────────────────────── ส่วนที่ 3 · ตู้สุ่มสติกเกอร์ ───────────────────────── */

/** รอแบบ promise (ใช้จัดจังหวะแอนิเมชันตู้กาชา) */
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function StickersSection({ data, busy, run }: SectionProps) {
  const { prices, wallet, odds } = data;
  const [result, setResult] = useState<{ sticker: ShopSticker; isDuplicate: boolean } | null>(null);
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
  const owned = data.album.filter((s) => s.quantity > 0);
  const collected = data.album.filter((s) => s.collected).length;
  const activeCount = data.album.filter((s) => s.active).length;
  const friend = data.quotes.find((q) => q.userId === friendId) ?? null;
  const chosen = owned.find((s) => s.id === stickerId) ?? null;
  const animating = phase === 'spinning' || phase === 'dropping' || phase === 'opening';
  const canDraw = busy === null && !animating && wallet.balance >= prices.stickerDraw && activeCount > 0;

  /** หมุนตู้: คันโยกหมุนอย่างน้อย 1.2 วิ → แคปซูลหล่น → แตก → เผยผล (ไม่บอกผลในข้อความแจ้งผลก่อน ให้ลุ้นที่ตู้) */
  async function draw() {
    if (!canDraw) return;
    setShowReveal(false);
    setResult(null);
    setDropRarity(null);
    setPhase('spinning');
    const started = Date.now();
    // โหลดข้อมูลใหม่ (อัลบั้ม/แต้ม) หลังแคปซูลเปิด ≈ หมุน 1.2 วิ + หล่น 0.75 + เปิด 0.45
    const res = await run('draw', '/api/shop/sticker', { action: 'draw' }, () => '', { refreshDelayMs: 2400 });
    if (!res) {
      setPhase('idle');
      return;
    }
    await wait(Math.max(0, 1200 - (Date.now() - started)));
    setDropRarity(res.sticker.rarity);
    setPhase('dropping');
    await wait(750);
    setPhase('opening');
    await wait(450);
    setResult({ sticker: res.sticker, isDuplicate: res.isDuplicate });
    setRevealKey((k) => k + 1);
    setPhase('reveal');
    setShowReveal(true);
    if (!res.isDuplicate) setFreshIds((prev) => new Set(prev).add(res.sticker.id));
    if (res.sticker.rarity === 'legendary') setConfettiKey(Date.now());
  }

  async function stick() {
    if (!chosen || !friend) return;
    const res = await run('stick', '/api/shop/sticker', { action: 'stick', stickerId: chosen.id, toUserId: friend.userId }, () => ({
      message: `แปะ ${chosen.name} บนคำคมของ ${friend.name} แล้ว! ดูได้ใต้คำคมในหนังสือรุ่น และการ์ดในโหมด ⭐ ส่งดาว`,
      link: { href: `/search?user=${friend.userId}`, label: `ดูคำคมของ ${friend.name} ในหนังสือรุ่น` },
    }));
    if (res && chosen.quantity <= 1) setStickerId(null);
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[380px_minmax(0,1fr)] xl:items-start">
      {confettiKey !== null && <Confetti key={confettiKey} onDone={endConfetti} />}
      {/* ตู้กาชา */}
      <section className="space-y-4 rounded-[28px] border-2 border-pink-200 bg-gradient-to-b from-pink-50 via-white to-sky-50/60 p-5 text-center xl:sticky xl:top-32">
        <div>
          <h2 className={`${cuteFont.className} text-xl font-bold text-pink-600`}>🎰 ตู้กาชาสติกเกอร์</h2>
          <p className="text-xs text-slate-500">
            {phase === 'spinning'
              ? 'กำลังหมุน… ลุ้นๆ!'
              : phase === 'dropping'
                ? 'แคปซูลหล่นออกมาแล้ว!'
                : phase === 'opening'
                  ? 'เปิดแคปซูล…'
                  : 'หมุนคันโยกหรือกดปุ่มด้านล่างเพื่อลุ้น'}
          </p>
        </div>

        <GachaMachine phase={phase} dropRarity={dropRarity} canDraw={canDraw} price={prices.stickerDraw} onDraw={draw} />

        {/* ผลสุ่ม: ป๊อปอัปกลางจอ (พลุตำนานอยู่ชั้นบนกว่า) */}
        {showReveal && result && (
          <GachaRevealDialog
            key={revealKey}
            sticker={result.sticker}
            isDuplicate={result.isDuplicate}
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
            <span key={r} className={`rounded-full px-2.5 py-1 ${RARITY_STYLE[r].badge}`}>
              {RARITY_STYLE[r].label} {odds[r]}%
            </span>
          ))}
        </div>
        <button onClick={draw} disabled={!canDraw} className={`${GAME_BTN} ${BTN.pink} w-full py-3 text-base`}>
          {animating ? '🌀 กำลังหมุน…' : result ? `🎰 หมุนอีกรอบ! · 🪙${prices.stickerDraw}` : `🎰 หมุนตู้เลย! · 🪙${prices.stickerDraw}`}
        </button>
        {activeCount === 0 ? (
          <p className="text-xs text-slate-400">ตู้ยังไม่มีสติกเกอร์ รอแอดมินเติม</p>
        ) : wallet.balance < prices.stickerDraw ? (
          <NotEnough need={prices.stickerDraw} have={wallet.balance} />
        ) : (
          <p className="text-xs text-slate-400">ได้ซ้ำคืน {prices.stickerDuplicateRefund} แต้ม ไม่เสียเปล่า</p>
        )}
      </section>

      <div className="space-y-5">
        {/* อัลบั้ม */}
        <section className={`${MODE.stickers.card} p-5`}>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className={`${cuteFont.className} text-lg font-bold text-slate-900`}>📒 อัลบั้มสติกเกอร์</h2>
              <p className="text-xs text-slate-500">
                สะสมแล้ว {collected} / {data.album.length} แบบ
                {collected === data.album.length && data.album.length > 0 && ' · ครบอัลบั้มแล้ว 🏆'}
              </p>
            </div>
            <div className="h-3 w-36 overflow-hidden rounded-full border-2 border-pink-100 bg-pink-50">
              <div
                className="h-full rounded-full bg-gradient-to-r from-pink-400 to-amber-300 transition-all"
                style={{ width: `${data.album.length ? (collected / data.album.length) * 100 : 0}%` }}
              />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2.5 sm:grid-cols-5 lg:grid-cols-6">
            {data.album.map((s) => (
              <div
                key={s.id}
                className={`relative flex flex-col items-center gap-1 rounded-2xl border-2 p-2.5 text-center transition-transform hover:-translate-y-1 hover:rotate-1 ${
                  s.collected ? RARITY_STYLE[s.rarity].frame : 'border-dashed border-slate-200 bg-slate-50'
                } ${freshIds.has(s.id) ? 'animate-shop-pop' : ''}`}
                title={s.collected ? s.name : 'ยังไม่ได้สะสม'}
              >
                <span className={s.collected ? '' : 'opacity-20 grayscale'}>
                  <StickerFace sticker={s} size={44} />
                </span>
                <span className="w-full truncate text-xs font-bold text-slate-600">{s.collected ? s.name : '???'}</span>
                <span className={`rounded-full px-1.5 text-xs font-bold ${RARITY_STYLE[s.rarity].badge}`}>{RARITY_STYLE[s.rarity].label}</span>
                {freshIds.has(s.id) ? (
                  <span className="absolute -right-1 -top-1 rounded-full bg-rose-500 px-1.5 text-xs font-extrabold text-white">ใหม่!</span>
                ) : (
                  s.quantity > 0 && (
                    <span className="absolute -right-1 -top-1 rounded-full bg-pink-500 px-1.5 text-xs font-extrabold text-white">
                      ×{s.quantity}
                    </span>
                  )
                )}
                {!s.active && <Lock className="absolute left-1.5 top-1.5 h-3 w-3 text-slate-300" aria-label="เลิกจำหน่ายแล้ว" />}
              </div>
            ))}
          </div>
        </section>

        {/* แปะบนคำคม */}
        <section className={`${MODE.stickers.card} space-y-4 p-5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className={`${cuteFont.className} text-lg font-bold text-slate-900`}>✨ แปะสติกเกอร์บนคำคมเพื่อน</h2>
              <p className="text-xs text-slate-500">ไม่เสียแต้ม ใช้สติกเกอร์ 1 ชิ้น · คอมเมนต์ในหน้าฟีดด้วยสติกเกอร์ได้ด้วย</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <StepBadge n={1} label="เลือกสติกเกอร์" done={Boolean(chosen)} />
              <StepBadge n={2} label="เลือกเพื่อน" done={Boolean(friend)} />
            </div>
          </div>
          {owned.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 py-6 text-center">
              <p className="text-2xl">🎁</p>
              <p className="text-xs text-slate-400">ยังไม่มีสติกเกอร์ในมือ ลองหมุนตู้ก่อน</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {owned.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setStickerId(s.id)}
                    className={`flex items-center gap-1.5 rounded-2xl border-2 px-2.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                      stickerId === s.id
                        ? 'border-pink-400 bg-pink-50 text-pink-700 '
                        : 'border-slate-200 bg-white text-slate-600 hover:-translate-y-0.5 hover:border-pink-200'
                    }`}
                  >
                    <StickerFace sticker={s} size={24} /> {s.name}
                    <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-500">×{s.quantity}</span>
                  </button>
                ))}
              </div>
              <FriendPicker quotes={data.quotes} selectedId={friendId} onSelect={setFriendId} accent="pink" />
              <button
                onClick={stick}
                disabled={!chosen || !friend || busy !== null}
                className={`${GAME_BTN} ${BTN.pink} w-full py-2.5 text-sm`}
              >
                {chosen && <StickerFace sticker={chosen} size={22} />}
                {chosen && friend ? `แปะให้ ${friend.name}` : 'เลือกสติกเกอร์และเพื่อนก่อน'}
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

