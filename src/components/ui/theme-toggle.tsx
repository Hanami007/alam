'use client';

import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { applyThemePreference, readThemePreference, type ThemePreference } from './theme';

const OPTIONS: { value: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'สว่าง', Icon: Sun },
  { value: 'dark', label: 'มืด', Icon: Moon },
  { value: 'system', label: 'ตามเครื่อง', Icon: Monitor },
];

/** ตัวเลือกธีม 3 ทาง (radio group) — ใช้ในเมนูผู้ใช้ */
export function ThemeToggle() {
  const [pref, setPref] = useState<ThemePreference>('system');

  useEffect(() => {
    // อ่านค่าหลัง mount เท่านั้น (เซิร์ฟเวอร์ไม่รู้ localStorage)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPref(readThemePreference());
  }, []);

  useEffect(() => {
    if (pref !== 'system') return;
    // ตามเครื่อง: เปลี่ยนตามทันทีเมื่อผู้ใช้สลับโหมดที่ระบบปฏิบัติการ
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemePreference('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [pref]);

  const choose = (value: ThemePreference) => {
    setPref(value);
    applyThemePreference(value);
  };

  return (
    <div role="radiogroup" aria-label="ธีมการแสดงผล" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = pref === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => choose(value)}
            // ไอคอนบน ตัวหนังสือล่าง — พอดีแถบเมนูข้างที่แคบ (กว้าง ~200px) โดยไม่ตกบรรทัด
            className={`flex min-h-12 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-[10px] px-1 text-xs font-medium transition-[background-color,color,box-shadow] ${
              active ? 'bg-brand font-semibold text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface hover:text-fg'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}
