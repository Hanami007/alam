'use client';

import { useSyncExternalStore } from 'react';

/**
 * ตัวกลางของ "ติดตั้งแอป" (PWA) — ใช้ร่วมกันโดยปุ่มในเมนู (app-shell), แถบชวนติดตั้งหน้าฟีด และหน้าต่างคู่มือ
 *
 * - Android/Chrome, Edge, Samsung Internet และ Chrome/Edge บนคอม ส่ง event beforeinstallprompt มา
 *   → promptInstall() เปิดหน้าต่างติดตั้งของเบราว์เซอร์ได้ทันที (ผู้ใช้ยังต้องกด "ติดตั้ง" ของเบราว์เซอร์เอง ข้ามไม่ได้)
 * - iPhone/iPad, Firefox และเบราว์เซอร์ในแอป LINE/Facebook ไม่มี event นี้ → ผู้เรียกเปิดหน้าต่างคู่มือแทน
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

// beforeinstallprompt ยิงครั้งเดียวตอนโหลดหน้า — ต้องดักไว้ตั้งแต่ตอน import (app-shell import ไฟล์นี้ทุกหน้า)
// ไม่ preventDefault: ให้ Chrome แสดงแถบชวนติดตั้งของตัวเองได้ตามปกติ แค่เก็บ event ไว้ใช้กับปุ่มของเรา
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedThisSession = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    deferredPrompt = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedThisSession = true;
    notify();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function subscribeStandalone(listener: () => void) {
  const mq = window.matchMedia('(display-mode: standalone)');
  mq.addEventListener('change', listener);
  return () => mq.removeEventListener('change', listener);
}

function isStandaloneNow() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    // Safari บน iOS ใช้ navigator.standalone แทน display-mode
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

/**
 * เปิดหน้าต่างติดตั้งของเบราว์เซอร์ — ต้องเรียกตรงจาก handler ของการกด (เบราว์เซอร์ต้องการ user gesture)
 * 'unavailable' = เบราว์เซอร์นี้สั่งติดตั้งจากเว็บไม่ได้ (หรือ event ถูกใช้ไปแล้ว) → ให้ผู้เรียกเปิดคู่มือแทน
 */
export async function promptInstall(): Promise<InstallOutcome> {
  const event = deferredPrompt;
  if (!event) return 'unavailable';
  // event ใช้ได้ครั้งเดียว — ล้างก่อน await (เรียก prompt() แบบ sync ในจังหวะเดียวกับการกด)
  deferredPrompt = null;
  notify();
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    return outcome;
  } catch {
    // เบราว์เซอร์แสดงแถบติดตั้งของตัวเองไปแล้ว หรือไม่ยอมเปิดซ้ำ
    return 'unavailable';
  }
}

/** สถานะติดตั้ง: canPrompt = กดแล้วเด้งหน้าต่างติดตั้งได้เลย · installed = เปิดจากไอคอนอยู่ หรือเพิ่งติดตั้งในรอบนี้ */
export function useInstallState() {
  const canPrompt = useSyncExternalStore(subscribe, () => deferredPrompt !== null, () => false);
  const justInstalled = useSyncExternalStore(subscribe, () => installedThisSession, () => false);
  const standalone = useSyncExternalStore(subscribeStandalone, isStandaloneNow, () => false);
  return { canPrompt, standalone, installed: standalone || justInstalled };
}
