'use client';

import { Sparkles, Dices } from 'lucide-react';
import { SectionHeader, cardClass, cx } from '@/components/ui/primitives';

interface FortuneWidgetProps {
  fortuneText: string;
  isSpinning: boolean;
  onSpin: () => void;
}

export function FortuneWidget({ fortuneText, isSpinning, onSpin }: FortuneWidgetProps) {
  return (
    <section className={cx(cardClass, 'relative overflow-hidden p-4')}>
      {/* แสงเรืองสีชมพู/ม่วงจางๆ มุมการ์ด — ตกแต่งล้วน */}
      <span aria-hidden className="pointer-events-none absolute -right-12 -top-14 h-40 w-40 rounded-full bg-[#7C3AED]/10 blur-2xl" />

      <SectionHeader
        className="relative"
        icon={Sparkles}
        tone="pink"
        title="เซียมซีศิษย์เก่าประจำวัน"
        action={
          <button
            onClick={onSpin}
            disabled={isSpinning}
            className="relative inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-sm font-semibold text-primary-soft-fg transition-transform after:absolute after:-inset-x-1 after:-inset-y-1.5 hover:scale-105 active:scale-95 disabled:opacity-50"
          >
            <Dices className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} aria-hidden />
            <span>สุ่มดวง</span>
          </button>
        }
      />

      <p
        className={`relative mt-4 px-1 pb-1 text-center text-base font-medium leading-relaxed text-fg transition-opacity duration-300 ${isSpinning ? 'opacity-40' : ''}`}
        aria-live="polite"
      >
        {fortuneText}
      </p>
    </section>
  );
}
