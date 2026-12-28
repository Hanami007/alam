'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { ChevronRight, Coins, Dices, Gem, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { buttonClass } from '@/components/ui/primitives';
import { RARITY_STYLE, type ShopSticker, type StickerRarity } from '../types';
import { gachaSfx, isGachaMuted, setGachaMuted, subscribeGachaMuted, warmGachaAudio } from '../gacha-sfx';
import { RARITY_UI, StickerFace } from './shop-parts';
import { RaritySticker } from './rarity-sticker';

/**
 * จังหวะการหมุนตู้
 * idle → spinning (คันโยกเร่ง แคปซูลหมุนวนในโดม ระหว่างรอ API) → dropping (แคปซูลหล่นลงช่อง โดมเรืองแสงใบ้ระดับ)
 * → shaking (แคปซูลสั่นแรงขึ้นเรื่อยๆ ลุ้น) → opening (แคปซูลแตก) → reveal (โชว์สติกเกอร์)
 */
export type GachaPhase = 'idle' | 'spinning' | 'dropping' | 'shaking' | 'opening' | 'reveal';

/** ระยะเวลาแต่ละช่วง (มิลลิวินาที) — ของหายากลุ้นนานกว่า */
export const GACHA_TIMING = {
  minSpinMs: 1500,
  dropMs: 900,
  shakeMs: { common: 700, rare: 1000, legendary: 1300 } as Record<StickerRarity, number>,
  /** ฝาแตก — SSR เปิดนานให้แสงพุ่งได้ดูทัน */
  openMs: { common: 450, rare: 750, legendary: 1800 } as Record<StickerRarity, number>,
};

/** สีเรืองแสงใบ้ระดับ (โดม/แคปซูล) — R ไม่เรือง */
const TELL_COLOR: Record<StickerRarity, string | null> = {
  common: null,
  rare: 'rgba(167, 139, 250, 0.85)',
  legendary: 'rgba(250, 204, 21, 0.95)',
};

