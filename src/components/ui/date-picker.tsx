'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { buttonClass, inputClass } from '@/components/ui/primitives';

const TH_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];
const TH_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const BE_OFFSET = 543;

/** 'YYYY-MM-DD' ↔ Date แบบเวลาท้องถิ่น (กัน timezone เลื่อนวันจาก new Date('YYYY-MM-DD') ที่เป็น UTC) */
function parseDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}
function toValue(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

interface DatePickerProps {
  value: string;
  onChange: (value: string) => void;
  /** คลาสของช่องกด ให้แต่ละหน้าแต่งให้เข้ากับฟอร์มของตัวเอง — ไม่ส่งมา = หน้าตาช่องกรอกมาตรฐาน (inputClass) */
  triggerClassName?: string;
  placeholder?: string;
  minYear?: number;
  /** ไม่ให้เลือกวันที่หลังวันนี้ (เช่น วันเกิด) */
  disableFuture?: boolean;
  /** ช่องที่อยู่ชิดขวาของฟอร์มให้ปฏิทินชิดขวา จะได้ไม่ล้นขอบ */
  align?: 'left' | 'right';
}

export function DatePicker({
  value,
  onChange,
  triggerClassName = inputClass,
  placeholder = 'เลือกวันที่',
  minYear = 1950,
  disableFuture = false,
  align = 'left',
}: DatePickerProps) {
  const selected = parseDate(value);
  const today = useMemo(() => new Date(), []);
  const maxYear = disableFuture ? today.getFullYear() : today.getFullYear() + 10;

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'days' | 'years' | 'months'>('days');
  const [viewYear, setViewYear] = useState((selected ?? today).getFullYear());
  const [viewMonth, setViewMonth] = useState((selected ?? today).getMonth());
  const rootRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const yearListRef = useRef<HTMLDivElement>(null);

  const openPicker = () => {
    const base = selected ?? today;
    setViewYear(base.getFullYear());
    setViewMonth(base.getMonth());
    setView('days');
    setOpen(true);
  };

  /**
   * วางปฏิทินแบบ fixed ที่ document.body (ไม่อยู่ในกรอบที่ overflow-hidden เช่นการ์ดหน้าสมัคร — เดิมโดนตัดหัวปฏิทิน)
   * เปิดลงถ้าข้างล่างพอ ไม่พอและข้างบนกว้างกว่าค่อยเปิดขึ้น แล้วบีบให้อยู่ในจอเสมอ
   * แก้ style ตรงๆ ไม่ผ่าน state — เรียกถี่ตอนเลื่อนหน้า และไม่ต้อง render ใหม่
   */
  const place = useCallback(() => {
    const root = rootRef.current;
    const pop = popupRef.current;
    if (!root || !pop) return;
    const r = root.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const gap = 6;
    const margin = 8;
    const below = window.innerHeight - r.bottom - gap - margin;
    const above = r.top - gap - margin;
    const upward = h > below && above > below;
    const top = Math.max(margin, Math.min(upward ? r.top - gap - h : r.bottom + gap, window.innerHeight - h - margin));
    const left = Math.max(margin, Math.min(align === 'right' ? r.right - w : r.left, window.innerWidth - w - margin));
    pop.style.top = `${top}px`;
    pop.style.left = `${left}px`;
    pop.style.visibility = 'visible';
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    // เลื่อนหน้า/กล่องที่เลื่อนได้ (capture) หรือย่อขยายจอ → ปฏิทินตามช่องไป
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
    // เปลี่ยนหน้าปฏิทิน (วัน/ปี/เดือน) ความสูงเปลี่ยน ต้องวางใหม่
  }, [open, view, viewYear, viewMonth, place]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      // ปฏิทินอยู่ที่ document.body แล้ว ไม่ได้อยู่ใน rootRef — กดในปฏิทินต้องไม่ปิด
      if (rootRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      // preventDefault: ป๊อปอัปที่ครอบอยู่ (ModalPortal) จะไม่ปิดตามไปด้วย
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (view === 'years') {
      yearListRef.current?.querySelector('[data-current="true"]')?.scrollIntoView({ block: 'center' });
    }
  }, [view]);

  const days = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const start = new Date(viewYear, viewMonth, 1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, [viewYear, viewMonth]);

  const years = useMemo(
    () => Array.from({ length: maxYear - minYear + 1 }, (_, i) => maxYear - i),
    [minYear, maxYear]
  );

  const isDisabled = (d: Date) => disableFuture && d > today && !sameDay(d, today);
  const canGoNext = !(disableFuture && viewYear === today.getFullYear() && viewMonth >= today.getMonth());
  const canGoPrev = !(viewYear === minYear && viewMonth === 0);

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const label = selected
    ? `${selected.getDate()} ${TH_MONTHS[selected.getMonth()]} ${selected.getFullYear() + BE_OFFSET}`
    : '';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openPicker())}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`flex w-full cursor-pointer items-center justify-between gap-2 text-left ${triggerClassName}`}
      >
        <span className={label ? '' : 'text-fg-subtle'}>{label || placeholder}</span>
        <CalendarDays className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
      </button>

      {open && createPortal(
        <div
          ref={popupRef}
          role="dialog"
          aria-label="เลือกวันที่"
          // ตำแหน่งจริงตั้งใน place() — ซ่อนไว้จนวางเสร็จ จะได้ไม่กระพริบที่มุมซ้ายบน
          style={{ position: 'fixed', top: 0, left: 0, visibility: 'hidden' }}
          className="z-[95] w-[296px] max-w-[calc(100vw-16px)] animate-fade-in rounded-2xl border border-line bg-surface p-3 text-fg shadow-pop"
        >
          {/* Header */}
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setView(view === 'days' ? 'years' : 'days')}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full px-3 text-sm font-semibold text-fg transition-colors hover:bg-surface-2"
            >
              {view === 'days' ? `${TH_MONTHS[viewMonth]} ${viewYear + BE_OFFSET}` : `พ.ศ. ${viewYear + BE_OFFSET}`}
              <ChevronDown className={`h-4 w-4 text-fg-muted transition-transform ${view !== 'days' ? 'rotate-180' : ''}`} aria-hidden />
            </button>
            {view === 'days' && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  disabled={!canGoPrev}
                  aria-label="เดือนก่อนหน้า"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  disabled={!canGoNext}
                  aria-label="เดือนถัดไป"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            )}
          </div>

          {view === 'days' && (
            <>
              <div className="grid grid-cols-7 text-center text-xs font-medium text-fg-muted">
                {TH_WEEKDAYS.map((d) => (
                  <div key={d} className="py-1">{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-y-0.5 text-center">
                {days.map((d) => {
                  const inMonth = d.getMonth() === viewMonth;
                  const isSel = selected ? sameDay(d, selected) : false;
                  const isToday = sameDay(d, today);
                  const disabled = isDisabled(d);
                  return (
                    <button
                      key={d.toISOString()}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        onChange(toValue(d));
                        setOpen(false);
                      }}
                      // วันที่เลือก = ไล่สีแบรนด์ทึบ (เห็นชัดกว่าพื้นจาง ๆ) · วันนี้ = วงขอบ primary · นอกเดือน = จาง
                      className={`mx-auto flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-sm tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                        isSel
                          ? 'bg-brand font-medium text-on-primary'
                          : isToday
                          ? 'font-medium text-fg ring-1 ring-inset ring-primary hover:bg-surface-2'
                          : inMonth
                          ? 'text-fg hover:bg-surface-2'
                          : 'text-fg-subtle hover:bg-surface-2 hover:text-fg'
                      }`}
                    >
                      {d.getDate()}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {view === 'years' && (
            <div ref={yearListRef} className="grid max-h-64 grid-cols-4 gap-1 overflow-y-auto pr-1">
              {years.map((y) => (
                <button
                  key={y}
                  type="button"
                  data-current={y === viewYear}
                  onClick={() => {
                    setViewYear(y);
                    setView('months');
                  }}
                  className={`min-h-9 cursor-pointer rounded-full text-sm tabular-nums transition-colors ${
                    y === viewYear ? 'bg-brand font-medium text-on-primary' : 'text-fg hover:bg-surface-2'
                  }`}
                >
                  {y + BE_OFFSET}
                </button>
              ))}
            </div>
          )}

          {view === 'months' && (
            <div className="grid grid-cols-3 gap-1.5">
              {TH_MONTHS_SHORT.map((m, i) => {
                const disabled = disableFuture && viewYear === today.getFullYear() && i > today.getMonth();
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setViewMonth(i);
                      setView('days');
                    }}
                    className={`min-h-10 cursor-pointer rounded-full text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      i === viewMonth ? 'bg-brand font-medium text-on-primary' : 'text-fg hover:bg-surface-2'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          )}

          {value && (
            <div className="mt-2 flex justify-end border-t border-line pt-2">
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
                className={buttonClass('ghost', 'sm', 'cursor-pointer')}
              >
                ล้างค่า
              </button>
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}
