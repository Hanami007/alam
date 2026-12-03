'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, Coins, Crown, Info, Loader2, Lock, RefreshCw, Sparkles, Star, Trash2, Wand2 } from 'lucide-react';
import { notifyPointsUpdated } from '@/lib/events';
import { ContentWarningModal, toContentWarning, type ContentWarning } from '@/components/ui/content-warning-modal';
import { RARITY_STYLE, type ShopOverview, type ShopQuote, type ShopSticker, type ShopTitle } from '../types';
import { Avatar, FriendPicker, RulesDialog, StickerFace } from './shop-parts';

type Tab = 'stars' | 'titles' | 'stickers';
type Toast = { message: string; tone: 'success' | 'error' } | null;

/** เลเวลคิดจากแต้มสะสม (ตรงกับแถบเมนูและโปรไฟล์: 20 แต้มต่อเลเวล) */
const POINTS_PER_LEVEL = 20;

/** สีพาสเทลของการ์ดคำคม (ธีมเดียวกับหน้าหนังสือรุ่น) */
const CARD_TINTS = [
  'from-rose-50 via-pink-50/60 to-white',
  'from-sky-50 via-blue-50/60 to-white',
  'from-violet-50 via-purple-50/60 to-white',
  'from-emerald-50 via-teal-50/60 to-white',
  'from-amber-50 via-yellow-50/60 to-white',
  'from-indigo-50 via-blue-50/60 to-white',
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
  const [tab, setTab] = useState<Tab>('stars');
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [contentWarning, setContentWarning] = useState<ContentWarning | null>(null);
  const [showRules, setShowRules] = useState(false);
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

  function showToast(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    setTimeout(() => setToast((t) => (t?.message === message ? null : t)), 3500);
  }

  /** ยิงคำสั่งซื้อ → แจ้งผล → โหลดข้อมูลใหม่ (แต้ม/ดาว/ฉายาเปลี่ยนพร้อมกันหลายจุด) */
  async function run(key: string, url: string, body: unknown, success: (d: any) => string) {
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
      showToast(success(res));
      const fresh = await load();
      if (fresh && fresh.wallet.balance !== before) setDelta({ key: Date.now(), value: fresh.wallet.balance - before });
      // แจ้งแถบเมนู/โปรไฟล์ให้ดึงแต้มใหม่ (ค่า 0 = แค่รีเฟรช ไม่เด้งแอนิเมชัน +แต้ม)
      notifyPointsUpdated(0);
      return res;
    } finally {
      setBusy(null);
    }
  }

  if (loadError && !data) {
    return (
      <div className="mx-auto max-w-lg rounded-[28px] border border-rose-200 bg-rose-50 p-6 text-center">
        <p className="text-sm font-bold text-rose-700">{loadError}</p>
        <button onClick={load} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-rose-600 shadow-xs cursor-pointer">
          <RefreshCw className="h-3.5 w-3.5" /> ลองใหม่
        </button>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-44 rounded-[28px] bg-indigo-100/60" />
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

  const tabs: { id: Tab; emoji: string; label: string; desc: string; price: string; active: string; idle: string }[] = [
    {
      id: 'stars',
      emoji: '⭐',
      label: 'ดาวให้คำคม',
      desc: 'ชอบคำคมไหน ส่งดาวให้เลย',
      price: `${prices.star} แต้ม`,
      active: 'from-amber-400 to-orange-400 text-white shadow-lg shadow-amber-200/60',
      idle: 'hover:border-amber-200 hover:bg-amber-50/60',
    },
    {
      id: 'titles',
      emoji: '🏷️',
      label: 'ฉายาจากเพื่อน',
      desc: 'ตั้งฉายาขำๆ ให้เพื่อนร่วมรุ่น',
      price: `${prices.titleCreate} / ${prices.titleAgree} แต้ม`,
      active: 'from-purple-500 to-fuchsia-500 text-white shadow-lg shadow-purple-200/60',
      idle: 'hover:border-purple-200 hover:bg-purple-50/60',
    },
    {
      id: 'stickers',
      emoji: '🎁',
      label: 'ตู้สุ่มสติกเกอร์',
      desc: 'ลุ้นของหายาก สะสมให้ครบอัลบั้ม',
      price: `${prices.stickerDraw} แต้ม`,
      active: 'from-pink-500 to-rose-500 text-white shadow-lg shadow-pink-200/60',
      idle: 'hover:border-pink-200 hover:bg-pink-50/60',
    },
  ];

  const rules: Record<Tab, string[]> = {
    stars: [
      `ให้ดาว 1 ดวง = ${prices.star} แต้ม`,
      'คำคมเดียวกันให้ได้วันละ 1 ดวง',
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
      'ได้สติกเกอร์แล้วเป็นของคุณถาวร ใช้ได้ไม่จำกัด',
      `ได้ซ้ำคืน ${prices.stickerDuplicateRefund} แต้ม`,
      'คอมเมนต์ในฟีดด้วยสติกเกอร์ได้ไม่จำกัด ไม่เสียแต้ม',
      'แปะบนคำคม: สติกเกอร์แต่ละแบบแปะได้ที่คำคมของเพื่อนคนเดียว',
    ],
  };

  return (
    <div className="animate-slide-up space-y-5">
      {/* ───── กระเป๋าแต้ม ───── */}
      <section className="gradient-primary relative overflow-hidden rounded-[28px] p-5 text-white shadow-hero sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute right-40 -bottom-16 h-40 w-40 rounded-full bg-white/5" />
        <span className="pointer-events-none absolute right-6 top-5 text-3xl opacity-25 animate-shop-bob" aria-hidden>✨</span>

        <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-center">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-bold text-white/80">
              <Coins className="h-4 w-4" /> ละลายแต้ม
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">ใช้แต้มเติมความทรงจำในหนังสือรุ่น</h1>
            <p className="mt-1 text-sm text-white/75">ให้ดาวคำคมที่ชอบ ตั้งฉายาให้เพื่อน และสุ่มสติกเกอร์ไปแปะ</p>
            <div className="mt-4 flex flex-wrap gap-1.5 text-[11px] font-semibold">
              <span className="rounded-full bg-white/15 px-2.5 py-1">👍 ถูกใจโพสต์ +1</span>
              <span className="rounded-full bg-white/15 px-2.5 py-1">💬 คอมเมนต์แรก +1</span>
              <span className="rounded-full bg-white/15 px-2.5 py-1">🗳️ โหวตโพล +3–10</span>
              <span className="rounded-full bg-white/15 px-2.5 py-1">⭐ คำคมได้ดาว +{prices.starReward}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/feed" className="rounded-full bg-white px-3.5 py-1.5 text-xs font-extrabold text-indigo-700 shadow-xs hover:bg-indigo-50">
                ไปเก็บแต้มที่ฟีด →
              </Link>
              <button
                onClick={() => setShowRules(true)}
                className="inline-flex items-center gap-1 rounded-full border border-white/50 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-white/15 cursor-pointer"
              >
                <Info className="h-3.5 w-3.5" /> กติกาเพิ่มเติม
              </button>
            </div>
          </div>

          {/* การ์ดกระเป๋า */}
          <div className="rounded-[24px] bg-white/15 p-4 ring-1 ring-white/25 backdrop-blur-sm">
            <div className="flex items-center gap-3">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-orange-400 text-3xl shadow-md animate-shop-bob" aria-hidden>
                🪙
              </span>
              <div className="relative min-w-0">
                <p className="text-[11px] font-semibold text-white/75">แต้มคงเหลือ</p>
                <p key={wallet.balance} className="text-4xl font-black tabular-nums leading-none animate-shop-pop">
                  {wallet.balance}
                </p>
                {delta && (
                  <span
                    key={delta.key}
                    className={`absolute -right-12 top-3 rounded-full px-2 py-0.5 text-xs font-extrabold animate-shop-float ${
                      delta.value < 0 ? 'bg-rose-500 text-white' : 'bg-emerald-400 text-emerald-950'
                    }`}
                  >
                    {delta.value > 0 ? `+${delta.value}` : delta.value}
                  </span>
                )}
              </div>
            </div>
            <div className="mt-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-white/80">
                <span>Lv {level} · แต้มสะสม {wallet.lifetime}</span>
                <span>อีก {POINTS_PER_LEVEL - (wallet.lifetime % POINTS_PER_LEVEL)} แต้มถึง Lv {level + 1}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/20">
                <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-yellow-200" style={{ width: `${levelPct}%` }} />
              </div>
              <p className="mt-1 text-[10px] text-white/60">ใช้แต้มแล้วเลเวลไม่ลด</p>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
              {[
                { emoji: '⭐', n: Math.floor(wallet.balance / prices.star), unit: 'ดาว' },
                { emoji: '🏷️', n: Math.floor(wallet.balance / prices.titleCreate), unit: 'ฉายา' },
                { emoji: '🎁', n: Math.floor(wallet.balance / prices.stickerDraw), unit: 'ครั้ง' },
              ].map((x) => (
                <div key={x.unit} className="rounded-xl bg-white/10 px-1 py-1.5">
                  <p className="text-[10px] text-white/70">ซื้อได้</p>
                  <p className="text-sm font-extrabold tabular-nums">
                    {x.emoji} {x.n} <span className="text-[10px] font-semibold text-white/70">{x.unit}</span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ───── เลือกส่วน ───── */}
      <nav className="grid grid-cols-3 gap-2 sm:gap-3" aria-label="ส่วนของละลายแต้ม">
        {tabs.map((t) => {
          const on = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-current={on ? 'page' : undefined}
              className={`group flex flex-col items-center gap-1 rounded-[22px] border p-3 text-center transition-all cursor-pointer sm:flex-row sm:items-center sm:gap-3 sm:p-4 sm:text-left ${
                on ? `border-transparent bg-gradient-to-br ${t.active}` : `border-slate-200/80 bg-white text-slate-700 shadow-xs ${t.idle}`
              }`}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-xl transition-transform group-hover:scale-110 sm:h-12 sm:w-12 sm:text-2xl ${
                  on ? 'bg-white/25' : 'bg-slate-50'
                }`}
                aria-hidden
              >
                {t.emoji}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-extrabold sm:text-sm">{t.label}</span>
                <span className={`hidden text-[11px] sm:block ${on ? 'text-white/85' : 'text-slate-400'}`}>{t.desc}</span>
                <span
                  className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    on ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {t.price}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      {tab === 'stars' && <StarsSection data={data} busy={busy} run={run} />}
      {tab === 'titles' && <TitlesSection data={data} busy={busy} run={run} />}
      {tab === 'stickers' && <StickersSection data={data} busy={busy} run={run} />}

      {toast && (
        <div
          role="status"
          className={`fixed inset-x-3 bottom-24 z-[70] mx-auto flex max-w-sm items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold shadow-lg animate-shop-pop lg:bottom-6 ${
            toast.tone === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span aria-hidden>{toast.tone === 'success' ? '🎉' : '⚠️'}</span>
          {toast.message}
        </div>
      )}
      {showRules && (
        <RulesDialog
          onClose={() => setShowRules(false)}
          sections={[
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

type RunFn = (key: string, url: string, body: unknown, success: (d: any) => string) => Promise<any>;
interface SectionProps {
  data: ShopOverview;
  busy: string | null;
  run: RunFn;
}

/** แจ้งแต้มไม่พอ พร้อมทางไปเก็บแต้ม */
function NotEnough({ need, have }: { need: number; have: number }) {
  return (
    <p className="text-[11px] text-rose-500">
      แต้มไม่พอ ขาดอีก {need - have} แต้ม ·{' '}
      <Link href="/feed" className="font-bold underline underline-offset-2">
        ไปเก็บแต้ม
      </Link>
    </p>
  );
}

/* ───────────────────────── ส่วนที่ 1 · ดาวให้คำคม ───────────────────────── */

function StarsSection({ data, busy, run }: SectionProps) {
  const { prices, wallet } = data;
  const canAfford = wallet.balance >= prices.star;
  const [filter, setFilter] = useState<'all' | 'available'>('all');
  const [justStarred, setJustStarred] = useState<number | null>(null);

  const quotes = filter === 'available' ? data.quotes.filter((q) => !q.isMine && !q.starredToday) : data.quotes;
  const availableCount = data.quotes.filter((q) => !q.isMine && !q.starredToday).length;

  async function giveStar(q: ShopQuote) {
    const res = await run(`star-${q.userId}`, '/api/shop/star', { receiverId: q.userId }, () => `ให้ดาวกับคำคมของ ${q.name} แล้ว ⭐`);
    if (res) setJustStarred(q.userId);
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-extrabold text-slate-800">
            คำคมในหนังสือรุ่น <span className="font-semibold text-slate-400">· วันนี้ให้ดาวได้อีก {availableCount} คำคม</span>
          </p>
          <div className="inline-flex rounded-full border border-slate-200 bg-white p-0.5 shadow-xs" role="group" aria-label="กรองคำคม">
            {(
              [
                { id: 'all', label: 'ทั้งหมด' },
                { id: 'available', label: '⭐ ให้ดาวได้วันนี้' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                aria-pressed={filter === f.id}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  filter === f.id ? 'bg-amber-400 text-white shadow-xs' : 'text-slate-500 hover:text-amber-600'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {data.quotes.length === 0 ? (
          <EmptyQuotes />
        ) : quotes.length === 0 ? (
          <div className="rounded-[24px] border border-dashed border-amber-200 bg-amber-50/50 p-8 text-center">
            <p className="text-3xl">🌟</p>
            <p className="mt-1 text-sm font-bold text-slate-700">วันนี้ให้ดาวครบทุกคำคมแล้ว</p>
            <p className="text-xs text-slate-500">พรุ่งนี้กลับมาให้ดาวได้อีก</p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {quotes.map((q, i) => (
              <QuoteCard key={q.userId} quote={q} tint={CARD_TINTS[i % CARD_TINTS.length]}>
                {q.isMine ? (
                  <span className="text-[11px] font-semibold text-slate-400">คำคมของคุณ</span>
                ) : q.starredToday ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-700 ${
                      justStarred === q.userId ? 'animate-shop-pop' : ''
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" /> ให้ดาววันนี้แล้ว
                  </span>
                ) : (
                  <button
                    disabled={!canAfford || busy !== null}
                    onClick={() => giveStar(q)}
                    title={canAfford ? `ให้ดาวคำคมนี้ (${prices.star} แต้ม)` : `แต้มไม่พอ ต้องใช้ ${prices.star} แต้ม`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 px-4 py-1.5 text-xs font-extrabold text-white shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0 cursor-pointer"
                  >
                    {busy === `star-${q.userId}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Star className="h-3.5 w-3.5 fill-white" />}
                    ให้ดาว · {prices.star}
                  </button>
                )}
              </QuoteCard>
            ))}
          </div>
        )}
        {!canAfford && <NotEnough need={prices.star} have={wallet.balance} />}
      </div>

      <aside className="xl:sticky xl:top-4">
        <Leaderboard ranking={data.ranking} />
      </aside>
    </div>
  );
}

/** ดาวเด่นประจำ CS — แท่นรับรางวัล 3 อันดับแรก แล้วตามด้วยรายชื่อ */
function Leaderboard({ ranking }: { ranking: ShopOverview['ranking'] }) {
  const podium = [ranking[1], ranking[0], ranking[2]];
  const heights = ['h-14', 'h-20', 'h-10'];
  const medals = ['🥈', '🥇', '🥉'];
  return (
    <section className="rounded-[24px] border border-amber-200 bg-gradient-to-b from-amber-50 via-white to-white p-4 shadow-xs">
      <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-amber-800">
        <Crown className="h-4 w-4" /> ดาวเด่นประจำ CS
      </h3>
      <p className="text-[11px] text-amber-700/70">ทั้งสาขา นับดาวที่คำคมได้รับตลอดกาล</p>
      {ranking.length === 0 ? (
        <div className="mt-3 rounded-2xl bg-white/80 py-6 text-center">
          <p className="text-2xl">🏆</p>
          <p className="text-xs text-slate-400">ยังไม่มีใครได้ดาว ให้ดาวคนแรกเลย</p>
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-3 items-end gap-2">
            {podium.map((r, i) =>
              r ? (
                <div key={r.userId} className="flex min-w-0 flex-col items-center gap-1 text-center">
                  <span className="text-lg leading-none">{medals[i]}</span>
                  <Avatar src={r.avatarUrl} name={r.name} size={i === 1 ? 48 : 40} />
                  <span className="w-full truncate text-[11px] font-bold text-slate-700">{r.name}</span>
                  <span className="text-[11px] font-extrabold tabular-nums text-amber-600">★ {r.stars}</span>
                  <div
                    className={`w-full rounded-t-xl ${heights[i]} ${
                      i === 1 ? 'bg-gradient-to-t from-amber-300 to-yellow-200' : 'bg-gradient-to-t from-amber-100 to-amber-50'
                    }`}
                  />
                </div>
              ) : (
                <div key={`empty-${i}`} />
              )
            )}
          </div>
          {ranking.length > 3 && (
            <ol className="mt-3 space-y-1.5">
              {ranking.slice(3).map((r) => (
                <li key={r.userId} className="flex items-center gap-2.5 rounded-xl bg-white/80 px-2.5 py-1.5 ring-1 ring-amber-100/60">
                  <span className="w-5 text-center text-xs font-black text-slate-300">{r.rank}</span>
                  <Avatar src={r.avatarUrl} name={r.name} size={26} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-slate-700">{r.name}</span>
                    <span className="block truncate text-[10px] text-slate-400">{r.generation ?? ''}</span>
                  </span>
                  <span className="text-xs font-extrabold tabular-nums text-amber-600">★ {r.stars}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

function QuoteCard({ quote, tint, children }: { quote: ShopQuote; tint: string; children?: React.ReactNode }) {
  const featured = quote.titles.find((t) => t.isFeatured && t.status === 'active');
  return (
    <article
      className={`flex flex-col gap-3 rounded-[24px] border bg-gradient-to-br p-4 shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md ${tint} ${
        quote.isMine ? 'border-amber-300' : 'border-white'
      }`}
    >
      <div className="flex items-center gap-3">
        <Avatar src={quote.avatarUrl} name={quote.name} size={42} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold text-slate-800">
            {quote.name} {quote.isMine && <span className="text-[11px] font-bold text-amber-600">✨ ของฉัน</span>}
          </p>
          <p className="truncate text-[11px] text-slate-400">{quote.generation ?? 'ไม่ระบุรุ่น'}</p>
        </div>
        {featured && (
          <span className="max-w-[45%] truncate rounded-full bg-gradient-to-r from-purple-500 to-pink-500 px-2.5 py-1 text-[11px] font-bold text-white shadow-xs">
            🏷️ {featured.label}
          </span>
        )}
      </div>
      <blockquote className="relative flex-1 rounded-2xl bg-white/80 px-4 py-3 text-sm italic leading-relaxed text-slate-700 shadow-2xs">
        <span className="absolute -top-2 left-2 text-3xl not-italic leading-none text-indigo-200" aria-hidden>
          “
        </span>
        {quote.quote}
        {quote.stickers.length > 0 && (
          <span className="mt-2 flex flex-wrap gap-1 not-italic">
            {quote.stickers.map((s) => (
              <span key={s.id} className="inline-flex items-center rounded-full bg-indigo-50/80 pr-1.5" title={s.name}>
                <StickerFace sticker={s} size={22} />
                {s.count > 1 && <span className="text-[10px] font-bold text-slate-500">×{s.count}</span>}
              </span>
            ))}
          </span>
        )}
      </blockquote>
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-600">
          <Star className={`h-4 w-4 ${quote.totalStars > 0 ? 'fill-amber-400 text-amber-400' : 'text-amber-300'}`} />
          {quote.totalStars} <span className="font-semibold text-slate-400">ดาว</span>
        </span>
        {children}
      </div>
    </article>
  );
}

function EmptyQuotes() {
  return (
    <div className="rounded-[24px] border border-dashed border-slate-200 bg-white p-8 text-center">
      <p className="text-3xl">📖</p>
      <p className="mt-1 text-sm font-bold text-slate-700">ยังไม่มีคำคมในหนังสือรุ่น</p>
      <p className="mt-1 text-xs text-slate-400">เขียนคำคมของคุณในหนังสือรุ่นก่อน แล้วชวนเพื่อนมาให้ดาว</p>
      <Link href="/search" className="mt-3 inline-block rounded-full bg-indigo-600 px-4 py-2 text-xs font-bold text-white">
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
        <span key={i} className={`h-2 w-2 rounded-full ${i < count ? 'bg-purple-500' : 'bg-slate-200'}`} />
      ))}
      {count > needed && <span className="text-[10px] font-bold text-purple-600">+{count - needed}</span>}
    </span>
  );
}

function StepBadge({ n, label, done }: { n: number; label: string; done: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${done ? 'text-purple-700' : 'text-slate-400'}`}>
      <span
        className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${
          done ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-400'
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
      className="inline-flex items-center gap-1 rounded-full bg-purple-600 px-3 py-1 text-[11px] font-bold text-white shadow-xs transition-all hover:bg-purple-700 active:scale-95 disabled:opacity-40 cursor-pointer"
    >
      {busy === `agree-${t.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : '👍'} เห็นด้วย · {prices.titleAgree}
    </button>
  );

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
      <div className="space-y-5">
        {/* ตั้งฉายาให้เพื่อน */}
        <section className="space-y-4 rounded-[28px] border border-purple-100 bg-gradient-to-br from-purple-50/60 via-white to-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-slate-900">ตั้งฉายาให้เพื่อน</h2>
            <div className="flex flex-wrap items-center gap-3">
              <StepBadge n={1} label="เลือกเพื่อน" done={Boolean(friend)} />
              <StepBadge n={2} label="ตั้งฉายา" done={Boolean(friend && label.trim())} />
              <StepBadge n={3} label={`เพื่อนเห็นด้วย ${needed} คน`} done={false} />
            </div>
          </div>
          <FriendPicker quotes={data.quotes} selectedId={friendId} onSelect={setFriendId} />

          {friend ? (
            <div className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-purple-100 animate-fade-in">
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
                        <span className="text-[10px] font-semibold text-slate-400">คุณตั้ง</span>
                      ) : t.votedByMe ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-purple-500">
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
                <p className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-slate-500">
                  <Wand2 className="h-3.5 w-3.5 text-purple-500" /> ไอเดียฉายา กดเพื่อใช้ได้เลย
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {TITLE_IDEAS.map((idea) => (
                    <button
                      key={idea}
                      onClick={() => setLabel(idea)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                        label === idea ? 'border-purple-400 bg-purple-50 text-purple-700' : 'border-slate-200 bg-white text-slate-600 hover:border-purple-200'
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
                  className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-purple-300 focus:outline-none focus:ring-2 focus:ring-purple-100"
                />
                <button
                  onClick={create}
                  disabled={!label.trim() || busy !== null || wallet.balance < prices.titleCreate}
                  className="shrink-0 rounded-2xl bg-gradient-to-r from-purple-600 to-fuchsia-500 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition-all hover:brightness-105 active:scale-95 disabled:opacity-40 cursor-pointer"
                >
                  {busy === 'create-title' ? <Loader2 className="h-4 w-4 animate-spin" /> : `ตั้งฉายา · ${prices.titleCreate}`}
                </button>
              </div>
              {label.trim() && (
                <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  ตัวอย่างบนการ์ด:
                  <span className="rounded-full bg-gradient-to-r from-purple-500 to-pink-500 px-2.5 py-0.5 font-bold text-white">🏷️ {label.trim()}</span>
                </p>
              )}
              {wallet.balance < prices.titleCreate && <NotEnough need={prices.titleCreate} have={wallet.balance} />}
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed border-purple-200 bg-white/70 py-4 text-center text-xs text-slate-500">
              👆 เลือกเพื่อนด้านบนก่อน แล้วค่อยตั้งฉายา
            </p>
          )}
        </section>

        {/* ฉายาที่รอเสียง */}
        <section className="rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-xs">
          <h2 className="text-base font-extrabold text-slate-900">ช่วยเพื่อนให้ฉายาติดตัว</h2>
          <p className="text-xs text-slate-500">ฉายาที่ใกล้ครบขึ้นก่อน กดเห็นด้วย {prices.titleAgree} แต้ม</p>
          {waiting.length === 0 ? (
            <p className="mt-3 rounded-2xl bg-slate-50 py-6 text-center text-xs text-slate-400">ตอนนี้ไม่มีฉายาที่รอเสียงจากคุณ</p>
          ) : (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {waiting.map(({ q, t }) => (
                <li key={t.id} className="flex flex-col gap-2 rounded-2xl bg-purple-50/50 p-3 ring-1 ring-purple-100">
                  <div className="flex items-center gap-2">
                    <Avatar src={q.avatarUrl} name={q.name} size={28} />
                    <span className="min-w-0 truncate text-[11px] font-semibold text-slate-500">ฉายาของ {q.name}</span>
                  </div>
                  <p className="truncate text-sm font-extrabold text-slate-800">🏷️ {t.label}</p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500">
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
      <aside className="space-y-4 xl:sticky xl:top-4">
        <section className="rounded-[24px] border border-purple-200 bg-gradient-to-b from-purple-50 to-white p-4 shadow-xs">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-purple-800">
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
                <li key={t.id} className={`rounded-2xl bg-white p-3 shadow-2xs ring-1 ${t.isFeatured ? 'ring-purple-400' : 'ring-purple-100'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-800">🏷️ {t.label}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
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
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold cursor-pointer ${
                          t.isFeatured ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white' : 'bg-purple-50 text-purple-700 hover:bg-purple-100'
                        }`}
                      >
                        {t.isFeatured ? '★ ฉายาหลัก' : 'ตั้งเป็นฉายาหลัก'}
                      </button>
                    )}
                  </div>
                  {confirmRemoveId === t.id ? (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl bg-rose-50 px-2.5 py-1.5 text-[11px]">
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
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-rose-500 cursor-pointer"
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
        <p className="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold text-slate-400">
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

/** แคปซูลในตู้ — สีเดียวกับระดับสติกเกอร์ */
const CAPSULES = [
  { c: 'bg-pink-300', x: '18%', y: '58%' },
  { c: 'bg-sky-300', x: '42%', y: '66%' },
  { c: 'bg-amber-300', x: '66%', y: '56%' },
  { c: 'bg-violet-300', x: '30%', y: '34%' },
  { c: 'bg-emerald-300', x: '56%', y: '32%' },
  { c: 'bg-rose-300', x: '74%', y: '30%' },
];

function StickersSection({ data, busy, run }: SectionProps) {
  const { prices, wallet, odds } = data;
  const [result, setResult] = useState<{ sticker: ShopSticker; isDuplicate: boolean } | null>(null);
  const [freshIds, setFreshIds] = useState<Set<number>>(new Set());
  const [stickerId, setStickerId] = useState<number | null>(null);
  const [friendId, setFriendId] = useState<number | null>(null);
  const owned = data.album.filter((s) => s.owned);
  const collected = owned.length;
  // สติกเกอร์แต่ละแบบแปะบนคำคมได้คนเดียว — ที่แปะไปแล้วเลือกไม่ได้
  const stickable = owned.filter((s) => !s.placedOn);
  const activeCount = data.album.filter((s) => s.active).length;
  const friend = data.quotes.find((q) => q.userId === friendId) ?? null;
  const chosen = stickable.find((s) => s.id === stickerId) ?? null;
  const drawing = busy === 'draw';

  async function draw() {
    setResult(null);
    const res = await run('draw', '/api/shop/sticker', { action: 'draw' }, (r) =>
      r.isDuplicate ? `ได้ "${r.sticker.name}" ซ้ำ คืน ${r.refund} แต้ม` : `ได้ "${r.sticker.name}" ชิ้นใหม่เข้าอัลบั้ม!`
    );
    if (res) {
      setResult({ sticker: res.sticker, isDuplicate: res.isDuplicate });
      if (!res.isDuplicate) setFreshIds((prev) => new Set(prev).add(res.sticker.id));
    }
  }

  async function stick() {
    if (!chosen || !friend) return;
    const res = await run('stick', '/api/shop/sticker', { action: 'stick', stickerId: chosen.id, toUserId: friend.userId }, () =>
      `แปะ ${chosen.name} บนคำคมของ ${friend.name} แล้ว เขาจะได้แจ้งเตือน`
    );
    if (res) setStickerId(null);
  }

  const glow =
    result?.sticker.rarity === 'legendary'
      ? 'animate-shop-glow ring-4 ring-amber-300'
      : result?.sticker.rarity === 'rare'
        ? 'ring-4 ring-sky-300'
        : '';

  return (
    <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)] xl:items-start">
      {/* ตู้กาชา */}
      <section className="space-y-4 rounded-[28px] border border-pink-200 bg-gradient-to-b from-pink-50 via-white to-white p-5 text-center shadow-xs xl:sticky xl:top-4">
        <h2 className="text-base font-extrabold text-slate-900">ตู้สุ่มสติกเกอร์</h2>

        <div className={`mx-auto w-48 ${drawing ? 'animate-shop-shake' : ''}`}>
          {/* โดมแก้ว */}
          <div className={`relative mx-auto h-40 w-40 overflow-hidden rounded-full border-4 border-pink-200 bg-gradient-to-b from-white to-pink-50 shadow-inner ${glow}`}>
            {result && !drawing ? (
              <div className="absolute inset-0 flex items-center justify-center animate-shop-pop">
                <StickerFace sticker={result.sticker} size={92} />
              </div>
            ) : (
              CAPSULES.map((cap, i) => (
                <span
                  key={i}
                  className={`absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-sm ${cap.c}`}
                  style={{ left: cap.x, top: cap.y }}
                  aria-hidden
                >
                  <span className="absolute inset-x-0 top-1/2 h-px bg-white/70" />
                </span>
              ))
            )}
          </div>
          {/* ฐานตู้ */}
          <div className="-mt-3 mx-auto flex h-14 w-44 items-center justify-center rounded-b-[24px] rounded-t-lg bg-gradient-to-b from-pink-400 to-rose-500 shadow-md">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-sm shadow-inner" aria-hidden>
              🔄
            </span>
          </div>
        </div>

        {result && !drawing ? (
          <div className="space-y-1 animate-fade-in">
            <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${RARITY_STYLE[result.sticker.rarity].badge}`}>
              {RARITY_STYLE[result.sticker.rarity].label}
              {result.sticker.rarity === 'legendary' && ' ✨ แจ็กพอต!'}
            </span>
            <p className="text-sm font-extrabold text-slate-800">{result.sticker.name}</p>
            <p className="text-xs text-slate-500">
              {result.isDuplicate ? `มีแบบนี้อยู่แล้ว คืน ${prices.stickerDuplicateRefund} แต้ม` : '🎉 ชิ้นใหม่เข้าอัลบั้ม! ใช้ได้ไม่จำกัด'}
            </p>
          </div>
        ) : (
          <p className="text-xs text-slate-500">{drawing ? 'กำลังหมุนตู้…' : 'กดปุ่มด้านล่างเพื่อลุ้นสติกเกอร์'}</p>
        )}

        <div className="flex justify-center gap-1.5 text-[11px] font-bold">
          {(Object.keys(odds) as (keyof typeof odds)[]).map((r) => (
            <span key={r} className={`rounded-full px-2.5 py-1 ${RARITY_STYLE[r].badge}`}>
              {RARITY_STYLE[r].label} {odds[r]}%
            </span>
          ))}
        </div>
        <button
          onClick={draw}
          disabled={busy !== null || wallet.balance < prices.stickerDraw || activeCount === 0}
          className="w-full rounded-2xl bg-gradient-to-r from-pink-500 to-purple-600 py-3 text-sm font-extrabold text-white shadow-md transition-all hover:-translate-y-0.5 hover:shadow-lg active:scale-[0.98] disabled:opacity-40 disabled:hover:translate-y-0 cursor-pointer"
        >
          {drawing ? 'กำลังสุ่ม…' : result ? `สุ่มอีกครั้ง · ${prices.stickerDraw} แต้ม` : `หมุนตู้ · ${prices.stickerDraw} แต้ม`}
        </button>
        {activeCount === 0 ? (
          <p className="text-[11px] text-slate-400">ตู้ยังไม่มีสติกเกอร์ รอแอดมินเติม</p>
        ) : wallet.balance < prices.stickerDraw ? (
          <NotEnough need={prices.stickerDraw} have={wallet.balance} />
        ) : (
          <p className="text-[11px] text-slate-400">ได้ซ้ำคืน {prices.stickerDuplicateRefund} แต้ม ไม่เสียเปล่า</p>
        )}
      </section>

      <div className="space-y-5">
        {/* อัลบั้ม */}
        <section className="rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">อัลบั้มสติกเกอร์</h2>
              <p className="text-xs text-slate-500">
                สะสมแล้ว {collected} / {data.album.length} แบบ
                {collected === data.album.length && data.album.length > 0 && ' · ครบอัลบั้มแล้ว 🏆'}
              </p>
            </div>
            <div className="h-2.5 w-36 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-pink-400 to-purple-500 transition-all"
                style={{ width: `${data.album.length ? (collected / data.album.length) * 100 : 0}%` }}
              />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2.5 sm:grid-cols-5 lg:grid-cols-6">
            {data.album.map((s) => (
              <div
                key={s.id}
                className={`relative flex flex-col items-center gap-1 rounded-2xl border p-2.5 text-center transition-transform hover:-translate-y-0.5 ${
                  s.owned ? RARITY_STYLE[s.rarity].frame : 'border-dashed border-slate-200 bg-slate-50'
                } ${freshIds.has(s.id) ? 'animate-shop-pop' : ''}`}
                title={s.owned ? (s.placedOn ? `${s.name} · แปะให้ ${s.placedOn.name} แล้ว` : s.name) : 'ยังไม่ได้สะสม'}
              >
                <span className={s.owned ? '' : 'opacity-20 grayscale'}>
                  <StickerFace sticker={s} size={44} />
                </span>
                <span className="w-full truncate text-[10px] font-bold text-slate-600">{s.owned ? s.name : '???'}</span>
                <span className={`rounded-full px-1.5 text-[9px] font-bold ${RARITY_STYLE[s.rarity].badge}`}>{RARITY_STYLE[s.rarity].label}</span>
                {freshIds.has(s.id) ? (
                  <span className="absolute -right-1 -top-1 rounded-full bg-rose-500 px-1.5 text-[9px] font-extrabold text-white shadow-xs">ใหม่!</span>
                ) : (
                  s.placedOn && (
                    <span className="absolute -right-1 -top-1 rounded-full bg-indigo-600 px-1.5 text-[9px] font-extrabold text-white shadow-xs">
                      📌 แปะแล้ว
                    </span>
                  )
                )}
                {!s.active && <Lock className="absolute left-1.5 top-1.5 h-3 w-3 text-slate-300" aria-label="เลิกจำหน่ายแล้ว" />}
              </div>
            ))}
          </div>
        </section>

        {/* แปะบนคำคม */}
        <section className="space-y-4 rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">แปะสติกเกอร์บนคำคมเพื่อน</h2>
              <p className="text-xs text-slate-500">ไม่เสียแต้ม · สติกเกอร์แต่ละแบบแปะได้ที่คำคมของเพื่อนคนเดียว · คอมเมนต์ในหน้าฟีดได้ไม่จำกัด</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <StepBadge n={1} label="เลือกสติกเกอร์" done={Boolean(chosen)} />
              <StepBadge n={2} label="เลือกเพื่อน" done={Boolean(friend)} />
            </div>
          </div>
          {owned.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 py-6 text-center">
              <p className="text-2xl">🎁</p>
              <p className="text-xs text-slate-400">ยังไม่มีสติกเกอร์ ลองหมุนตู้ก่อน</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {owned.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setStickerId(s.id)}
                    disabled={Boolean(s.placedOn)}
                    title={s.placedOn ? `แปะให้ ${s.placedOn.name} แล้ว แต่ละแบบแปะได้คนเดียว` : `เลือก ${s.name}`}
                    className={`flex items-center gap-1.5 rounded-2xl border px-2.5 py-1.5 text-xs font-bold transition-all cursor-pointer disabled:cursor-not-allowed ${
                      s.placedOn
                        ? 'border-slate-100 bg-slate-50 text-slate-400'
                        : stickerId === s.id
                          ? 'border-indigo-400 bg-indigo-50 text-indigo-700 shadow-xs'
                          : 'border-slate-200 bg-white text-slate-600 hover:-translate-y-0.5 hover:border-indigo-200'
                    }`}
                  >
                    <span className={s.placedOn ? 'opacity-50' : ''}>
                      <StickerFace sticker={s} size={24} />
                    </span>
                    {s.name}
                    {s.placedOn && <span className="rounded-full bg-white px-1.5 text-[10px] font-semibold text-slate-400">📌 {s.placedOn.name}</span>}
                  </button>
                ))}
              </div>
              <FriendPicker quotes={data.quotes} selectedId={friendId} onSelect={setFriendId} />
              <button
                onClick={stick}
                disabled={!chosen || !friend || busy !== null}
                title={stickable.length === 0 ? 'สติกเกอร์ทุกแบบของคุณแปะไปแล้ว สุ่มแบบใหม่เพื่อแปะเพิ่ม' : undefined}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 py-2.5 text-sm font-extrabold text-white shadow-sm transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-40 cursor-pointer"
              >
                {chosen && <StickerFace sticker={chosen} size={22} />}
                {chosen && friend ? `แปะให้ ${friend.name}` : stickable.length === 0 ? 'ทุกแบบแปะไปแล้ว สุ่มแบบใหม่เพื่อแปะเพิ่ม' : 'เลือกสติกเกอร์และเพื่อนก่อน'}
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

