'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { cx, inputClass } from '@/components/ui/primitives';

export interface SelectMenuOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectMenuProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectMenuOption[];
  placeholder?: string;
  disabled?: boolean;
  title?: string;
  /** ให้ <label htmlFor> ชี้มาที่ช่องนี้ได้ */
  id?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  /** คลาสของกรอบนอก (ความกว้าง/flex) */
  className?: string;
  /** คลาสของช่องกด ให้แต่ละฟอร์มแต่งให้เข้ากับช่องอื่นของตัวเอง — ไม่ส่งมา = หน้าตาช่องกรอกมาตรฐาน (inputClass) */
  triggerClassName?: string;
  /** ข้อความนำหน้าค่าที่เลือกบนช่องกด เช่น "เรียง:" (ไม่แสดงในรายการ) */
  prefix?: string;
  /** ความกว้างต่ำสุดของรายการ (px) — ช่องกดแคบ เช่น ชิปเล็กๆ */
  menuMinWidth?: number;
  /** ข้อความ placeholder เป็นสีจาง (ช่องกรอกในฟอร์ม) — ชิปตัวกรองที่ placeholder คือชื่อปุ่ม ให้ส่ง false */
  placeholderMuted?: boolean;
}

type MenuPos = { left: number; width: number; maxHeight: number; top?: number; bottom?: number };

const MENU_GAP = 6;
const MENU_MAX = 288;

/**
 * ดรอปดาวน์ของเว็บ ใช้แทน <select> ทุกที่ — รายการของ <select> เบราว์เซอร์วาดเอง แต่งให้เข้าธีมไม่ได้
 * และลูกศรชิดขอบเกินไป (เจ้าของเว็บขอปรับทุกดรอปดาวน์ 28 ธ.ค. 2569)
 * - แบบ "select-only combobox" ของ WAI-ARIA APG: โฟกัสค้างที่ช่องกด ไล่ตัวเลือกด้วยลูกศร/Home/End/พิมพ์ตัวอักษร
 *   Enter/Space เลือก · Esc ปิด (ไม่ปิดป๊อปอัปที่ครอบอยู่)
 * - รายการลอยอยู่ชั้นบนสุด (portal) จึงไม่โดนการ์ด overflow-hidden หรือป๊อปอัปที่เลื่อนได้ตัด
 *   ที่ด้านล่างไม่พอจะพลิกขึ้นด้านบน
 */
