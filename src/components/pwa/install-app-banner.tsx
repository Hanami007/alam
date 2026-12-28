'use client';

import { useState, useSyncExternalStore } from 'react';
import { X } from 'lucide-react';
import { InstallAppDialog } from './install-app-dialog';
import { promptInstall, useInstallState } from './install-prompt';

/**
 * แถบชวนติดตั้งแอปบนหน้าฟีด — มือถือเท่านั้น (lg:hidden เหมือนแถบล่างของ app-shell; คอมมีปุ่มในเมนูผู้ใช้แล้ว)
 * ซ่อนเมื่อเปิดจากไอคอนอยู่แล้ว/เพิ่งติดตั้ง หรือผู้ใช้กดปิด (จำในเครื่องถาวร)
 * ปุ่ม "ติดตั้ง" เปิดหน้าต่างติดตั้งของเบราว์เซอร์ทันที · เบราว์เซอร์ที่สั่งจากเว็บไม่ได้ (iPhone, LINE) → "ดูวิธี" เปิดคู่มือ
 */

const DISMISS_KEY = 'csmju:install-banner-dismissed';
let dismissedInMemory = false; // โหมดส่วนตัวที่เขียน localStorage ไม่ได้ — อย่างน้อยซ่อนจนกว่าจะโหลดหน้าใหม่
const dismissListeners = new Set<() => void>();

function readDismissed() {
  if (dismissedInMemory) return true;
  try {
    return window.localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function subscribeDismissed(listener: () => void) {
  dismissListeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    dismissListeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function dismissForever() {
  dismissedInMemory = true;
  try {
    window.localStorage.setItem(DISMISS_KEY, '1');
  } catch {
    // ไม่มีที่เก็บ — ใช้ค่าในหน่วยความจำ
  }
  dismissListeners.forEach((l) => l());
}

export function InstallAppBanner() {
  const { canPrompt, installed } = useInstallState();
  // ฝั่งเซิร์ฟเวอร์ถือว่า "ปิดไว้" → ไม่ render ตอน SSR แล้วค่อยโผล่หลัง hydrate (ไม่มี hydration mismatch)
  const dismissed = useSyncExternalStore(subscribeDismissed, readDismissed, () => true);
  const [guideOpen, setGuideOpen] = useState(false);

  async function install() {
    const outcome = await promptInstall();
    if (outcome === 'unavailable') setGuideOpen(true);
    else if (outcome === 'accepted') dismissForever();
  }

  return (
    <>
      {!installed && !dismissed && (
        <section
          aria-labelledby="install-banner-title"
          // mx-2 sm:mx-4 = ระยะขอบเดียวกับคอลัมน์ฟีด (feed-list: px-2 sm:px-4) ให้ขอบการ์ดตรงกัน
          className="mx-2 mb-4 flex items-center gap-3 rounded-3xl border border-indigo-100 bg-white p-3 pr-2 shadow-xs sm:mx-4 lg:hidden"
        >
          {/* ไอคอนจริงที่จะไปอยู่บนหน้าจอโฮม — ให้เห็นก่อนว่าจะได้อะไร */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/icon-192.png"
            alt=""
            width={44}
            height={44}
            className="h-11 w-11 shrink-0 rounded-2xl shadow-sm"
          />
          <div className="min-w-0 flex-1">
            <p id="install-banner-title" className="text-sm font-extrabold leading-tight text-slate-900">
              ติดตั้งแอปไว้บนหน้าจอ
            </p>
            <p className="mt-0.5 text-xs leading-snug text-slate-500">เปิด CSMJUConnect จากไอคอนได้ทันที</p>
          </div>
          <button
            type="button"
            onClick={install}
            className="shrink-0 rounded-full gradient-primary px-4 py-2 text-xs font-bold text-white shadow-blue-glow transition-transform active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:ring-offset-2"
          >
            {canPrompt ? 'ติดตั้ง' : 'ดูวิธี'}
          </button>
          <button
            type="button"
            onClick={dismissForever}
            aria-label="ซ่อนแถบนี้ ไม่ต้องแสดงอีก"
            className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-200"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </section>
      )}
      {guideOpen && <InstallAppDialog onClose={() => setGuideOpen(false)} />}
    </>
  );
}
