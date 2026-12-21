'use client';

import { useReportWebVitals } from 'next/web-vitals';

const TRACKED = new Set(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']);

/**
 * ส่งค่าความเร็วจากเบราว์เซอร์ผู้ใช้จริง (LCP/INP/CLS + FCP/TTFB) ไปที่ /api/vitals → log ของเซิร์ฟเวอร์
 * ไม่ส่งข้อมูลส่วนตัว: มีแค่ชื่อค่า ตัวเลข ระดับ (good/poor) และ path ที่แทนเลข id ด้วย :id (เช่น /profile/:id)
 * ฟังก์ชันอยู่นอก component = reference ไม่เปลี่ยน ไม่ส่งซ้ำ (ตามเอกสาร useReportWebVitals)
 */
function report(metric: { name: string; value: number; rating?: string }) {
  if (!TRACKED.has(metric.name)) return;
  const body = JSON.stringify({
    name: metric.name,
    value: metric.name === 'CLS' ? Number(metric.value.toFixed(3)) : Math.round(metric.value),
    rating: metric.rating,
    path: window.location.pathname.replace(/\/\d+(?=\/|$)/g, '/:id'),
  });
  // sendBeacon ส่งได้แม้กำลังปิดหน้า (INP/CLS มักรายงานตอนออกจากหน้า) · ไม่มี = ใช้ fetch keepalive
  const blob = new Blob([body], { type: 'application/json' });
  if (!navigator.sendBeacon?.('/api/vitals', blob)) {
    fetch('/api/vitals', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
  }
}

export function WebVitals() {
  useReportWebVitals(report);
  return null;
}
