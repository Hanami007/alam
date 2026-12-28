'use client';

import { useState, useSyncExternalStore } from 'react';
import { CheckCircle2, EllipsisVertical, Info, Share, SquarePlus, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';

/**
 * คู่มือ "เพิ่มไปยังหน้าจอโฮม" (ติดตั้งเว็บเป็นไอคอนแอป) — manifest อยู่ที่ app/manifest.ts
 *
 * - Android/Chrome (และ Edge/Chrome บนคอม) ส่ง event beforeinstallprompt มา → มีปุ่ม "ติดตั้งแอป" กดทีเดียว
 * - iPhone/iPad ไม่มี event นี้ ต้องทำเองผ่านปุ่มแชร์ของ Safari → แสดงขั้นตอน
 * - เปิดจากแอป LINE/Facebook/Instagram ติดตั้งไม่ได้ ต้องเปิดในเบราว์เซอร์ก่อน → เตือนไว้บนสุด
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// beforeinstallprompt ยิงครั้งเดียวตอนโหลดหน้า — ต้องดักไว้ตั้งแต่ตอน import (app-shell import ไฟล์นี้ทุกหน้า)
// ไม่ preventDefault: ให้เบราว์เซอร์แสดงแถบชวนติดตั้งของตัวเองได้ตามปกติ แค่เก็บ event ไว้ใช้กับปุ่มของเรา
let deferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    deferredPrompt = e as BeforeInstallPromptEvent;
    promptListeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    promptListeners.forEach((l) => l());
  });
}

function subscribePrompt(listener: () => void) {
  promptListeners.add(listener);
  return () => promptListeners.delete(listener);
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

type Platform = 'ios' | 'android';
const PLATFORMS: readonly Platform[] = ['ios', 'android'];

function detectPlatform(ua: string): Platform {
  // iPadOS 13+ รายงานตัวเองเป็น Macintosh — แยกด้วยจอสัมผัส
  const isIPadOS = /Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1;
  return /iPhone|iPad|iPod/.test(ua) || isIPadOS ? 'ios' : 'android';
}

function inAppBrowserName(ua: string): string | null {
  if (/\bLine\//i.test(ua)) return 'LINE';
  if (/FBAN|FBAV|FB_IAB/.test(ua)) return 'Facebook';
  if (/Instagram/.test(ua)) return 'Instagram';
  return null;
}

const STEPS: Record<Platform, { title: string; steps: { text: string; icon?: React.ReactNode }[] }> = {
  ios: {
    title: 'iPhone / iPad (Safari)',
    steps: [
      { text: 'เปิดเว็บนี้ใน Safari' },
      { text: 'แตะปุ่มแชร์ที่แถบด้านล่าง (หรือด้านบนบน iPad)', icon: <Share className="h-4 w-4" aria-hidden /> },
      { text: 'เลื่อนลงแล้วแตะ “เพิ่มไปยังหน้าจอโฮม”', icon: <SquarePlus className="h-4 w-4" aria-hidden /> },
      { text: 'แตะ “เพิ่ม” มุมขวาบน ไอคอน CSMJUConnect จะอยู่บนหน้าจอโฮม' },
    ],
  },
  android: {
    title: 'Android (Chrome)',
    steps: [
      { text: 'เปิดเว็บนี้ใน Chrome' },
      { text: 'แตะเมนูสามจุดมุมขวาบน', icon: <EllipsisVertical className="h-4 w-4" aria-hidden /> },
      { text: 'แตะ “ติดตั้งแอป” หรือ “เพิ่มลงในหน้าจอหลัก”' },
      { text: 'แตะ “ติดตั้ง” ไอคอน CSMJUConnect จะอยู่บนหน้าจอหลัก' },
    ],
  },
};

export function InstallAppDialog({ onClose }: { onClose: () => void }) {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const [platform, setPlatform] = useState<Platform>(() => detectPlatform(ua));

  function onTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    const i = PLATFORMS.indexOf(platform);
    const next =
      e.key === 'ArrowRight' ? PLATFORMS[(i + 1) % PLATFORMS.length]
      : e.key === 'ArrowLeft' ? PLATFORMS[(i - 1 + PLATFORMS.length) % PLATFORMS.length]
      : e.key === 'Home' ? PLATFORMS[0]
      : e.key === 'End' ? PLATFORMS[PLATFORMS.length - 1]
      : null;
    if (!next) return;
    e.preventDefault();
    setPlatform(next);
    document.getElementById(`install-tab-${next}`)?.focus();
  }
  const [installing, setInstalling] = useState(false);
  const [promptFailed, setPromptFailed] = useState(false);
  const installEvent = useSyncExternalStore(subscribePrompt, () => deferredPrompt, () => null);
  const standalone = useSyncExternalStore(subscribeStandalone, isStandaloneNow, () => false);
  const inApp = inAppBrowserName(ua);

  async function install() {
    if (!installEvent) return;
    setInstalling(true);
    try {
      await installEvent.prompt();
      const { outcome } = await installEvent.userChoice;
      if (outcome === 'accepted') onClose();
    } catch {
      // event ใช้ได้ครั้งเดียว (หรือเบราว์เซอร์แสดงแถบของตัวเองไปแล้ว) — ให้ทำตามขั้นตอนด้านล่างแทน
      setPromptFailed(true);
    } finally {
      deferredPrompt = null;
      setInstalling(false);
    }
  }

  const guide = STEPS[platform];

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-60 flex items-end justify-center bg-slate-900/40 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-app-title"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
          }}
          className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] bg-white shadow-xl animate-slide-up sm:rounded-[28px]"
        >
          <div className="flex items-start gap-3.5 border-b border-slate-100 px-5 py-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-192.png" alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-2xl shadow-sm" />
            <div className="min-w-0 flex-1">
              <h2 id="install-app-title" className="text-base font-extrabold text-slate-900">
                เพิ่ม CSMJUConnect ไปยังหน้าจอโฮม
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                เปิดได้จากไอคอนเหมือนแอป เต็มจอ ไม่ต้องพิมพ์ที่อยู่เว็บ
              </p>
            </div>
            <button
              autoFocus
              onClick={onClose}
              className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-200"
              aria-label="ปิด"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {standalone ? (
              <p className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />
                คุณเปิดจากไอคอนบนหน้าจอโฮมอยู่แล้ว
              </p>
            ) : (
              <>
                {inApp && (
                  <p className="flex gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>
                      ตอนนี้เปิดอยู่ในแอป {inApp} ซึ่งเพิ่มไปยังหน้าจอโฮมไม่ได้ — แตะเมนู (⋯ หรือ ⋮) แล้วเลือก
                      “เปิดในเบราว์เซอร์” / “Open in {platform === 'ios' ? 'Safari' : 'browser'}” ก่อน
                    </span>
                  </p>
                )}

                {installEvent && !promptFailed && (
                  <button
                    type="button"
                    onClick={install}
                    disabled={installing}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl gradient-primary text-sm font-bold text-white shadow-blue-glow transition-opacity hover:opacity-95 active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                  >
                    <SquarePlus className="h-4.5 w-4.5" aria-hidden />
                    {installing ? 'กำลังเปิดหน้าติดตั้ง…' : 'ติดตั้งแอป'}
                  </button>
                )}

                <div>
                  {/* แท็บตามแบบ WAI-ARIA: ลูกศรซ้าย/ขวา (Home/End) สลับแท็บ · Tab เข้าแท็บที่เลือกอยู่แล้วไปเนื้อหา */}
                  <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5" role="tablist" aria-label="เลือกอุปกรณ์">
                    {PLATFORMS.map((p) => (
                      <button
                        key={p}
                        id={`install-tab-${p}`}
                        type="button"
                        role="tab"
                        aria-selected={platform === p}
                        aria-controls="install-tabpanel"
                        tabIndex={platform === p ? 0 : -1}
                        onClick={() => setPlatform(p)}
                        onKeyDown={onTabKeyDown}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                          platform === p ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500 hover:text-slate-700'
                        }`}
                      >
                        {STEPS[p].title}
                      </button>
                    ))}
                  </div>

                  <div id="install-tabpanel" role="tabpanel" aria-labelledby={`install-tab-${platform}`} className="mt-3.5">
                  <ol className="space-y-2.5">
                    {guide.steps.map((step, i) => (
                      <li key={i} className="flex items-start gap-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-extrabold text-indigo-600">
                          {i + 1}
                        </span>
                        <span className="flex flex-1 flex-wrap items-center gap-1.5 pt-0.5 text-sm leading-relaxed text-slate-700">
                          {step.text}
                          {step.icon && (
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-slate-200 bg-white text-indigo-600">
                              {step.icon}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ol>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