/** ปุ่มเปิด/ปิดเสียงตู้กาชา (จำไว้ในเครื่อง) */
export function GachaSoundToggle({ className = '' }: { className?: string }) {
  const muted = useSyncExternalStore(subscribeGachaMuted, isGachaMuted, () => false);
  return (
    <button
      type="button"
      onClick={() => setGachaMuted(!muted)}
      aria-pressed={!muted}
      aria-label={muted ? 'เปิดเสียงตู้กาชา' : 'ปิดเสียงตู้กาชา'}
      title={muted ? 'เปิดเสียง' : 'ปิดเสียง'}
      className={`flex h-10 w-10 items-center justify-center rounded-full border border-control bg-surface text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer ${className}`}
    >
      {muted ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
    </button>
  );
}

/** แคปซูลในโดม: สีฝาบน + ตำแหน่ง (%) + มุมเอียง — กองอยู่ครึ่งล่างของโดมเหมือนตู้จริง */
const CAPSULES = [
  { c: '#F9A8D4', x: 20, y: 74, r: 20 },
  { c: '#7DD3FC', x: 40, y: 80, r: -15 },
  { c: '#FCD34D', x: 61, y: 79, r: 35 },
  { c: '#C4B5FD', x: 80, y: 72, r: -30 },
  { c: '#6EE7B7', x: 29, y: 58, r: 60 },
  { c: '#FDA4AF', x: 50, y: 62, r: -50 },
  { c: '#93C5FD', x: 71, y: 57, r: 10 },
  { c: '#FDE68A', x: 15, y: 50, r: -70 },
  { c: '#F0ABFC', x: 86, y: 51, r: 80 },
  { c: '#A7F3D0', x: 39, y: 44, r: 25 },
  { c: '#FBCFE8', x: 61, y: 42, r: -20 },
  { c: '#BAE6FD', x: 50, y: 26, r: 45 },
  { c: '#DDD6FE', x: 28, y: 32, r: -40 },
  { c: '#FECACA', x: 72, y: 30, r: 65 },
];

/** ประกายลอยจากช่องปล่อยตอนลุ้น SR/SSR — สุ่มตำแหน่ง/ขนาด/ความเร็ว/ทิศ/จังหวะทุกครั้ง ไม่เรียงเป็นแถว */
type Spark = { left: number; bottom: number; size: number; dur: number; delay: number; dx: number; rise: number; rot: number };
function makeSparks(count = 10): Spark[] {
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  return Array.from({ length: count }, () => ({
    left: rnd(6, 94),
    bottom: rnd(0, 16),
    size: rnd(8, 17),
    dur: rnd(0.65, 1.35),
    delay: rnd(0, 0.9),
    dx: rnd(-16, 16),
    rise: rnd(22, 44),
    rot: rnd(-90, 90),
  }));
}

/** SSR ฝาเปิด: ละอองทองลอยขึ้นช้าๆ ส่ายไปมา ระยิบระยับ (สุ่มใหม่ทุกครั้ง) */
type Ember = { x: number; rise: number; sway: number; size: number; dur: number; delay: number; star: boolean; color: string };
const EMBER_COLORS = ['#FDE68A', '#FBCFE8', '#BFDBFE', '#DDD6FE', '#A7F3D0', '#FFFFFF'];
function makeEmbers(count = 18): Ember[] {
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  return Array.from({ length: count }, (_, i) => ({
    x: rnd(-46, 46),
    rise: rnd(110, 230),
    sway: rnd(-22, 22),
    size: i % 5 === 0 ? rnd(12, 16) : rnd(3, 6.5),
    dur: rnd(1.1, 1.7),
    delay: rnd(0.15, 0.55),
    star: i % 5 === 0,
    color: EMBER_COLORS[i % EMBER_COLORS.length],
  }));
}
/** ฝาเปิด: ลำแสงยาวบางๆ พุ่งออกจากโดมแบบสุ่มทิศ */
type Streak = { angle: number; len: number; delay: number; width: number; color: string };
function makeStreaks(count: number, colors: string[]): Streak[] {
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const step = 360 / count;
  return Array.from({ length: count }, (_, i) => ({
    angle: i * step + rnd(-step * 0.35, step * 0.35),
    len: rnd(70, 140),
    delay: rnd(0, 0.35),
    width: rnd(2, 4.5),
    color: colors[i % colors.length],
  }));
}
const SSR_STREAK_COLORS = ['#FDE047', '#F9A8D4', '#93C5FD', '#FEF3C7', '#C4B5FD', '#86EFAC'];
const SR_STREAK_COLORS = ['#C4B5FD', '#F0ABFC', '#DDD6FE', '#A5B4FC'];
/** จุดกึ่งกลางโดม (พิกัดบนตัวตู้) */
const DOME_AT = { x: 120, y: 140 };

/** จุดกึ่งกลางแคปซูลในช่องปล่อย (พิกัดบนตัวตู้) — แสง SSR ทั้งหมดออกจากจุดนี้ */
const CAPSULE_AT = { x: 120, y: 396 };

/** แคปซูลตอนหล่นออกมา: สีเทาเหมือนกันทุกระดับ แล้วค่อยๆ กลายเป็นสีระดับตอนสั่นลุ้น (animate-gacha-tint) */
const CAPSULE_GRAY = '#AEB6C2';

/** สีแคปซูลที่หล่นออกมา = ใบ้ระดับความหายาก */
const DROP_COLOR: Record<StickerRarity, string> = {
  common: '#CBD5E1', // R เงิน
  rare: '#A78BFA', // SR ม่วง
  legendary: 'linear-gradient(135deg, #FEF08A, #FACC15 40%, #D97706)', // SSR ทอง
};

function Capsule({ color, size, style, className = '' }: { color: string; size: number; style?: CSSProperties; className?: string }) {
  return (
    <span
      className={`absolute block rounded-full border-2 border-white/90 ${className}`}
      style={{
        width: size,
        height: size,
        // ฝาบนสี / ฝาล่างขาว + เส้นรอยต่อ + เงาเงาแก้ว
        background: `linear-gradient(180deg, transparent 47%, rgba(255,255,255,0.95) 47%, rgba(255,255,255,0.95) 53%, #ffffff 53%), ${color}`,
        boxShadow: 'inset -3px -4px 0 rgba(0,0,0,0.06), inset 3px 3px 0 rgba(255,255,255,0.55)',
        ...style,
      }}
      aria-hidden
    />
  );
}

/** ความเร็วสูงสุดของกองแคปซูล (องศา/มิลลิวินาที ≈ 1.5 รอบต่อวินาที) และอัตราเร่ง */
const DRUM_MAX_SPEED = 0.55;
const DRUM_ACCEL = 0.0012;
/** คันโยกหมุนเร็วกว่ากอง 1.5 เท่า · ดังกริ๊กทุก 40° ของคันโยก */
const KNOB_RATIO = 1.5;
const TICK_EVERY = 40;

/**
 * หมุนกองแคปซูล + คันโยกด้วย requestAnimationFrame
 * - เริ่ม: ค่อยๆ เร่งจนถึงความเร็วสูงสุด (ไม่กระชาก)
 * - หยุด: ค่อยๆ ชะลอไปจบที่รอบเต็มพอดี กองแคปซูลจึงกลับมาที่เดิมเนียนๆ ไม่เด้งกลับ
 * - เสียงกริ๊กผูกกับองศาที่คันโยกหมุนจริง หมุนเร็วเสียงถี่ หมุนช้าเสียงห่าง
 */
function useDrumSpin(spinning: boolean) {
  const drumRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLSpanElement>(null);
  const motion = useRef({ angle: 0, speed: 0, raf: 0, lastTick: 0 });

  useEffect(() => {
    const m = motion.current;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const apply = (done = false) => {
      // จบแล้วล้าง inline transform ให้ hover ของคันโยก (class) กลับมาทำงาน
      if (drumRef.current) drumRef.current.style.transform = done ? '' : `rotate(${m.angle}deg)`;
      if (knobRef.current) knobRef.current.style.transform = done ? '' : `rotate(${m.angle * KNOB_RATIO}deg)`;
      const knob = m.angle * KNOB_RATIO;
      if (!done && knob - m.lastTick >= TICK_EVERY) {
        m.lastTick = knob - ((knob - m.lastTick) % TICK_EVERY);
        gachaSfx.tick();
      }
    };
    cancelAnimationFrame(m.raf);

    if (spinning) {
      if (reduce) return;
      let last = performance.now();
      const loop = (now: number) => {
        const dt = Math.min(48, now - last);
        last = now;
        m.speed = Math.min(DRUM_MAX_SPEED, m.speed + dt * DRUM_ACCEL);
        m.angle += m.speed * dt;
        apply();
        m.raf = requestAnimationFrame(loop);
      };
      m.raf = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(m.raf);
    }

    if (m.angle === 0) return;
    // ชะลอแบบ ease-out ไปจบที่รอบเต็มถัดไป — ความเร็วตอนเริ่มชะลอเท่ากับตอนหมุนอยู่ (ไม่สะดุด)
    const from = m.angle;
    const v = Math.max(m.speed, 0.15);
    const target = Math.ceil((from + v * 200) / 360) * 360;
    const dur = Math.min(1400, Math.max(450, (2 * (target - from)) / v));
    const t0 = performance.now();
    const loop = (now: number) => {
      const p = Math.min(1, (now - t0) / dur);
      m.angle = from + (target - from) * (1 - (1 - p) ** 2);
      if (p < 1) {
        apply();
        m.raf = requestAnimationFrame(loop);
      } else {
        m.angle = 0;
        m.speed = 0;
        m.lastTick = 0;
        apply(true);
      }
    };
    m.raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(m.raf);
  }, [spinning]);

  return { drumRef, knobRef };
}

/** เล่นเสียงตามช่วงของตู้ — จับจังหวะให้ตรงกับแอนิเมชัน */
function usePhaseSounds(phase: GachaPhase, dropRarity: StickerRarity | null) {
  const prev = useRef<GachaPhase>(phase);
  useEffect(() => {
    if (prev.current === phase) return;
    prev.current = phase;
    if (phase === 'spinning') gachaSfx.coin();
    // แคปซูลแตะพื้นช่องที่ ~70% ของ gacha-drop (0.7 วิ)
    else if (phase === 'dropping') gachaSfx.land(0.47);
    else if (phase === 'shaking' && dropRarity) gachaSfx.shake(GACHA_TIMING.shakeMs[dropRarity], dropRarity);
    else if (phase === 'opening') gachaSfx.pop();
    else if (phase === 'reveal' && dropRarity) gachaSfx.reveal(dropRarity);
  }, [phase, dropRarity]);
}

export function GachaMachine({
  phase,
  dropRarity,
  canDraw,
  price,
  onDraw,
  onSkip,
}: {
  phase: GachaPhase;
  /** ระดับของแคปซูลที่หล่นออกมา (รู้หลัง API ตอบแล้ว) */
  dropRarity: StickerRarity | null;
  canDraw: boolean;
  price: number;
  onDraw: () => void;
  /** แตะตู้ระหว่างแอนิเมชัน = ข้ามไปดูผล */
  onSkip?: () => void;
}) {
  const spinning = phase === 'spinning';
  const busy = phase === 'spinning' || phase === 'dropping' || phase === 'shaking' || phase === 'opening';
  const dropColor = dropRarity ? DROP_COLOR[dropRarity] : '#F9A8D4';
  // ใบ้ระดับ: ไม่เฉลยตอนแคปซูลหล่น — เริ่มเรืองสีตามระดับ (SR ม่วง · SSR ทอง) หลังสั่นลุ้นไปแล้วราวครึ่งทาง
  const tell = dropRarity && (phase === 'shaking' || phase === 'opening') ? TELL_COLOR[dropRarity] : null;
  const shakeMs = dropRarity ? GACHA_TIMING.shakeMs[dropRarity] : 0;
  const lateTell = phase === 'shaking' ? Math.round(shakeMs * 0.55) : 0;
  // สุ่มชุดประกายใหม่ทุกครั้งที่เข้าช่วงลุ้น
  const sparks = useMemo(() => (phase === 'shaking' ? makeSparks() : []), [phase]);
  const ssr = dropRarity === 'legendary';
  const streaks = useMemo(
    () => (phase === 'opening' && dropRarity && dropRarity !== 'common' ? makeStreaks(11, dropRarity === 'legendary' ? SSR_STREAK_COLORS : SR_STREAK_COLORS) : []),
    [phase, dropRarity]
  );
  const embers = useMemo(() => (phase === 'opening' && dropRarity === 'legendary' ? makeEmbers() : []), [phase, dropRarity]);
  const { drumRef, knobRef } = useDrumSpin(spinning);
  usePhaseSounds(phase, dropRarity);

  useEffect(() => {
    // เตรียมระบบเสียงตอนเครื่องว่าง (ดู warmGachaAudio) — เบราว์เซอร์ยอมให้เล่นเสียงหลังผู้ใช้เคยแตะหน้าเว็บแล้ว
    // ปกติผู้ใช้กดแท็บ "ตู้กาชา" มาก่อน จึงเตรียมได้ทันที · ยังไม่เคยแตะ = รอแตะครั้งแรก
    const warm = () => (window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 200)))(() => warmGachaAudio());
    const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (!activation || activation.hasBeenActive) {
      warm();
      return;
    }
    window.addEventListener('pointerdown', warm, { once: true });
    return () => window.removeEventListener('pointerdown', warm);
  }, []);

  const uid = useId().replace(/:/g, '');
  const g = (name: string) => `gacha-${name}-${uid}`;
  // พิกัดใน SVG เริ่มที่ y = -12 (เผื่อจุกบนฝา) → ตำแหน่ง HTML บนตู้ = y ใน SVG + 12
  const Y = (y: number) => y + 12;

  return (
    <div className={`relative mx-auto h-[464px] w-[240px] select-none ${spinning ? 'animate-gacha-wobble' : ''}`}>
      {/* ระหว่างแอนิเมชัน: แตะตรงไหนของตู้ก็ข้ามไปดูผล */}
      {busy && onSkip && (
        <button type="button" onClick={onSkip} aria-label="ข้ามแอนิเมชัน ดูผลเลย" className="absolute inset-0 z-40 cursor-pointer rounded-card" />
      )}

      {/* ── ชั้นหลัง: เงาพื้น · ฐาน · ผิวบนของวงแหวนรองโดม (โผล่ข้างโดม) ── */}
      <svg className="pointer-events-none absolute inset-0" viewBox="0 -12 240 464" width={240} height={464} aria-hidden>
        <defs>
          <radialGradient id={g('floor')}>
            <stop offset="0" stopColor="#6B1F3E" stopOpacity="0.25" />
            <stop offset="1" stopColor="#6B1F3E" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="120" cy="446" rx="112" ry="7" fill={`url(#${g('floor')})`} />
        {/* ฐาน */}
        <path d="M16 412 L224 412 C231 412 235 417 234 423 L232 431 C231 437 226 440 219 440 L21 440 C14 440 9 437 8 431 L6 423 C5 417 9 412 16 412 Z" fill="#C23366" stroke="#6B1F3E" strokeOpacity="0.5" strokeWidth="1.5" />
        <path d="M14 418 L226 418" stroke="#E86A93" strokeWidth="3" strokeLinecap="round" />
        {/* ผิวบนวงแหวน (ด้านใน) — ตรงกลางถูกโดมบัง เห็นแค่ปลายสองข้าง */}
        <ellipse cx="120" cy="206" rx="78" ry="10" fill="#A82A58" />
      </svg>

      {/* ใบ้ระดับที่โดม: รัศมีแสงฟุ้งนุ่มๆ เรืองรอบโดม (SSR รุ้งเหลือบทองหมุนช้า · SR ม่วง) — อยู่หลังโดม ขอบแก้วไม่เปลี่ยนสี */}
      {tell && (
        <span
          className="pointer-events-none absolute h-[262px] w-[262px] animate-gacha-aura-in"
          style={{ left: 120, top: Y(128), '--delay': `${lateTell}ms` } as CSSProperties}
          aria-hidden
        >
          <span
            className={`absolute inset-0 rounded-full animate-gacha-aura-breathe ${ssr ? 'ssr-iridescent' : ''}`}
            style={{
              ...(ssr ? {} : { background: 'conic-gradient(from 0deg, #C4B5FD, #A78BFA, #F0ABFC, #93C5FD, #C4B5FD)' }),
              mask: 'radial-gradient(circle, transparent 52%, #000 64%, rgba(0,0,0,0.5) 78%, transparent 92%)',
              WebkitMask: 'radial-gradient(circle, transparent 52%, #000 64%, rgba(0,0,0,0.5) 78%, transparent 92%)',
              filter: 'blur(10px)',
              opacity: 0.9,
            }}
          />
        </span>
      )}

      {/* แสงพุ่งออกจากโดม: รัศมีแผ่รอบทิศ (ลุ้น = เรืองจางหมุนช้า · ฝาเปิด = ระเบิดบานออก) */}
      {tell && (
        <span
          key={phase === 'opening' ? 'burst' : 'idle'}
          className={`pointer-events-none absolute h-[470px] w-[470px] ${phase === 'opening' ? 'animate-gacha-dome-burst' : 'animate-gacha-dome-rays'}`}
          style={
            {
              left: DOME_AT.x,
              top: DOME_AT.y,
              '--delay': phase === 'opening' ? '0s' : `${lateTell}ms`,
              '--open': `${dropRarity ? GACHA_TIMING.openMs[dropRarity] : 1800}ms`,
              background: ssr
                ? 'repeating-conic-gradient(from 3deg, rgba(253,224,71,0.95) 0deg 4deg, rgba(255,255,255,0) 4deg 12deg, rgba(249,168,212,0.85) 12deg 15deg, rgba(255,255,255,0) 15deg 24deg, rgba(147,197,253,0.85) 24deg 27deg, rgba(255,255,255,0) 27deg 36deg, rgba(254,243,199,0.95) 36deg 40deg, rgba(255,255,255,0) 40deg 48deg, rgba(196,181,253,0.85) 48deg 51deg, rgba(255,255,255,0) 51deg 60deg)'
                : 'repeating-conic-gradient(from 3deg, rgba(196,181,253,0.9) 0deg 4deg, rgba(255,255,255,0) 4deg 14deg, rgba(240,171,252,0.8) 14deg 17deg, rgba(255,255,255,0) 17deg 30deg)',
              mask: 'radial-gradient(circle, transparent 40%, #000 46%, rgba(0,0,0,0.55) 68%, transparent 96%)',
              WebkitMask: 'radial-gradient(circle, transparent 40%, #000 46%, rgba(0,0,0,0.55) 68%, transparent 96%)',
              filter: 'blur(1.5px)',
            } as CSSProperties
          }
          aria-hidden
        />
      )}
      {streaks.map((st, i) => (
        <span
          key={i}
          className="pointer-events-none absolute animate-gacha-streak"
          style={
            {
              left: DOME_AT.x,
              top: DOME_AT.y,
              width: st.len,
              height: st.width,
              borderRadius: 9999,
              background: `linear-gradient(90deg, ${st.color}, rgba(255,255,255,0))`,
              boxShadow: `0 0 8px ${st.color}`,
              '--a': `${st.angle}deg`,
              '--delay': `${st.delay}s`,
            } as CSSProperties
          }
          aria-hidden
        />
      ))}

      {/* ── โดมแก้ว ── */}
      <div
        className="absolute left-[16px] h-[208px] w-[208px] overflow-hidden rounded-full border-[4px] border-white/90"
        style={{
          top: Y(24),
          background: 'radial-gradient(circle at 34% 28%, #ffffff 0%, #F4FAFF 42%, #E2F0FB 80%, #CFE4F6 100%)',
          boxShadow: 'inset -10px -14px 26px rgba(60,110,170,0.20), inset 8px 8px 18px rgba(255,255,255,0.9)',
        }}
      >
        {/* กองแคปซูล — หมุนวนทั้งกองตอนหมุนตู้ (useDrumSpin) แต่ละเม็ดกระเด้งในตัวเอง */}
        <div ref={drumRef} className="absolute inset-0">
          {CAPSULES.map((cap, i) => (
            <Capsule
              key={i}
              color={cap.c}
              size={37}
              className={spinning ? 'animate-gacha-tumble' : ''}
              style={{
                left: `calc(${cap.x}% - 18.5px)`,
                top: `calc(${cap.y}% - 18.5px)`,
                transform: `rotate(${cap.r}deg)`,
                animationDelay: `${(i % 5) * 70}ms`,
                ['--r' as string]: `${cap.r}deg`,
              }}
            />
          ))}
        </div>
        {/* ใบ้ระดับในแก้ว: แสงส่องขึ้นจากล่าง (เหมือนแคปซูลในช่องส่องย้อนขึ้นมา) + เงารุ้งพาดบนแก้วหมุนช้า */}
        {tell && (
          <>
            <span
              className="pointer-events-none absolute inset-0 animate-gacha-fade-in"
              style={
                {
                  background: ssr
                    ? 'radial-gradient(ellipse 80% 70% at 50% 105%, rgba(255,236,150,0.75) 0%, rgba(255,214,120,0.3) 45%, rgba(255,214,120,0) 75%)'
                    : 'radial-gradient(ellipse 80% 70% at 50% 105%, rgba(196,181,253,0.7) 0%, rgba(196,181,253,0.25) 45%, rgba(196,181,253,0) 75%)',
                  '--delay': `${lateTell}ms`,
                } as CSSProperties
              }
              aria-hidden
            />
            {ssr && (
              <span className="pointer-events-none absolute inset-0 animate-gacha-fade-in" style={{ '--delay': `${lateTell}ms` } as CSSProperties} aria-hidden>
                <span className="absolute -inset-[20%] ssr-iridescent animate-gacha-aura-spin-slow" style={{ opacity: 0.22, mixBlendMode: 'overlay', filter: 'blur(8px)' }} />
              </span>
            )}
          </>
        )}
        {/* แสงสะท้อนบนแก้ว: แถบโค้งซ้ายบน + จุดวาว + แสงวาบพาดผ่านเป็นระยะ */}
        <span className="pointer-events-none absolute left-[11%] top-[10%] h-[44%] w-[30%] -rotate-[24deg] rounded-[50%] border-l-[8px] border-t-[2px] border-white/80" />
        <span className="pointer-events-none absolute left-[33%] top-[10%] h-2.5 w-2.5 rounded-full bg-white" />
        <span className="pointer-events-none absolute -top-1/4 left-0 h-[150%] w-8 bg-white/30 blur-[2px] animate-gacha-glint" aria-hidden />
      </div>

      {/* ── ชั้นหน้า: เส้นขอบโดม · ฝา · วงแหวนรองโดม · ตัวตู้ · แผ่นหน้าปัด · กรอบช่องปล่อย ── */}
      <svg className="pointer-events-none absolute inset-0" viewBox="0 -12 240 464" width={240} height={464} aria-hidden>
        {/* เส้นขอบโดม */}
        <circle cx="120" cy="128" r="104" fill="none" stroke="#6B1F3E" strokeOpacity="0.35" strokeWidth="1.5" />

        {/* ฝาโดม + จุกจับ */}
        <rect x="113" y="-4" width="14" height="12" rx="3" fill="#C23366" />
        <rect x="104" y="-10" width="32" height="9" rx="4.5" fill="#F7709A" stroke="#6B1F3E" strokeOpacity="0.5" strokeWidth="1.5" />
        <path d="M109 -7 L121 -7" stroke="#FFC2D6" strokeWidth="2" strokeLinecap="round" />
        <path d="M64 40 C64 18 90 6 120 6 C150 6 176 18 176 40 A104 104 0 0 0 64 40 Z" fill="#F7709A" stroke="#6B1F3E" strokeOpacity="0.5" strokeWidth="1.5" />
        {/* เงาขอบในฝา (ความหนา) + ไฮไลต์ซ้ายบน */}
        <path d="M68 40 A104 104 0 0 1 172 40" fill="none" stroke="#C23366" strokeWidth="4" strokeOpacity="0.55" />
        <path d="M76 26 C84 16 100 11 116 10" fill="none" stroke="#FFC2D6" strokeWidth="3" strokeLinecap="round" />

        {/* ตัวตู้ (คางหมูมน) */}
        <path d="M52 226 L188 226 C196 226 201 230 202 238 L218 394 C220 410 212 420 198 420 L42 420 C28 420 20 410 22 394 L38 238 C39 230 44 226 52 226 Z" fill="#F7709A" stroke="#6B1F3E" strokeOpacity="0.5" strokeWidth="1.5" />
        {/* เงาด้านขวา + ไฮไลต์ด้านซ้าย */}
        <path d="M184 226 L188 226 C196 226 201 230 202 238 L218 394 C220 410 212 420 198 420 L194 420 C204 414 206 404 204 392 Z" fill="#E04A7A" />
        <path d="M44 246 L33 392" stroke="#FFB3CB" strokeWidth="4" strokeLinecap="round" />

        {/* วงแหวนรองโดม: ขอบหน้าโค้งรับโดม */}
        <path d="M42 206 A78 10 0 0 0 198 206 L202 224 A82 12 0 0 1 38 224 Z" fill="#F7709A" stroke="#6B1F3E" strokeOpacity="0.5" strokeWidth="1.5" />
        <path d="M46 209 A76 9 0 0 0 194 209" fill="none" stroke="#FFC2D6" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M150 232 A82 12 0 0 0 200 225" fill="none" stroke="#E04A7A" strokeWidth="5" strokeLinecap="round" />

        {/* แผ่นหน้าปัดสีครีม ขอบโครเมียม */}
        <rect x="48" y="246" width="144" height="100" rx="18" fill="#FFF6F8" stroke="#E7BFCD" strokeWidth="3" />
        <path d="M60 340 L180 340" stroke="#F3D7E1" strokeWidth="6" strokeLinecap="round" />
        <text x="120" y="265" fill="#C23366" fontSize="10" fontWeight="900" letterSpacing="3" textAnchor="middle">
          ★ GACHA ★
        </text>
        {/* ช่องหยอดเหรียญ (ขวา) */}
        <rect x="162" y="288" width="20" height="36" rx="10" fill="#F6DCE5" stroke="#E7BFCD" strokeWidth="1.5" />
        <rect x="169.5" y="294" width="5" height="24" rx="2.5" fill="#4A1230" />

        {/* กรอบช่องปล่อยแคปซูล */}
        <rect x="64" y="352" width="112" height="62" rx="24" fill="#E04A7A" stroke="#6B1F3E" strokeOpacity="0.4" strokeWidth="1.5" />
      </svg>

      {/* ราคา (ซ้ายของคันโยก) — ป้ายเหรียญทองแบบเดียวกับป้ายราคาทั้งหน้า (พื้นทอง ตัวเข้ม on-warning 8.3:1) */}
      <span
        className="absolute z-10 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full bg-warning px-2 py-0.5 text-xs font-semibold tabular-nums text-on-warning shadow-sm ring-2 ring-white/70"
        style={{ left: 68, top: Y(306) }}
      >
        <Coins className="h-3 w-3" aria-hidden />
        {price}
      </span>

      {/* คันโยก — กดหมุนได้เอง */}
      <button
        type="button"
        onClick={onDraw}
        disabled={!canDraw || busy}
        aria-label={`หมุนตู้กาชา ใช้ ${price} แต้ม`}
        className="group absolute z-10 flex h-[66px] w-[66px] items-center justify-center rounded-full border-[3px] border-[#E7BFCD] transition-transform enabled:hover:scale-105 enabled:active:scale-95 disabled:cursor-not-allowed cursor-pointer"
        style={{
          left: 120 - 33,
          top: Y(306) - 33,
          background: 'radial-gradient(circle at 36% 30%, #ffffff 0%, #FFF6F8 50%, #F3D7E1 100%)',
          boxShadow: '0 3px 0 #E7BFCD, 0 6px 10px -4px rgba(107,31,62,0.35)',
        }}
      >
        {/* หมุนด้วย useDrumSpin (inline transform) — ระหว่างนั้นปิด transition ไม่ให้ภาพหน่วงตามเฟรม */}
        <span
          ref={knobRef}
          className={`flex h-full w-full items-center justify-center ${busy ? '' : 'transition-transform duration-500 group-enabled:group-hover:rotate-45'}`}
        >
          <span className="h-[14px] w-[50px] rounded-full border-[1.5px] border-[#6B1F3E]/40 bg-[#F7709A]" style={{ boxShadow: 'inset 0 3px 0 #FFB3CB, inset 0 -3px 0 #E04A7A' }} />
          <span className="absolute h-[18px] w-[18px] rounded-full border-[1.5px] border-[#6B1F3E]/40 bg-[#C23366]" style={{ boxShadow: 'inset 2px 2px 0 #E86A93' }} />
        </span>
      </button>

      {/* ช่องปล่อยแคปซูล */}
      <div
        className="absolute z-10 flex h-[50px] w-[100px] items-end justify-center overflow-hidden rounded-[20px]"
        style={{ left: 70, top: Y(358), background: '#4A1230', boxShadow: 'inset 0 7px 10px rgba(20,2,10,0.55)' }}
      >
        {/* ฝาพับใสด้านบน */}
        <span className="absolute inset-x-0 top-0 h-4 border-b border-white/20 bg-white/15" aria-hidden />
        {/* SR/SSR: ประกายลอยขึ้นจากช่องระหว่างลุ้น */}
        {tell &&
          phase === 'shaking' &&
          sparks.map((sp, i) => (
            <span
              key={i}
              className="pointer-events-none absolute leading-none animate-gacha-spark"
              style={
                {
                  left: `${sp.left}%`,
                  bottom: sp.bottom,
                  fontSize: sp.size,
                  color: dropRarity === 'legendary' ? (i % 3 === 0 ? '#FFFBEB' : '#FDE047') : i % 3 === 0 ? '#F5F3FF' : '#DDD6FE',
                  '--delay': `${lateTell / 1000 + sp.delay}s`,
                  '--dur': `${sp.dur}s`,
                  '--dx': `${sp.dx}px`,
                  '--rise': `${-sp.rise}px`,
                  '--rot': `${sp.rot}deg`,
                } as CSSProperties
              }
              aria-hidden
            >
              {i % 4 === 1 ? '✧' : '✦'}
            </span>
          ))}
        {(phase === 'dropping' || phase === 'shaking' || phase === 'opening') && (
          <span
            className={`relative mb-0.5 h-11 w-11 ${phase === 'dropping' ? 'animate-gacha-drop' : phase === 'shaking' ? 'animate-gacha-shake' : ''}`}
            style={phase === 'shaking' && dropRarity ? ({ '--shake': `${GACHA_TIMING.shakeMs[dropRarity]}ms` } as CSSProperties) : undefined}
          >
            {phase === 'opening' ? (
              <>
                {/* แคปซูลแตกเป็นสองฝา */}
                <span className="absolute inset-x-0 top-0 h-1/2 rounded-t-full border-2 border-b-0 border-white/90 animate-gacha-open-top" style={{ background: dropColor }} />
                <span className="absolute inset-x-0 bottom-0 h-1/2 rounded-b-full border-2 border-t-0 border-white/90 bg-white animate-gacha-open-bottom" />
                <span className="absolute inset-0 rounded-full bg-white/80 animate-gacha-flash" />
              </>
            ) : (
              // SR/SSR เรืองแสงสีระดับตอนลุ้น
              <span
                className={`absolute inset-0 ${tell && phase === 'shaking' ? 'animate-gacha-glow' : ''}`}
                style={tell ? ({ '--tell': tell, animationDelay: `${lateTell}ms` } as CSSProperties) : undefined}
              >
                {/* หล่นออกมาเป็นสีเทา → ระหว่างสั่น สีจริงซึมขึ้นมาวูบวาบจนเต็ม (SSR ทอง · SR ม่วง · R เงิน) */}
                <Capsule color={CAPSULE_GRAY} size={44} style={{ left: 0, top: 0 }} />
                {phase === 'shaking' && (
                  <span className="absolute inset-0 animate-gacha-tint" style={{ '--shake': `${shakeMs}ms` } as CSSProperties}>
                    <Capsule color={dropColor} size={44} style={{ left: 0, top: 0 }} />
                  </span>
                )}
              </span>
            )}
          </span>
        )}
        {phase !== 'dropping' && phase !== 'shaking' && phase !== 'opening' && (
          <span className="mb-2 text-xs font-semibold tracking-[0.3em] text-white/70">{phase === 'spinning' ? '• • •' : 'PUSH'}</span>
        )}
      </div>

      {/* SSR ช่วงลุ้น: ออร่าทองเหลือบรุ้งนุ่มๆ เต้นช้าๆ รอบแคปซูล (โผล่ครึ่งหลังของการลุ้น อยู่ต่อจนฝาเปิด) */}
      {ssr && (phase === 'shaking' || phase === 'opening') && (
        <span
          className="pointer-events-none absolute z-20 h-[124px] w-[124px] animate-gacha-aura-in"
          style={{ left: CAPSULE_AT.x, top: CAPSULE_AT.y, '--delay': `${lateTell}ms` } as CSSProperties}
          aria-hidden
        >
          <span className="absolute inset-0 rounded-full ssr-iridescent animate-gacha-aura-breathe" style={{ filter: 'blur(14px)', opacity: 0.55 }} />
          <span className="absolute inset-[14%] rounded-full animate-gacha-aura-breathe" style={{ background: 'radial-gradient(circle, rgba(255,247,214,0.9) 0%, rgba(253,224,71,0.55) 45%, rgba(253,224,71,0) 72%)', animationDelay: '-0.6s' }} />
        </span>
      )}

      {/* SSR ฝาเปิด — โทนสว่างสีรุ้ง: แสงรุ้งฟุ้งบาน + รัศมีรุ้งพาสเทลหมุนช้า → แสงจ้าขาวทอง → คลื่นรุ้ง → ละอองหลากสีลอยขึ้น */}
      {ssr && phase === 'opening' && (
        <span className="pointer-events-none absolute inset-0 z-20" style={{ '--open': `${GACHA_TIMING.openMs.legendary}ms` } as CSSProperties} aria-hidden>
          {/* แสงรุ้งพาสเทลฟุ้งใหญ่ บานออกรอบแคปซูล หมุนช้าๆ (โทนสว่าง ไม่มืด) */}
          <span
            className="absolute h-[330px] w-[330px] rounded-full ssr-iridescent animate-gacha-rainbow-bloom"
            style={{ left: CAPSULE_AT.x, top: CAPSULE_AT.y - 20, filter: 'blur(34px)' }}
          />
          {/* แสงขาวนวลสาดบนตัวตู้ */}
          <span
            className="absolute h-[300px] w-[300px] rounded-full animate-gacha-warm"
            style={{ left: CAPSULE_AT.x, top: CAPSULE_AT.y - 30, background: 'radial-gradient(circle, rgba(255,255,255,0.7) 0%, rgba(255,250,235,0.3) 32%, rgba(255,250,235,0) 62%)' }}
          />
          {/* รัศมีรุ้งพาสเทลแผ่รอบตัว หมุนช้า */}
          <span
            className="absolute h-[360px] w-[360px] animate-gacha-halo"
            style={{
              left: CAPSULE_AT.x,
              top: CAPSULE_AT.y - 20,
              background:
                'repeating-conic-gradient(from 4deg, rgba(253,224,71,0.75) 0deg 7deg, rgba(255,255,255,0) 7deg 18deg, rgba(249,168,212,0.7) 18deg 25deg, rgba(255,255,255,0) 25deg 36deg, rgba(147,197,253,0.7) 36deg 43deg, rgba(255,255,255,0) 43deg 54deg, rgba(196,181,253,0.7) 54deg 61deg, rgba(255,255,255,0) 61deg 72deg, rgba(110,231,183,0.7) 72deg 79deg, rgba(255,255,255,0) 79deg 90deg)',
              mask: 'radial-gradient(circle, #000 10%, rgba(0,0,0,0.55) 34%, transparent 64%)',
              WebkitMask: 'radial-gradient(circle, #000 10%, rgba(0,0,0,0.55) 34%, transparent 64%)',
              filter: 'blur(3px)',
            }}
          />
          {/* คลื่นแสงรุ้งบางๆ วงเดียว */}
          <span
            className="absolute h-[80px] w-[80px] rounded-full ssr-iridescent animate-gacha-shockwave"
            style={{
              left: CAPSULE_AT.x,
              top: CAPSULE_AT.y,
              mask: 'radial-gradient(circle, transparent 62%, #000 66%, #000 69%, transparent 73%)',
              WebkitMask: 'radial-gradient(circle, transparent 62%, #000 66%, #000 69%, transparent 73%)',
              filter: 'blur(1px)',
            }}
          />
          {/* แสงจ้าบานออกแล้วค้างนุ่มๆ กลางช่อง */}
          <span
            className="absolute h-[150px] w-[150px] rounded-full animate-gacha-bloom"
            style={{ left: CAPSULE_AT.x, top: CAPSULE_AT.y, background: 'radial-gradient(circle, #ffffff 0%, rgba(255,250,220,0.95) 18%, rgba(254,240,138,0.6) 38%, rgba(253,224,71,0) 68%)' }}
          />
          {/* ละอองทองลอยขึ้น */}
          {embers.map((e, i) => (
            <span
              key={i}
              className="absolute animate-gacha-ember"
              style={
                {
                  left: CAPSULE_AT.x + e.x,
                  top: CAPSULE_AT.y - 6,
                  '--rise': `${-e.rise}px`,
                  '--sway': `${e.sway}px`,
                  '--dur': `${e.dur}s`,
                  '--delay': `${e.delay}s`,
                } as CSSProperties
              }
            >
              {e.star ? (
                <span className="block leading-none" style={{ fontSize: e.size, color: e.color, textShadow: '0 0 8px rgba(253,224,71,0.95), 0 0 2px #fff' }}>
                  ✦
                </span>
              ) : (
                <span className="block rounded-full" style={{ width: e.size, height: e.size, background: e.color, boxShadow: `0 0 ${e.size * 2}px ${e.size / 2}px rgba(253,224,71,0.75)` }} />
              )}
            </span>
          ))}
        </span>
      )}

      {/* ไฟประดับหน้าฐาน — ระหว่างหมุนกะพริบไล่กัน */}
      {[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const c = ['#FDE047', '#7DD3FC', '#6EE7B7'][i % 3];
        return (
          <span
            key={i}
            className={`absolute z-10 h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full ${busy ? 'animate-gacha-light' : ''}`}
            style={{ left: 60 + i * 20, top: Y(429), background: c, color: c, '--delay': `${i * 0.12}s` } as CSSProperties}
          />
        );
      })}
    </div>
  );
}

