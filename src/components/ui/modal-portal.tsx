'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// ป๊อปอัปซ้อนกันได้ (เช่น รายชื่อคนถูกใจ → โปรไฟล์ฉบับย่อ) — นับจำนวนที่เปิดอยู่
// แล้วปลดล็อกการเลื่อนตอนตัวสุดท้ายปิด ถ้าแต่ละตัวจำค่าเดิมเอง แล้วปิดพร้อมกันผิดลำดับ
// หน้าจะค้าง overflow: hidden เลื่อนไม่ได้
let openCount = 0;
let savedOverflow = '';

// ลำดับป๊อปอัปที่เปิดอยู่ (บนสุด = ตัวท้าย) — Esc ปิดเฉพาะตัวบนสุด
const stack: Array<{ current: (() => void) | undefined }> = [];

function onEscape(e: KeyboardEvent) {
  if (e.key !== 'Escape') return;
  const top = stack[stack.length - 1];
  // รอให้ตัวฟัง Esc อื่นทำงานก่อน: ดรอปดาวน์ในป๊อปอัป (SelectMenu, ตัวเลือกรุ่น) เรียก preventDefault
  // ตอนปิดตัวเอง — ถ้าโดนแล้วไม่ต้องปิดป๊อปอัปทั้งอัน
  setTimeout(() => {
    if (!e.defaultPrevented) top?.current?.();
  }, 0);
}

/**
 * แสดงป๊อปอัปที่ document.body แทนตำแหน่งเดิมใน component
 *
 * `position: fixed` จะอิงกรอบของ ancestor ที่มี transform / filter / backdrop-filter แทนหน้าจอ
 * (เช่น animate-slide-up ที่ fill-mode `both` ทิ้ง transform ค้างไว้หลังเล่นจบ) ฉากหลังมืดของป๊อปอัป
 * เลยคลุมแค่บางส่วนของจอ ไม่คลุมแถบเมนูด้านข้าง — ย้ายไป body จึงคลุมเต็มจอเสมอ
 * และล็อกการเลื่อนหน้าด้านหลังระหว่างที่ป๊อปอัปเปิดอยู่
 *
 * onClose (ไม่บังคับ): กด Esc แล้วปิด — ใส่เฉพาะป๊อปอัปที่ยังไม่ได้ดัก Esc เอง (กันปิดซ้ำสองชั้น)
 *
 * ใช้ครอบ element ตัวนอกสุดของป๊อปอัป (div ที่เป็น `fixed inset-0`)
 */
export function ModalPortal({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (openCount === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      document.addEventListener('keydown', onEscape);
    }
    openCount += 1;
    const entry = closeRef;
    stack.push(entry);
    return () => {
      const i = stack.lastIndexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      openCount -= 1;
      if (openCount === 0) {
        document.body.style.overflow = savedOverflow;
        document.removeEventListener('keydown', onEscape);
      }
    };
  }, []);

  // ป๊อปอัปเปิดจากการกดของผู้ใช้เท่านั้น ตอน render ฝั่ง server จึงไม่มีอะไรต้องแสดง
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
