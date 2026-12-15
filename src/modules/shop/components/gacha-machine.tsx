'use client';

import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from 'react';
import { Coins, Dices, Gem, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { RARITY_STYLE, type ShopSticker, type StickerRarity } from '../types';
import { gachaSfx, isGachaMuted, setGachaMuted, subscribeGachaMuted, warmGachaAudio } from '../gacha-sfx';
import { StickerFace } from './shop-parts';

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
  openMs: 450,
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
      className={`flex h-9 w-9 items-center justify-center rounded-full border-2 border-pink-200 bg-white text-pink-500 transition-colors hover:bg-pink-50 cursor-pointer ${className}`}
    >
      {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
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
  // ใบ้ระดับ: ตั้งแต่แคปซูลหล่นจนแตก โดม/แคปซูลเรืองสีตามระดับ (SR ม่วง · SSR ทอง)
  const tell = dropRarity && (phase === 'dropping' || phase === 'shaking' || phase === 'opening') ? TELL_COLOR[dropRarity] : null;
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

  return (
    <div className={`relative mx-auto w-[232px] select-none ${spinning ? 'animate-gacha-wobble' : ''}`}>
      {/* ระหว่างแอนิเมชัน: แตะตรงไหนของตู้ก็ข้ามไปดูผล */}
      {busy && onSkip && (
        <button type="button" onClick={onSkip} aria-label="ข้ามแอนิเมชัน ดูผลเลย" className="absolute inset-0 z-20 cursor-pointer rounded-[28px]" />
      )}

      {/* ป้ายหัวตู้ */}
      <div className="relative z-10 mx-auto -mb-2 w-28 rounded-t-2xl rounded-b-md bg-pink-500 py-1 text-center text-xs font-extrabold tracking-[0.2em] text-white">
        ★ GACHA ★
      </div>

      {/* โดมแก้ว */}
      <div
        className={`relative mx-auto h-[200px] w-[200px] overflow-hidden rounded-full border-[6px] transition-colors duration-300 ${
          tell ? `animate-gacha-tell ${dropRarity === 'legendary' ? 'border-yellow-300' : 'border-violet-300'}` : 'border-pink-200'
        }`}
        style={{
          background: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #F0F9FF 45%, #E0F2FE 100%)',
          ...(tell ? ({ '--tell': tell } as CSSProperties) : {}),
        }}
      >
        {/* กองแคปซูล — หมุนวนทั้งกองตอนหมุนตู้ (useDrumSpin) แต่ละเม็ดกระเด้งในตัวเอง */}
        <div ref={drumRef} className="absolute inset-0">
          {CAPSULES.map((cap, i) => (
            <Capsule
              key={i}
              color={cap.c}
              size={36}
              className={spinning ? 'animate-gacha-tumble' : ''}
              style={{
                left: `calc(${cap.x}% - 18px)`,
                top: `calc(${cap.y}% - 18px)`,
                transform: `rotate(${cap.r}deg)`,
                animationDelay: `${(i % 5) * 70}ms`,
                ['--r' as string]: `${cap.r}deg`,
              }}
            />
          ))}
        </div>
        {/* แสงสะท้อนบนแก้ว + แสงวาบพาดผ่านเป็นระยะ */}
        <span className="pointer-events-none absolute left-[18%] top-[10%] h-10 w-16 -rotate-[25deg] rounded-full bg-white/70 blur-[1px]" />
        <span className="pointer-events-none absolute left-[14%] top-[30%] h-3 w-3 rounded-full bg-white/80" />
        <span className="pointer-events-none absolute -top-1/4 left-0 h-[150%] w-8 bg-white/35 blur-[2px] animate-gacha-glint" aria-hidden />
      </div>

      {/* ตัวตู้ */}
      <div className="relative -mt-4 rounded-[28px] border-4 border-pink-300 bg-gradient-to-b from-pink-400 to-pink-500 px-4 pb-4 pt-6">
        <div className="flex items-center justify-between">
          {/* ช่องหยอดเหรียญ + ราคา */}
          <div className="flex flex-col items-center gap-1">
            <span className="h-7 w-3 rounded-full bg-pink-800/50" />
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2 py-0.5 text-xs font-extrabold text-amber-900">
              <Coins className="h-3.5 w-3.5" aria-hidden />
              {price}
            </span>
          </div>

          {/* คันโยก — กดหมุนได้เอง */}
          <button
            type="button"
            onClick={onDraw}
            disabled={!canDraw || busy}
            aria-label={`หมุนตู้กาชา ใช้ ${price} แต้ม`}
            className="group relative flex h-[68px] w-[68px] items-center justify-center rounded-full border-4 border-pink-700/30 bg-white transition-transform enabled:hover:scale-105 enabled:active:scale-95 disabled:cursor-not-allowed cursor-pointer"
          >
            {/* หมุนด้วย useDrumSpin (inline transform) — ระหว่างนั้นปิด transition ไม่ให้ภาพหน่วงตามเฟรม */}
            <span
              ref={knobRef}
              className={`flex h-full w-full items-center justify-center ${
                busy ? '' : 'transition-transform duration-500 group-enabled:group-hover:rotate-45'
              }`}
            >
              <span className="h-3.5 w-12 rounded-full bg-pink-500" />
              <span className="absolute h-5 w-5 rounded-full border-4 border-white bg-pink-600" />
            </span>
          </button>

          {/* ไฟประดับ — ระหว่างหมุนกะพริบไล่กัน */}
          <div className="flex flex-col gap-1.5">
            {['#FDE047', '#7DD3FC', '#6EE7B7'].map((c, i) => (
              <span
                key={c}
                className={`h-3.5 w-3.5 rounded-full ${busy ? 'animate-gacha-light' : ''}`}
                style={{ background: c, color: c, '--delay': `${i * 0.16}s` } as CSSProperties}
              />
            ))}
          </div>
        </div>

        {/* ช่องปล่อยแคปซูล */}
        <div className="relative mx-auto mt-3 flex h-[58px] w-32 items-end justify-center overflow-hidden rounded-2xl rounded-t-[22px] bg-pink-800/45">
          <span className="absolute inset-x-2 top-1.5 h-1.5 rounded-full bg-black/10" />
          {/* SR/SSR: ประกายลอยขึ้นจากช่องระหว่างลุ้น */}
          {tell &&
            phase === 'shaking' &&
            [18, 50, 80, 34, 66].map((x, i) => (
              <span
                key={i}
                className="pointer-events-none absolute bottom-1 text-sm animate-gacha-spark"
                style={{ left: `${x}%`, color: dropRarity === 'legendary' ? '#FDE047' : '#DDD6FE', '--delay': `${i * 0.17}s` } as CSSProperties}
                aria-hidden
              >
                ✦
              </span>
            ))}
          {(phase === 'dropping' || phase === 'shaking' || phase === 'opening') && (
            <span
              className={`relative mb-1.5 h-11 w-11 ${
                phase === 'dropping' ? 'animate-gacha-drop' : phase === 'shaking' ? 'animate-gacha-shake' : ''
              }`}
              style={
                phase === 'shaking' && dropRarity ? ({ '--shake': `${GACHA_TIMING.shakeMs[dropRarity]}ms` } as CSSProperties) : undefined
              }
            >
              {phase === 'opening' ? (
                <>
                  {/* แคปซูลแตกเป็นสองฝา */}
                  <span
                    className="absolute inset-x-0 top-0 h-1/2 rounded-t-full border-2 border-b-0 border-white/90 animate-gacha-open-top"
                    style={{ background: dropColor }}
                  />
                  <span className="absolute inset-x-0 bottom-0 h-1/2 rounded-b-full border-2 border-t-0 border-white/90 bg-white animate-gacha-open-bottom" />
                  <span className="absolute inset-0 rounded-full bg-white/80 animate-gacha-flash" />
                </>
              ) : (
                // SR/SSR เรืองแสงสีระดับตอนลุ้น
                <span
                  className={`absolute inset-0 ${tell && phase === 'shaking' ? 'animate-gacha-glow' : ''}`}
                  style={tell ? ({ '--tell': tell } as CSSProperties) : undefined}
                >
                  <Capsule color={dropColor} size={44} style={{ left: 0, top: 0 }} />
                </span>
              )}
            </span>
          )}
          {phase !== 'dropping' && phase !== 'shaking' && phase !== 'opening' && (
            <span className="mb-2 text-xs font-bold text-white/70">{phase === 'spinning' ? '…' : 'PUSH'}</span>
          )}
        </div>
      </div>

      {/* ขาตู้ */}
      <div className="mx-auto flex w-40 justify-between px-3">
        <span className="h-3 w-7 rounded-b-xl bg-pink-600" />
        <span className="h-3 w-7 rounded-b-xl bg-pink-600" />
      </div>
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
  const frame =
    r === 'legendary'
      ? 'border-yellow-400 bg-gradient-to-b from-yellow-50 via-amber-50 to-yellow-100'
      : r === 'rare'
        ? 'border-violet-400 bg-violet-50'
        : 'border-slate-300 bg-slate-50';
  const headline = r === 'legendary' ? 'SSR แจ็กพอต!!' : r === 'rare' ? 'ได้ SR!' : isDuplicate ? 'ได้ซ้ำ!' : 'ได้ของใหม่!';
  // SSR: เอฟเฟกต์ทะลุจอ — ลำแสง/คลื่นกระแทก/แฟลชอยู่ชั้นเต็มจอ ไม่ถูกตัดในกรอบป๊อปอัป และสติกเกอร์โผล่ทะลุขอบบนกรอบ
  const ssr = r === 'legendary';

  return (
    <ModalPortal>
      <div
        className={`fixed inset-0 z-[70] flex items-center justify-center overflow-hidden p-4 backdrop-blur-sm animate-fade-in ${
          ssr ? '' : 'bg-slate-900/50'
        }`}
        // SSR: กลางจออุ่น ขอบมืด — ทองเด่นขึ้น (พื้นสีน้ำตาลทั้งจอทำให้ทองดูหม่น)
        style={ssr ? { background: 'radial-gradient(circle at center, rgba(146,64,14,0.55) 0%, rgba(15,23,42,0.9) 72%)' } : undefined}
        onClick={onClose}
      >
        {ssr && <SsrBackdrop />}
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gacha-reveal-title"
          onClick={(e) => e.stopPropagation()}
          className={`relative w-full max-w-sm rounded-[32px] border-4 px-6 pb-6 text-center ${
            ssr ? 'mt-24 pt-2 animate-ssr-dialog' : 'overflow-hidden pt-8 animate-shop-pop'
          } ${frame}`}
        >
          <button
            onClick={onClose}
            aria-label="ปิด"
            className="absolute right-3 top-3 z-10 rounded-full border-2 border-white bg-white/80 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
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

          <p
            id="gacha-reveal-title"
            className={`${titleClassName} relative z-10 text-2xl font-bold ${
              ssr
                ? 'bg-[linear-gradient(90deg,#b45309,#f59e0b,#fde047,#fffbeb,#fde047,#f59e0b,#b45309)] bg-[length:200%_auto] bg-clip-text text-3xl text-transparent animate-ssr-title'
                : 'text-slate-900'
            }`}
          >
            {headline}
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
            <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${RARITY_STYLE[r].badge}`}>
              {RARITY_STYLE[r].label}
              {r === 'legendary' && <Sparkles className="h-3.5 w-3.5" aria-hidden />}
              {r === 'rare' && <Gem className="h-3.5 w-3.5" aria-hidden />}
            </span>
            <p className={`${titleClassName} text-xl font-bold text-slate-800`}>{sticker.name}</p>
            <p className="text-sm font-semibold text-slate-500">
              {/* สติกเกอร์ได้แล้วใช้ได้ไม่จำกัด (migration 035) — ได้ซ้ำจึงไม่มีชิ้นเพิ่ม มีแต่แต้มคืน */}
              {isDuplicate
                ? `ได้ซ้ำ +1 ชิ้น (มี ${quantity} ชิ้น) · คืน ${refund} แต้ม`
                : quantity > 1
                  ? `ได้เพิ่ม 1 ชิ้น (มี ${quantity} ชิ้น)`
                  : 'แบบใหม่เข้าอัลบั้มแล้ว · มี 1 ชิ้น'}
            </p>
          </div>

          <div className="relative mt-5 grid grid-cols-2 gap-2">
            <button
              onClick={onClose}
              className="rounded-2xl border-2 border-slate-200 bg-white py-2.5 text-sm font-extrabold text-slate-700 transition-all hover:bg-slate-50 active:scale-95 cursor-pointer"
            >
              เก็บเข้าอัลบั้ม
            </button>
            <button
              onClick={onDrawAgain}
              disabled={!canDrawAgain}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-pink-500 py-2.5 text-sm font-extrabold text-white transition-all hover:bg-pink-400 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <Dices className="h-4 w-4" aria-hidden />
              หมุนอีกรอบ ·
              <Coins className="h-4 w-4" aria-hidden />
              {price}
            </button>
          </div>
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
