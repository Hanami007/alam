'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { FIELD_LIMITS } from '@/lib/field-limits';

// สูงสุด ~6 บรรทัด แล้วเลื่อนในกล่องแทน กล่องจะได้ไม่ดันฟีดยาวลงไป
const MAX_HEIGHT_PX = 144;
// แสดงตัวนับเมื่อพิมพ์ไปแล้ว 80% — ข้อความสั้นๆ ไม่ต้องเห็นตัวเลขรก
const COUNTER_FROM_RATIO = 0.8;

/** สีตัวนับแบบเดียวกับ charCounterClass ใน feed-list — เหลืองเมื่อใกล้เต็ม (90%) แดงเมื่อเต็ม */
function counterClass(length: number, limit: number) {
  if (length >= limit) return 'font-semibold text-danger-fg';
  if (length >= limit * 0.9) return 'font-medium text-warning-fg';
  return 'text-fg-muted';
}

interface CommentTextareaProps {
  value: string;
  onChange: (value: string) => void;
  /** Enter = ส่ง (Shift+Enter = ขึ้นบรรทัดใหม่) */
  onSubmit: () => void;
  /** Esc — ไม่ส่งมา = ไม่ทำอะไร */
  onCancel?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  className?: string;
  textareaRef?: (el: HTMLTextAreaElement | null) => void;
  /** ปุ่มที่วางทับมุมขวาล่างของกล่อง (ส่ง/สติกเกอร์) — จัดตำแหน่งเทียบกับกล่องพิมพ์ ไม่ใช่ตัวนับ */
  children?: ReactNode;
}

/**
 * กล่องพิมพ์ความคิดเห็นที่ขยายตามข้อความ — เดิมเป็น input บรรทัดเดียว พอให้พิมพ์ได้ 300 ตัว
 * ข้อความจะเลื่อนหายไปทางขวาจนอ่านที่ตัวเองพิมพ์ไม่ได้
 */
export function CommentTextarea({
  value,
  onChange,
  onSubmit,
  onCancel,
  placeholder,
  ariaLabel,
  autoFocus,
  className = '',
  textareaRef,
  children,
}: CommentTextareaProps) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  const limit = FIELD_LIMITS.comment;
  const showCounter = value.length >= limit * COUNTER_FROM_RATIO;

  // เปิดแก้ความคิดเห็นเดิม: วางเคอร์เซอร์ท้ายข้อความ (textarea โฟกัสแล้วเคอร์เซอร์อยู่หน้าสุด)
  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!autoFocus || !el) return;
    el.setSelectionRange(el.value.length, el.value.length);
  }, [autoFocus]);

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
    el.style.overflowY = el.scrollHeight > MAX_HEIGHT_PX ? 'auto' : 'hidden';
  }, [value]);

  return (
    <div>
      <div className="relative">
        <textarea
          ref={(el) => {
            innerRef.current = el;
            textareaRef?.(el);
          }}
          rows={1}
          autoFocus={autoFocus}
          value={value}
          maxLength={limit}
          aria-label={ariaLabel ?? placeholder}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            // isComposing: ระหว่างเลือกคำจากแป้นพิมพ์ภาษาอื่น (IME) Enter คือยืนยันคำ ไม่ใช่ส่ง
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSubmit();
            } else if (e.key === 'Escape' && onCancel) {
              // Esc ยกเลิกการแก้ไขอย่างเดียว — ไม่ปิดป๊อปอัปความคิดเห็นที่ครอบอยู่
              e.stopPropagation();
              onCancel();
            }
          }}
          className={`block w-full resize-none ${className}`}
        />
        {children}
      </div>
      {showCounter && (
        <p
          aria-live="polite"
          className={`mt-1 px-2 text-right text-xs tabular-nums ${counterClass(value.length, limit)}`}
        >
          {value.length}/{limit}
        </p>
      )}
    </div>
  );
}
