'use client';

import { useState } from 'react';
import { CheckCircle2, EllipsisVertical, Info, Share, SquarePlus, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { buttonClass, cx } from '@/components/ui/primitives';
import { promptInstall, useInstallState } from './install-prompt';

/**
 * คู่มือ "เพิ่มไปยังหน้าจอโฮม" (ติดตั้งเว็บเป็นไอคอนแอป) — manifest อยู่ที่ app/manifest.ts
 * ปุ่มในเมนู/แถบหน้าฟีดเรียก promptInstall() ก่อน เปิดหน้าต่างนี้เมื่อเบราว์เซอร์สั่งติดตั้งจากเว็บไม่ได้ (install-prompt.ts)
 *
 * - Android/Chrome (และ Edge/Chrome บนคอม) ส่ง event beforeinstallprompt มา → มีปุ่ม "ติดตั้งแอป" กดทีเดียว
 * - iPhone/iPad ไม่มี event นี้ ต้องทำเองผ่านปุ่มแชร์ของ Safari → แสดงขั้นตอน
 * - เปิดจากแอป LINE/Facebook/Instagram ติดตั้งไม่ได้ ต้องเปิดในเบราว์เซอร์ก่อน → เตือนไว้บนสุด
 */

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
  const { canPrompt, standalone } = useInstallState();
  const inApp = inAppBrowserName(ua);

  async function install() {
    setInstalling(true);
    const outcome = await promptInstall();
    setInstalling(false);
    if (outcome === 'accepted') onClose();
    // ใช้ไม่ได้ (event ถูกใช้ไปแล้ว/เบราว์เซอร์ไม่ยอม) — ให้ทำตามขั้นตอนด้านล่างแทน
    else if (outcome === 'unavailable') setPromptFailed(true);
  }

  const guide = STEPS[platform];

  return (
    // onClose ที่ ModalPortal = Esc ปิด (เฉพาะป๊อปอัปบนสุด) — เดิมดัก onKeyDown บนกล่อง ใช้ได้แค่ตอนโฟกัสอยู่ในกล่อง
    <ModalPortal onClose={onClose}>
      {/* มือถือ = แผ่นขึ้นจากขอบล่าง · จอ sm+ = กลางจอ (max-h-full ไม่ให้ล้นจอแนวนอนเตี้ยๆ) */}
      <div className="fixed inset-0 z-60 flex items-end justify-center bg-overlay sm:items-center sm:p-4" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-app-title"
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-pop animate-slide-up sm:max-h-full sm:rounded-2xl"
        >
          <div className="flex items-start gap-3.5 border-b border-line px-5 py-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-192.png" alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-2xl shadow-sm" />
            <div className="min-w-0 flex-1">
              <h2 id="install-app-title" className="text-base font-semibold leading-snug text-fg">
                เพิ่ม CSMJUConnect ไปยังหน้าจอโฮม
              </h2>
              <p className="mt-0.5 text-sm leading-relaxed text-fg-muted">
                เปิดได้จากไอคอนเหมือนแอป เต็มจอ ไม่ต้องพิมพ์ที่อยู่เว็บ
              </p>
            </div>
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="-mr-2 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
              aria-label="ปิด"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {standalone ? (
              <p className="flex items-center gap-2 rounded-control bg-success-soft px-3.5 py-3 text-sm font-medium text-success-fg">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />
                คุณเปิดจากไอคอนบนหน้าจอโฮมอยู่แล้ว
              </p>
            ) : (
              <>
                {inApp && (
                  <p className="flex items-start gap-2 rounded-control bg-warning-soft px-3.5 py-3 text-sm leading-relaxed text-warning-fg">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>
                      ตอนนี้เปิดอยู่ในแอป {inApp} ซึ่งเพิ่มไปยังหน้าจอโฮมไม่ได้ — แตะเมนู (⋯ หรือ ⋮) แล้วเลือก
                      “เปิดในเบราว์เซอร์” / “Open in {platform === 'ios' ? 'Safari' : 'browser'}” ก่อน
                    </span>
                  </p>
                )}

                {/* promptInstall ล้าง event ทันทีที่กด — คงปุ่มไว้ระหว่างรอหน้าต่างของเบราว์เซอร์ */}
                {(canPrompt || installing) && !promptFailed && (
                  <button
                    type="button"
                    onClick={install}
                    disabled={installing}
                    className={buttonClass('primary', 'lg', 'w-full')}
                  >
                    <SquarePlus className="h-5 w-5" aria-hidden />
                    {installing ? 'กำลังเปิดหน้าติดตั้ง…' : 'ติดตั้งแอป'}
                  </button>
                )}

                <div>
                  {/* แท็บตามแบบ WAI-ARIA: ลูกศรซ้าย/ขวา (Home/End) สลับแท็บ · Tab เข้าแท็บที่เลือกอยู่แล้วไปเนื้อหา
                      แท็บชั้นรอง (ช่องที่เลือก = พื้น surface แบบแท็บย่อยในร้านแต้ม) — ไม่แย่งสายตาจากปุ่ม "ติดตั้งแอป" ไล่สีด้านบน */}
                  <div className="grid grid-cols-2 gap-1 rounded-full bg-surface-2 p-1" role="tablist" aria-label="เลือกอุปกรณ์">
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
                        className={cx(
                          'flex min-h-10 min-w-0 items-center justify-center rounded-full px-2 text-center text-xs font-semibold leading-tight transition-[background-color,box-shadow,color] sm:text-sm',
                          platform === p ? 'bg-surface text-primary-soft-fg shadow-card' : 'text-fg-muted hover:text-fg',
                        )}
                      >
                        {STEPS[p].title}
                      </button>
                    ))}
                  </div>

                  <div id="install-tabpanel" role="tabpanel" aria-labelledby={`install-tab-${platform}`} className="mt-3.5">
                  <ol className="space-y-2.5">
                    {guide.steps.map((step, i) => (
                      <li key={i} className="flex items-start gap-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold tabular-nums text-primary-soft-fg">
                          {i + 1}
                        </span>
                        <span className="flex flex-1 flex-wrap items-center gap-1.5 pt-0.5 text-sm leading-relaxed text-fg">
                          {step.text}
                          {step.icon && (
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-line bg-surface-2 text-link">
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
