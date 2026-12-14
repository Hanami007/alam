'use client';

import { useEffect, type CSSProperties } from 'react';
import { Coins, Dices, Gem, Sparkles, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { RARITY_STYLE, type ShopSticker, type StickerRarity } from '../types';
import { StickerFace } from './shop-parts';

/**
 * จังหวะการหมุนตู้
 * idle → spinning (คันโยกหมุน แคปซูลกระเด้ง ระหว่างรอ API) → dropping (แคปซูลหล่นลงช่อง)
 * → opening (แคปซูลแตก) → reveal (โชว์สติกเกอร์)
 */
export type GachaPhase = 'idle' | 'spinning' | 'dropping' | 'opening' | 'reveal';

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

export function GachaMachine({
  phase,
  dropRarity,
  canDraw,
  price,
  onDraw,
}: {
  phase: GachaPhase;
  /** ระดับของแคปซูลที่หล่นออกมา (รู้หลัง API ตอบแล้ว) */
  dropRarity: StickerRarity | null;
  canDraw: boolean;
  price: number;
  onDraw: () => void;
}) {
  const spinning = phase === 'spinning';
  const busy = phase === 'spinning' || phase === 'dropping' || phase === 'opening';
  const dropColor = dropRarity ? DROP_COLOR[dropRarity] : '#F9A8D4';

  return (
    <div className="relative mx-auto w-[232px] select-none" aria-hidden={false}>
      {/* ป้ายหัวตู้ */}
      <div className="relative z-10 mx-auto -mb-2 w-28 rounded-t-2xl rounded-b-md bg-pink-500 py-1 text-center text-xs font-extrabold tracking-[0.2em] text-white">
        ★ GACHA ★
      </div>

      {/* โดมแก้ว */}
      <div
        className="relative mx-auto h-[200px] w-[200px] overflow-hidden rounded-full border-[6px] border-pink-200"
        style={{ background: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #F0F9FF 45%, #E0F2FE 100%)' }}
      >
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
        {/* แสงสะท้อนบนแก้ว */}
        <span className="pointer-events-none absolute left-[18%] top-[10%] h-10 w-16 -rotate-[25deg] rounded-full bg-white/70 blur-[1px]" />
        <span className="pointer-events-none absolute left-[14%] top-[30%] h-3 w-3 rounded-full bg-white/80" />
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
            <span
              className={`flex h-full w-full items-center justify-center transition-transform duration-500 ${
                spinning ? 'animate-spin [animation-duration:0.6s]' : 'group-enabled:group-hover:rotate-45'
              }`}
            >
              <span className="h-3.5 w-12 rounded-full bg-pink-500" />
              <span className="absolute h-5 w-5 rounded-full border-4 border-white bg-pink-600" />
            </span>
          </button>

          {/* ปุ่มตกแต่ง */}
          <div className="flex flex-col gap-1.5">
            <span className="h-3.5 w-3.5 rounded-full bg-yellow-300" />
            <span className="h-3.5 w-3.5 rounded-full bg-sky-300" />
            <span className="h-3.5 w-3.5 rounded-full bg-emerald-300" />
          </div>
        </div>

        {/* ช่องปล่อยแคปซูล */}
        <div className="relative mx-auto mt-3 flex h-[58px] w-32 items-end justify-center overflow-hidden rounded-2xl rounded-t-[22px] bg-pink-800/45">
          <span className="absolute inset-x-2 top-1.5 h-1.5 rounded-full bg-black/10" />
          {(phase === 'dropping' || phase === 'opening') && (
            <span className="relative mb-1.5 h-11 w-11 animate-gacha-drop">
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
                <Capsule color={dropColor} size={44} style={{ left: 0, top: 0 }} />
              )}
            </span>
          )}
          {phase !== 'dropping' && phase !== 'opening' && (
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
  refund,
  price,
  canDrawAgain,
  titleClassName,
  onClose,
  onDrawAgain,
}: {
  sticker: ShopSticker;
  isDuplicate: boolean;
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
  // ลำแสงหมุนหลังสติกเกอร์ (ซ้ำเป็นแฉกเท่าๆ กัน) — ธรรมดาไม่มี
  const rays =
    r === 'legendary'
      ? 'repeating-conic-gradient(from 0deg, #FDE047 0deg 9deg, transparent 9deg 22.5deg, #F59E0B 22.5deg 31.5deg, transparent 31.5deg 45deg)'
      : r === 'rare'
        ? 'repeating-conic-gradient(from 0deg, #C4B5FD 0deg 8deg, transparent 8deg 22.5deg, #7DD3FC 22.5deg 30.5deg, transparent 30.5deg 45deg)'
        : null;
  const frame =
    r === 'legendary'
      ? 'border-yellow-400 bg-gradient-to-b from-yellow-50 via-amber-50 to-yellow-100'
      : r === 'rare'
        ? 'border-violet-400 bg-violet-50'
        : 'border-slate-300 bg-slate-50';
  const headline = r === 'legendary' ? 'SSR แจ็กพอต!!' : r === 'rare' ? 'ได้ SR!' : isDuplicate ? 'ได้ซ้ำ!' : 'ได้ของใหม่!';

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gacha-reveal-title"
          onClick={(e) => e.stopPropagation()}
          className={`relative w-full max-w-sm overflow-hidden rounded-[32px] border-4 px-6 pb-6 pt-8 text-center animate-shop-pop ${frame}`}
        >
          <button
            onClick={onClose}
            aria-label="ปิด"
            className="absolute right-3 top-3 z-10 rounded-full border-2 border-white bg-white/80 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <p id="gacha-reveal-title" className={`${titleClassName} relative z-10 text-2xl font-bold text-slate-900`}>
            {headline}
          </p>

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

          <div className="relative space-y-1.5">
            <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${RARITY_STYLE[r].badge}`}>
              {RARITY_STYLE[r].label}
              {r === 'legendary' && <Sparkles className="h-3.5 w-3.5" aria-hidden />}
              {r === 'rare' && <Gem className="h-3.5 w-3.5" aria-hidden />}
            </span>
            <p className={`${titleClassName} text-xl font-bold text-slate-800`}>{sticker.name}</p>
            <p className="text-sm font-semibold text-slate-500">
              {/* สติกเกอร์ได้แล้วใช้ได้ไม่จำกัด (migration 035) — ได้ซ้ำจึงไม่มีชิ้นเพิ่ม มีแต่แต้มคืน */}
              {isDuplicate ? `มีแบบนี้อยู่แล้ว คืน ${refund} แต้ม` : 'แบบใหม่เข้าอัลบั้มแล้ว ใช้ได้ไม่จำกัด'}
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
      </div>
    </ModalPortal>
  );
}