export function SelectMenu({
  value,
  onChange,
  options,
  placeholder = 'เลือก',
  disabled = false,
  title,
  id,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  className,
  triggerClassName = inputClass,
  prefix,
  menuMinWidth = 160,
  placeholderMuted = true,
}: SelectMenuProps) {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optId = (i: number) => `${baseId}-opt-${i}`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<MenuPos | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  function measure(): MenuPos | null {
    const el = triggerRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(r.width, menuMinWidth), vw - 16);
    const left = Math.min(Math.max(8, r.left), vw - width - 8);
    const want = Math.min(MENU_MAX, options.length * 40 + 8);
    const below = vh - r.bottom - MENU_GAP - 8;
    const above = r.top - MENU_GAP - 8;
    if (below < Math.min(want, 200) && above > below) {
      return { left, width, bottom: vh - r.top + MENU_GAP, maxHeight: Math.min(MENU_MAX, above) };
    }
    return { left, width, top: r.bottom + MENU_GAP, maxHeight: Math.min(MENU_MAX, Math.max(120, below)) };
  }

  function firstEnabled(from: number, step: 1 | -1): number {
    for (let i = from, n = 0; n < options.length; i += step, n++) {
      const k = (i + options.length) % options.length;
      if (!options[k]?.disabled) return k;
    }
    return -1;
  }

  function openMenu(startAt?: number) {
    if (disabled || options.length === 0) return;
    setPos(measure());
    setActive(startAt ?? (selectedIndex >= 0 ? selectedIndex : firstEnabled(0, 1)));
    setOpen(true);
  }

  function closeMenu() {
    setOpen(false);
  }

  function choose(i: number) {
    const opt = options[i];
    if (!opt || opt.disabled) return;
    if (opt.value !== value) onChange(opt.value);
    closeMenu();
  }

  // ขณะเปิด: คลิกนอกช่อง/รายการ = ปิด · เลื่อนหน้า/ปรับขนาดจอ = ขยับรายการตามช่องกด
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || listRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onMove = (e: Event) => {
      if (e.type === 'scroll' && listRef.current?.contains(e.target as Node)) return;
      setPos(measure());
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
    // measure อ่านค่าล่าสุดจาก ref ทุกครั้ง — ผูกกับการเปิด/ปิดก็พอ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // ตัวเลือกที่ไฮไลต์อยู่ต้องมองเห็นในรายการเสมอ
  useEffect(() => {
    if (!open) return;
    document.getElementById(optId(active))?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, active]);

  function onKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    const key = e.key;
    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
        e.preventDefault();
        openMenu(
          key === 'Home' ? firstEnabled(0, 1) : key === 'End' ? firstEnabled(options.length - 1, -1) : undefined
        );
      } else if (key.length === 1 && key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const hit = typeahead(key);
        if (hit >= 0) openMenu(hit);
      }
      return;
    }
    switch (key) {
      case 'ArrowDown':
        e.preventDefault();
        if (e.altKey) break;
        setActive((a) => firstEnabled(a + 1, 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (e.altKey) {
          choose(active);
          break;
        }
        setActive((a) => firstEnabled(a - 1, -1));
        break;
      case 'Home':
        e.preventDefault();
        setActive(firstEnabled(0, 1));
        break;
      case 'End':
        e.preventDefault();
        setActive(firstEnabled(options.length - 1, -1));
        break;
      case 'PageDown':
        e.preventDefault();
        setActive((a) => firstEnabled(Math.min(options.length - 1, a + 8), 1));
        break;
      case 'PageUp':
        e.preventDefault();
        setActive((a) => firstEnabled(Math.max(0, a - 8), -1));
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        choose(active);
        break;
      case 'Escape':
        // อย่าให้ Esc ไปปิดป๊อปอัปที่ครอบดรอปดาวน์นี้อยู่
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
        break;
      case 'Tab':
        closeMenu();
        break;
      default:
        if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const hit = typeahead(key);
          if (hit >= 0) setActive(hit);
        }
    }
  }

  /** พิมพ์ตัวอักษรต่อกันภายใน 0.6 วิ = ค้นตัวเลือกที่ขึ้นต้นด้วยข้อความนั้น */
  function typeahead(ch: string): number {
    const now = Date.now();
    const buf = now - typed.current.at < 600 ? typed.current.text + ch : ch;
    typed.current = { text: buf, at: now };
    const q = buf.toLocaleLowerCase('th');
    const start = open ? active + (buf.length === 1 ? 1 : 0) : Math.max(0, selectedIndex);
    for (let n = 0; n < options.length; n++) {
      const k = (start + n) % options.length;
      if (!options[k].disabled && options[k].label.toLocaleLowerCase('th').startsWith(q)) return k;
    }
    return -1;
  }

  const menu =
    open && pos
      ? createPortal(
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-labelledby={ariaLabelledBy}
            aria-label={ariaLabelledBy ? undefined : ariaLabel ?? title ?? placeholder}
            // โฟกัสค้างที่ช่องกด — กดเมาส์ในรายการไม่ดึงโฟกัสออก
            onMouseDown={(e) => e.preventDefault()}
            style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
            className="z-[80] animate-fade-in overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface p-1 shadow-pop"
          >
            {options.map((opt, i) => {
              const isSelected = i === selectedIndex;
              const isActive = i === active;
              return (
                <div
                  key={`${opt.value}-${i}`}
                  id={optId(i)}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={opt.disabled || undefined}
                  onMouseEnter={() => !opt.disabled && setActive(i)}
                  onClick={() => choose(i)}
                  className={cx(
                    'flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-control px-3 py-2 text-sm transition-colors',
                    opt.disabled && 'cursor-not-allowed opacity-50',
                    isSelected ? 'font-semibold text-primary-soft-fg' : 'text-fg',
                    isActive ? (isSelected ? 'bg-primary-soft' : 'bg-surface-2') : isSelected ? 'bg-primary-soft/70' : '',
                  )}
                >
                  <span className="min-w-0 break-words">{opt.label}</span>
                  {isSelected && <Check className="h-4 w-4 shrink-0" aria-hidden />}
                </div>
              );
            })}
          </div>,
          document.body
        )
      : null;

  return (
    <div className={cx('relative min-w-0', className)}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? optId(active) : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        title={title}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={onKeyDown}
        onBlur={closeMenu}
        className={cx(
          'flex w-full cursor-pointer items-center justify-between gap-3 text-left disabled:cursor-not-allowed',
          triggerClassName,
        )}
      >
        <span className={cx('min-w-0 truncate', !selected && placeholderMuted && 'text-fg-subtle')}>
          {prefix && selected ? <span className="text-fg-muted">{prefix} </span> : null}
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown
          className={cx('h-4 w-4 shrink-0 text-fg-muted transition-transform duration-200', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {menu}
    </div>
  );
}
