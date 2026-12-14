'use client';

import { useEffect, useRef } from 'react';

/** ยิงซ้ำเมื่อกลับมาที่แท็บหลังห่างไปนานกว่านี้ (เซิร์ฟเวอร์นับซ้ำได้ทุก 30 นาทีอยู่แล้ว) */
const RECHECK_MS = 30 * 60 * 1000;

/**
 * บันทึก "เข้าใช้ระบบ" เพื่อการวิจัย ทุกครั้งที่เปิดระบบ — ตอนโหลดหน้า และตอนกลับมาที่แท็บที่เปิดค้างไว้
 * (session อยู่ได้ 30 วัน ถ้าบันทึกแค่ตอนกรอกรหัสผ่าน ข้อมูลการเข้าใช้จะหายเกือบหมด)
 * การแจ้งใช้ข้อมูลเพื่อการวิจัยอยู่ในข้อยินยอมตอนสมัคร ไม่มีหน้าต่างประกาศ
 */
export function ResearchTracker() {
  const lastPing = useRef(0);

  useEffect(() => {
    function ping() {
      lastPing.current = Date.now();
      fetch('/api/events/visit', { method: 'POST', keepalive: true }).catch(() => {
        // บันทึกไม่สำเร็จรอบนี้ — ไม่กระทบการใช้งาน
      });
    }
    function onVisible() {
      if (document.visibilityState === 'visible' && Date.now() - lastPing.current > RECHECK_MS) ping();
    }
    ping();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  return null;
}
