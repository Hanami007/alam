'use client';

import { useEffect } from 'react';
import { ShieldAlert } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { Badge, IconTile, buttonClass } from '@/components/ui/primitives';

export interface ContentWarning {
  message: string;
  bannedWords?: string[];
}

/**
 * pop-up กลางจอเมื่อข้อความมีคำไม่เหมาะสม (API ตอบ code: 'BANNED_WORDS')
 * ใช้ร่วมกันทั้งโพสต์ โพล ความคิดเห็น และประกาศ — เดิมแสดงเป็น toast มุมจอ หายเองใน 3 วินาที
 */
export function ContentWarningModal({ warning, onClose }: { warning: ContentWarning | null; onClose: () => void }) {
  useEffect(() => {
    if (!warning) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [warning, onClose]);

  if (!warning) return null;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] flex animate-fade-in items-center justify-center bg-overlay p-4"
        onClick={onClose}
        role="presentation"
      >
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="content-warning-title"
          aria-describedby="content-warning-desc"
          onClick={(e) => e.stopPropagation()}
          className="max-h-full w-full max-w-sm space-y-4 overflow-y-auto rounded-2xl bg-surface p-6 shadow-pop animate-slide-up"
        >
          <div className="flex items-start gap-3">
            <IconTile icon={ShieldAlert} tone="rose" size="md" />
            <div className="min-w-0 space-y-1">
              <h2 id="content-warning-title" className="text-lg font-bold text-fg">
                พบคำที่ไม่เหมาะสม
              </h2>
              <p id="content-warning-desc" className="text-sm leading-relaxed text-fg-muted">
                {warning.message}
              </p>
            </div>
          </div>
          {warning.bannedWords && warning.bannedWords.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {warning.bannedWords.map((w) => (
                <Badge key={w} tone="danger">
                  {w}
                </Badge>
              ))}
            </div>
          )}
          <div className="flex justify-end pt-2">
            <button type="button" autoFocus onClick={onClose} className={buttonClass('primary', 'md', 'cursor-pointer')}>
              กลับไปแก้ไข
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

/** แปลง response ของ API เป็น ContentWarning ถ้าเป็น error คำต้องห้าม ไม่ใช่คืน null */
export function toContentWarning(data: any): ContentWarning | null {
  if (data?.code !== 'BANNED_WORDS') return null;
  return { message: data.error, bannedWords: data.bannedWords };
}
