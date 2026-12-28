'use client';

import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * แสดงป๊อปอัปที่ document.body แทนตำแหน่งเดิมใน component
 *
 * `position: fixed` จะอิงกรอบของ ancestor ที่มี transform / filter / backdrop-filter แทนหน้าจอ
 * (เช่น animate-slide-up ที่ fill-mode `both` ทิ้ง transform ค้างไว้หลังเล่นจบ) ฉากหลังมืดของป๊อปอัป
 * เลยคลุมแค่บางส่วนของจอ ไม่คลุมแถบเมนูด้านข้าง — ย้ายไป body จึงคลุมเต็มจอเสมอ
 * และล็อกการเลื่อนหน้าด้านหลังระหว่างที่ป๊อปอัปเปิดอยู่
 *
 * ใช้ครอบ element ตัวนอกสุดของป๊อปอัป (div ที่เป็น `fixed inset-0`)
 */
// ป๊อปอัปซ้อนกันได้ (เช่น รายชื่อคนส่งความรักเปิดทับป๊อปอัปความคิดเห็น) — นับจำนวนที่เปิดอยู่ร่วมกัน
// ล็อกตอนอันแรกเปิด และคืนค่าเดิมตอนอันสุดท้ายปิดเท่านั้น (เดิมแต่ละอันจำค่าของตัวเอง ถ้าปิดพร้อมกันตอนเปลี่ยนหน้า
// ลำดับ cleanup ทำให้อันที่จำ 'hidden' ไว้คืนค่าทีหลัง หน้าใหม่เลยเลื่อนไม่ได้)
let openModalCount = 0;
let overflowBeforeLock = '';

export function ModalPortal({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (openModalCount++ === 0) {
      overflowBeforeLock = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    return () => {
      if (--openModalCount === 0) document.body.style.overflow = overflowBeforeLock;
    };
  }, []);

  // ป๊อปอัปเปิดจากการกดของผู้ใช้เท่านั้น ตอน render ฝั่ง server จึงไม่มีอะไรต้องแสดง
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
