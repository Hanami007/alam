'use client';

import { useLayoutEffect, useRef, useState } from 'react';

interface ExpandableTextProps {
  text: string;
  /** คลาสของย่อหน้า (ขนาดตัวอักษร สี ระยะบรรทัด) */
  className?: string;
}

/**
 * เนื้อหาโพสต์ในฟีด — ยาวเกิน 6 บรรทัดตัดไว้พร้อมปุ่ม "อ่านต่อ"
 * เนื้อหาโพสต์ยาวได้ถึง 1000 ตัวอักษรแล้ว (เดิม 250) ถ้าแสดงเต็มทุกโพสต์ โพสต์เดียวกินทั้งจอ
 * ปุ่มขึ้นเฉพาะข้อความที่ถูกตัดจริง (วัดจากความสูงที่แสดงผล ไม่ใช่นับตัวอักษร — จอแคบตัดเร็วกว่า)
 */
export function ExpandableText({ text, className = '' }: ExpandableTextProps) {
  const ref = useRef<HTMLParagraphElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const measure = () => setClamped(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <div>
      <p ref={ref} className={`whitespace-pre-line break-words ${expanded ? '' : 'line-clamp-6'} ${className}`}>
        {text}
      </p>
      {(clamped || expanded) && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          // เป้ากดสูง 40px แต่ -my/-mx ชดเชยไว้ ข้อความยังอยู่ตำแหน่งเดิม (ชิดซ้ายตรงกับเนื้อหา) ไม่ดันเลย์เอาต์
          className="-mx-2 -my-1.5 flex min-h-10 w-fit items-center rounded-full px-2 text-sm font-semibold text-link hover:underline"
        >
          {expanded ? 'ย่อ' : 'อ่านต่อ'}
        </button>
      )}
    </div>
  );
}