/** ป๊อปอัปเผยผลสุ่มกลางจอ: สติกเกอร์ใหญ่ + แสงหมุนด้านหลัง (หายาก/ตำนาน) + ปุ่มหมุนต่อ/ปิด */
export function GachaRevealDialog({
  sticker,
  isDuplicate,
  quantity,
  refund,
  price,
  canDrawAgain,
  titleClassName,
  onClose,
  onDrawAgain,
  sequence,
}: {
  sticker: ShopSticker;
  isDuplicate: boolean;
  /** จำนวนชิ้นที่มีหลังสุ่มครั้งนี้ (ได้ซ้ำเก็บซ้อน) */
  quantity: number;
  refund: number;
  price: number;
  canDrawAgain: boolean;
  titleClassName: string;
  onClose: () => void;
  onDrawAgain: () => void;
  /** โหมดเปิดทีละใบของสุ่ม 10 ครั้ง: ปุ่มเปลี่ยนเป็น "ถัดไป" / "ข้ามไปดูทั้งหมด" แทนหมุนอีกรอบ */
  sequence?: { index: number; total: number; onNext: () => void; onSkipAll: () => void };
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const r = sticker.rarity;
  // ลำแสงหมุนหลังสติกเกอร์ในกรอบ (SR) — SSR ใช้ลำแสงเต็มจอของ SsrBackdrop แทน · ธรรมดาไม่มี
  const rays =
    r === 'rare'
      ? 'repeating-conic-gradient(from 0deg, #C4B5FD 0deg 8deg, transparent 8deg 22.5deg, #7DD3FC 22.5deg 30.5deg, transparent 30.5deg 45deg)'
      : null;
  // ขอบกรอบสีตามระดับ (สีตามข้อมูล ไม่ไล่สี) — พื้นกรอบเป็น surface ปกติ
  const frame = RARITY_UI[r].accent;
  const headline = r === 'legendary' ? 'SSR แจ็กพอต!!' : r === 'rare' ? 'ได้ SR!' : isDuplicate ? 'ได้ซ้ำ!' : 'ได้ของใหม่!';
  // SSR: เอฟเฟกต์ทะลุจอ — ลำแสง/คลื่นกระแทก/แฟลชอยู่ชั้นเต็มจอ ไม่ถูกตัดในกรอบป๊อปอัป และสติกเกอร์โผล่ทะลุขอบบนกรอบ
  const ssr = r === 'legendary';

  return (
    <ModalPortal>
      <div
        // SSR: ฉากฉลองเต็มจอ ใช้พื้นมืดเข้มให้แสงทองเด่น · ระดับอื่นใช้พื้นหลังป๊อปอัปปกติ
        className={`fixed inset-0 z-[70] flex items-center justify-center overflow-hidden p-4 animate-fade-in ${ssr ? 'bg-black/80' : 'bg-overlay'}`}
        onClick={onClose}
      >
        {ssr && <SsrBackdrop />}
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gacha-reveal-title"
          onClick={(e) => e.stopPropagation()}
          className={`relative w-full max-w-md rounded-2xl border-2 bg-surface px-6 pb-6 text-center shadow-pop ${
            ssr ? 'mt-24 pt-2 animate-ssr-dialog' : 'overflow-hidden pt-8 animate-shop-pop'
          } ${frame}`}
        >
          <button
            onClick={onClose}
            aria-label="ปิด"
            className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>

          {ssr && (
            // สติกเกอร์พุ่งออกมาใหญ่ ~3 เท่าทะลุกรอบ แล้วลงไปลอยค้างครึ่งตัวเหนือขอบบนกรอบ
            <div className="relative z-20 mx-auto -mt-28 mb-1 flex h-48 w-48 items-center justify-center">
              {SSR_TWINKLES.map(([x, y, delay], i) => (
                <span
                  key={i}
                  className="absolute text-2xl text-yellow-200 drop-shadow-[0_0_6px_rgba(250,204,21,0.9)] animate-ssr-twinkle"
                  style={{ left: `${x}%`, top: `${y}%`, '--delay': `${delay}s` } as CSSProperties}
                  aria-hidden
                >
                  ✦
                </span>
              ))}
              <span className="relative drop-shadow-[0_12px_28px_rgba(245,158,11,0.75)] animate-ssr-burst-in">
                <StickerFace sticker={sticker} size={176} />
              </span>
            </div>
          )}

          {/* SSR: หัวข้อทองไล่เงาวิ้ง (ssr-shimmer เลื่อนพื้นไล่สี) — ตัวหนา 24px = ตัวใหญ่ ต้องการ 3:1
              สว่าง: #B45309→#D97706 บนพื้นขาว 5.0–3.2:1 · มืด: #F59E0B→#FFFBEB บน surface มืด ≥ 8:1 · ลดการเคลื่อนไหวแล้วเหลือสีนิ่ง
              ระดับอื่น: หัวข้อไล่สีแบรนด์ (text-gradient) */}
          <p
            id="gacha-reveal-title"
            className={`${titleClassName} relative z-10 text-2xl font-bold ${
              ssr
                ? 'bg-[linear-gradient(110deg,#B45309_0%,#D97706_50%,#B45309_100%)] bg-[length:200%_auto] bg-clip-text text-transparent animate-ssr-title dark:bg-[linear-gradient(110deg,#F59E0B_0%,#FDE047_35%,#FFFBEB_50%,#FDE047_65%,#F59E0B_100%)]'
                : ''
            }`}
          >
            {ssr ? headline : <span className="text-gradient">{headline}</span>}
          </p>

          {!ssr && (
            <div className="relative mx-auto my-4 flex h-44 w-44 items-center justify-center">
              {rays && (
                <span
                  className="absolute -inset-16 rounded-full opacity-70 animate-gacha-rays"
                  style={{
                    background: rays,
                    // ขอบค่อยๆ จาง ไม่เป็นวงแข็ง
                    maskImage: 'radial-gradient(circle, black 25%, transparent 70%)',
                    WebkitMaskImage: 'radial-gradient(circle, black 25%, transparent 70%)',
                  }}
                  aria-hidden
                />
            )}
            <span className="relative animate-gacha-pop-in">
              <StickerFace sticker={sticker} size={150} />
            </span>
          </div>
          )}

          <div className={`relative space-y-1.5 ${ssr ? 'mt-3' : ''}`}>
            <span className={RARITY_UI[r].badge}>
              {RARITY_STYLE[r].label}
              {r === 'legendary' && <Sparkles className="h-3.5 w-3.5" aria-hidden />}
              {r === 'rare' && <Gem className="h-3.5 w-3.5" aria-hidden />}
            </span>
            <p className={`${titleClassName} text-lg font-bold text-fg`}>{sticker.name}</p>
            <p className="text-sm text-fg-muted">
              {/* สติกเกอร์ได้แล้วใช้ได้ไม่จำกัด (migration 035) — ได้ซ้ำจึงไม่มีชิ้นเพิ่ม มีแต่แต้มคืน */}
              {isDuplicate
                ? `ได้ซ้ำ +1 ชิ้น (มี ${quantity} ชิ้น) · คืน ${refund} แต้ม`
                : quantity > 1
                  ? `ได้เพิ่ม 1 ชิ้น (มี ${quantity} ชิ้น)`
                  : 'แบบใหม่เข้าอัลบั้มแล้ว · มี 1 ชิ้น'}
            </p>
          </div>

          {/* มือถือเรียงบน-ล่าง (ปุ่มกว้างพอให้ข้อความ + ราคาไม่ตกบรรทัด) · จอใหญ่วางคู่กัน */}
          {sequence ? (
            <>
              <p className="relative mt-3 text-xs tabular-nums text-fg-muted">
                ใบที่ {sequence.index + 1} จาก {sequence.total}
              </p>
              <div className="relative mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button onClick={sequence.onSkipAll} className={buttonClass('secondary', 'md', 'cursor-pointer')}>
                  ข้ามไปดูทั้งหมด
                </button>
                {/* autoFocus: กด Enter/Space เปิดใบต่อไปได้เลย */}
                <button autoFocus onClick={sequence.onNext} className={buttonClass('primary', 'md', 'cursor-pointer')}>
                  ถัดไป
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </>
          ) : (
            <div className="relative mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button onClick={onClose} className={buttonClass('secondary', 'md', 'cursor-pointer')}>
                เก็บเข้าอัลบั้ม
              </button>
              <button onClick={onDrawAgain} disabled={!canDrawAgain} className={buttonClass('primary', 'md', 'cursor-pointer')}>
                <Dices className="h-4 w-4" aria-hidden />
                หมุนอีกรอบ ·
                <Coins className="h-4 w-4" aria-hidden />
                {price}
              </button>
            </div>
          )}
        </div>
        {/* แฟลชทองอยู่ชั้นบนสุด ทับทั้งกรอบป๊อปอัปแวบเดียวแล้วจาง */}
        {ssr && (
          <span
            className="pointer-events-none absolute inset-0 z-30 animate-ssr-flash"
            style={{ background: 'radial-gradient(circle, #ffffff 0%, #fef9c3 30%, rgba(250,204,21,0.55) 55%, transparent 80%)' }}
            aria-hidden
          />
        )}
      </div>
    </ModalPortal>
  );
}

/** ผลสุ่ม 1 ครั้ง (ตรงกับ API /api/shop/sticker) */
export interface GachaDrawResult {
  sticker: ShopSticker;
  isDuplicate: boolean;
  refund: number;
  quantity: number;
}

const RARITY_RANK: Record<StickerRarity, number> = { common: 0, rare: 1, legendary: 2 };

/** ระดับสูงสุดในชุดผลสุ่ม — ใช้ใบ้สีแคปซูลตอนหมุน 10 ครั้ง (ลุ้นที่ใบดีที่สุด) */
export function bestRarity(results: GachaDrawResult[]): StickerRarity {
  return results.reduce<StickerRarity>((best, r) => (RARITY_RANK[r.sticker.rarity] > RARITY_RANK[best] ? r.sticker.rarity : best), 'common');
}

/**
 * ป๊อปอัปผลสุ่ม 10 ครั้ง — เปิดทีละใบตามลำดับที่สุ่มได้ (เจ้าของเว็บขอ 28 ธ.ค. 2569):
 *   - ใบที่ยังไม่เคยได้ (แบบใหม่เข้าอัลบั้ม) → หยุดแล้วขึ้นจอใหญ่ (GachaRevealDialog โหมด sequence) กด "ถัดไป" ไปต่อ
 *   - ใบที่เคยได้แล้ว (ได้ซ้ำ) → เด้งเข้าช่องในตารางเฉยๆ แล้วเปิดใบต่อไปเอง
 *   - ยกเว้น SSR: ได้ซ้ำก็ขึ้นจอใหญ่ + พลุเหมือนใบใหม่ (เจ้าของเว็บขอ 28 ธ.ค. 2569 "ได้ ssr ซ้ำก็โชว์เวอร์ๆ")
 * "ข้ามไปดูทั้งหมด" เผยทุกช่องทันที · เปิดครบแล้วสรุปได้ใหม่กี่แบบ/ซ้ำกี่ชิ้น/คืนกี่แต้ม + ปุ่มสุ่มต่อ
 */
export function GachaMultiRevealDialog({
  results,
  refundPerDuplicate,
  price,
  canDrawAgain,
  onClose,
  onDrawAgain,
  onBigReveal,
}: {
  results: GachaDrawResult[];
  refundPerDuplicate: number;
  /** ราคาสุ่มทั้งชุด (10 ครั้ง) */
  price: number;
  canDrawAgain: boolean;
  onClose: () => void;
  onDrawAgain: () => void;
  /** เรียกตอนใบใหม่ขึ้นจอใหญ่ (หน้าร้านใช้ยิงพลุเมื่อเป็น SSR) */
  onBigReveal?: (result: GachaDrawResult) => void;
}) {
  const total = results.length;
  // จำนวนช่องที่เปิดแล้ว · ใบที่กำลังขึ้นจอใหญ่ (null = ไม่มี)
  const [shown, setShown] = useState(0);
  const [bigIdx, setBigIdx] = useState<number | null>(null);
  const done = shown >= total;
  const onBigRevealRef = useRef(onBigReveal);
  useEffect(() => {
    onBigRevealRef.current = onBigReveal;
  });

  useEffect(() => {
    if (done || bigIdx !== null) return;
    const timer = setTimeout(
      () => {
        const next = results[shown];
        if (!next.isDuplicate || next.sticker.rarity === 'legendary') {
          setBigIdx(shown);
          onBigRevealRef.current?.(next);
        } else {
          setShown((n) => n + 1);
        }
      },
      shown === 0 ? 250 : 420
    );
    return () => clearTimeout(timer);
  }, [shown, bigIdx, done, results]);

  const nextFromBig = useCallback(() => {
    setBigIdx(null);
    setShown((n) => n + 1);
  }, []);
  const skipAll = useCallback(() => {
    setBigIdx(null);
    setShown(total);
  }, [total]);

  const best = bestRarity(results);
  const ssrCount = results.filter((r) => r.sticker.rarity === 'legendary').length;
  const srCount = results.filter((r) => r.sticker.rarity === 'rare').length;
  const newCount = results.filter((r) => !r.isDuplicate).length;
  const dupCount = total - newCount;
  const refund = results.reduce((sum, r) => sum + r.refund, 0);
  const headline = ssrCount > 0 ? `SSR แจ็กพอต ${ssrCount} ใบ!!` : srCount > 0 ? `ได้ SR ${srCount} ใบ!` : `สุ่มครบ ${total} ครั้ง!`;
  const big = bigIdx !== null ? results[bigIdx] : null;

  return (
    <>
      {/* ปิด/Esc ระหว่างเปิดทีละใบ = ข้ามไปดูทั้งหมดก่อน (ไม่ให้พลาดผล) · เปิดครบแล้วค่อยปิดจริง */}
      <ModalPortal onClose={done ? onClose : skipAll}>
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-overlay p-4 animate-fade-in" onClick={done ? onClose : skipAll}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="gacha-multi-title"
            onClick={(e) => e.stopPropagation()}
            className={`relative max-h-full w-full max-w-lg overflow-y-auto overflow-x-hidden rounded-2xl border-2 bg-surface px-4 pb-5 pt-7 text-center shadow-pop animate-shop-pop sm:px-6 ${
              done ? RARITY_UI[best].accent : 'border-line'
            }`}
          >
            <button
              onClick={done ? onClose : skipAll}
              aria-label={done ? 'ปิด' : 'ข้ามไปดูทั้งหมด'}
              className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>

            <p id="gacha-multi-title" className="px-8 text-2xl font-bold" aria-live="polite">
              {!done ? (
                <span className="text-gradient">
                  เปิดแคปซูล {Math.min(shown + 1, total)}/{total}
                </span>
              ) : ssrCount > 0 ? (
                <span className="bg-[linear-gradient(110deg,#B45309_0%,#D97706_50%,#B45309_100%)] bg-[length:200%_auto] bg-clip-text text-transparent animate-ssr-title dark:bg-[linear-gradient(110deg,#F59E0B_0%,#FDE047_35%,#FFFBEB_50%,#FDE047_65%,#F59E0B_100%)]">
                  {headline}
                </span>
              ) : (
                <span className="text-gradient">{headline}</span>
              )}
            </p>
            <p className="mt-1 text-sm text-fg-muted">
              {done
                ? `ได้แบบใหม่ ${newCount} แบบ${dupCount > 0 ? ` · ได้ซ้ำ ${dupCount} ชิ้น (คืน ${refund} แต้ม)` : ''}`
                : 'แบบใหม่ขึ้นจอใหญ่ · ที่เคยได้แล้วเข้าช่องให้เลย'}
            </p>

            {/* 5 ช่องต่อแถว: จอ 320px ช่องกว้าง ~46px พอดีสติกเกอร์ 40px · ช่องที่ยังไม่เปิด = แคปซูลเปล่า */}
            <ul className="mt-4 grid grid-cols-5 gap-x-1.5 gap-y-3 sm:gap-x-3">
              {results.map((r, i) => {
                const rarity = r.sticker.rarity;
                const open = i < shown;
                return (
                  <li key={i} className="flex min-w-0 flex-col items-center gap-1">
                    {open ? (
                      <span
                        className={`relative flex aspect-square w-full items-center justify-center rounded-control animate-gacha-pop-in ${RARITY_UI[rarity].tile} ${
                          rarity === 'legendary' ? 'ring-1 ring-amber-300 dark:ring-amber-300/50' : ''
                        }`}
                      >
                        <RaritySticker sticker={r.sticker} size={40} />
                      </span>
                    ) : (
                      <span
                        className={`flex aspect-square w-full items-center justify-center rounded-control border-2 border-dashed ${
                          i === bigIdx || (i === shown && bigIdx === null) ? 'border-primary/60 bg-primary-soft/60' : 'border-line bg-surface-2'
                        }`}
                        aria-label="ยังไม่เปิด"
                      >
                        <span className="text-base font-bold text-fg-subtle" aria-hidden>
                          ?
                        </span>
                      </span>
                    )}
                    <span className="w-full truncate text-xs text-fg" title={open ? r.sticker.name : undefined}>
                      {open ? r.sticker.name : '\u00A0'}
                    </span>
                    <span className={`text-xs font-semibold ${r.isDuplicate ? 'text-fg-muted' : 'text-link'}`}>
                      {open ? (r.isDuplicate ? `ซ้ำ +${r.refund}` : 'ใหม่!') : '\u00A0'}
                    </span>
                  </li>
                );
              })}
            </ul>

            {done ? (
              <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button onClick={onClose} className={buttonClass('secondary', 'md', 'cursor-pointer')}>
                  เก็บเข้าอัลบั้ม
                </button>
                <button onClick={onDrawAgain} disabled={!canDrawAgain} className={buttonClass('primary', 'md', 'cursor-pointer')}>
                  <Dices className="h-4 w-4" aria-hidden />
                  สุ่ม 10 ครั้งอีกรอบ ·
                  <Coins className="h-4 w-4" aria-hidden />
                  {price}
                </button>
              </div>
            ) : (
              <button onClick={skipAll} className={buttonClass('secondary', 'md', 'mt-5 w-full cursor-pointer')}>
                ข้ามไปดูทั้งหมด
              </button>
            )}
          </div>
        </div>
      </ModalPortal>

      {/* ใบใหม่: ขึ้นจอใหญ่ทับตาราง (ป๊อปอัปเดียวกับสุ่มเดี่ยว) */}
      {big && bigIdx !== null && (
        <GachaRevealDialog
          key={bigIdx}
          sticker={big.sticker}
          // SSR ได้ซ้ำก็ขึ้นจอใหญ่ → บอกว่าซ้ำ + แต้มที่คืนจริงของใบนี้
          isDuplicate={big.isDuplicate}
          quantity={big.quantity}
          refund={big.refund || refundPerDuplicate}
          price={0}
          canDrawAgain={false}
          titleClassName=""
          onClose={skipAll}
          onDrawAgain={nextFromBig}
          sequence={{ index: bigIdx, total, onNext: nextFromBig, onSkipAll: skipAll }}
        />
      )}
    </>
  );
}

/** ตำแหน่งประกายรอบสติกเกอร์ SSR: [ซ้าย %, บน %, หน่วงวินาที] */
const SSR_TWINKLES: [number, number, number][] = [
  [-6, 8, 0],
  [86, -2, 0.35],
  [100, 62, 0.7],
  [-14, 70, 1.05],
  [42, -16, 0.5],
  [58, 100, 0.85],
];

/** ลำแสงทองหมุนแบบปกคลุมทั้งจอ — ไล่จางจากกลางออกไป */
const SSR_RAYS =
  'repeating-conic-gradient(from 0deg, rgba(253,224,71,0.9) 0deg 6deg, transparent 6deg 15deg, rgba(245,158,11,0.75) 15deg 21deg, transparent 21deg 30deg)';

/** ฉากหลังของ SSR (อยู่หลังกรอบป๊อปอัป): ลำแสงเต็มจอ + คลื่นกระแทก 3 ระลอกขยายจนเลยขอบจอ */
function SsrBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <div className="absolute inset-0 flex items-center justify-center">
        <span
          className="h-[200vmax] w-[200vmax] shrink-0 animate-ssr-rays"
          style={{
            background: SSR_RAYS,
            maskImage: 'radial-gradient(circle, black 6%, transparent 55%)',
            WebkitMaskImage: 'radial-gradient(circle, black 6%, transparent 55%)',
          }}
        />
      </div>
      {[0, 0.22, 0.44].map((delay) => (
        <span
          key={delay}
          // จัดกลางด้วย margin ติดลบ — transform ถูกใช้โดยแอนิเมชันขยายวง
          className="absolute left-1/2 top-1/2 -ml-20 -mt-20 h-40 w-40 rounded-full border-[6px] border-yellow-200 shadow-[0_0_40px_10px_rgba(250,204,21,0.6)] animate-ssr-ring"
          style={{ '--delay': `${delay}s` } as CSSProperties}
        />
      ))}
    </div>
  );
}
