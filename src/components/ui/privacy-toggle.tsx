'use client';

import { Eye, EyeOff } from 'lucide-react';

/**
 * สวิตช์เปิด/ปิดการแสดงข้อมูลส่วนตัวรายฟิลด์
 * เปิด (Eye "แสดง") = สมาชิกคนอื่นเห็นได้, ปิด (EyeOff "ซ่อน") = เห็นเฉพาะตัวเองและผู้ดูแลระบบ
 * ราง: ปิด = surface-2 ขอบ control · เปิด = primary — มีไอคอนและคำกำกับเสมอ ไม่สื่อสถานะด้วยสีอย่างเดียว
 * ปุ่มกลม: เปิด = on-primary (ขาวทั้งสองโหมด) · ปิด = fg-muted (ถ้าใช้สี surface จะกลืนกับรางทั้งสองโหมด)
 * โฟกัสคีย์บอร์ดใช้เส้น :focus-visible ส่วนกลาง (globals.css)
 */
export function PrivacyToggle({
  visible,
  onChange,
  fieldLabel,
  disabled,
  size = 'sm',
}: {
  visible: boolean;
  onChange: (next: boolean) => void;
  fieldLabel: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
}) {
  const Icon = visible ? Eye : EyeOff;
  const text = visible ? 'แสดง' : 'ซ่อน';
  const md = size === 'md';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={visible}
      aria-label={`${fieldLabel}: ${visible ? 'แสดงต่อสมาชิกคนอื่น' : 'ซ่อนจากสมาชิกคนอื่น'}`}
      title={
        visible
          ? `สมาชิกคนอื่นเห็น${fieldLabel}ของคุณ — กดเพื่อซ่อน`
          : `ซ่อน${fieldLabel}จากสมาชิกคนอื่น — กดเพื่อแสดง`
      }
      disabled={disabled}
      onClick={() => onChange(!visible)}
      className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full font-medium text-fg-muted transition-colors hover:text-fg disabled:cursor-not-allowed disabled:opacity-50 ${
        // เล็ก: กรอบแตะสูง 40px แต่ -my-2 ทำให้กินที่ในแถวเท่าเดิม (24px)
        md ? 'min-h-9 text-sm' : '-my-2 min-h-10 text-xs'
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center rounded-full border p-0.5 transition-colors ${md ? 'h-6 w-11' : 'h-5 w-9'} ${
          visible ? 'border-primary bg-primary' : 'border-control bg-surface-2'
        }`}
      >
        <span
          className={`rounded-full transition-transform ${md ? 'h-4.5 w-4.5' : 'h-3.5 w-3.5'} ${
            visible ? `bg-on-primary ${md ? 'translate-x-5' : 'translate-x-4'}` : 'bg-fg-muted'
          }`}
        />
      </span>
      <span className="inline-flex items-center gap-1">
        <Icon className={md ? 'h-4 w-4' : 'h-3.5 w-3.5'} aria-hidden />
        {text}
      </span>
    </button>
  );
}
