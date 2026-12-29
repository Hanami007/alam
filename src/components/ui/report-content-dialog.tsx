'use client';

import { useState } from 'react';
import { Flag, Loader2, X } from 'lucide-react';
import { FIELD_LIMITS } from '@/lib/field-limits';
import { ModalPortal } from '@/components/ui/modal-portal';
import { IconTile, buttonClass, cx, inputClass } from '@/components/ui/primitives';

export interface ReportTarget {
  targetType: 'post' | 'poll' | 'comment' | 'album_photo';
  targetId: number;
  preview: string;
}

const REASONS = [
  { value: 'inappropriate', label: 'ถ้อยคำไม่เหมาะสม' },
  { value: 'harassment', label: 'กลั่นแกล้ง / คุกคาม' },
  { value: 'spam', label: 'สแปม / โฆษณา' },
  { value: 'misinformation', label: 'ข้อมูลเท็จ' },
  { value: 'other', label: 'อื่นๆ' },
] as const;

/**
 * กล่องรายงานโพสต์/ความคิดเห็นที่หลุดตัวกรองคำ หรือรูปในอัลบั้ม → POST /api/reports
 * ผู้เรียกควรใส่ key ตามเป้าหมาย (เช่น `${targetType}-${targetId}`) เพื่อล้างฟอร์มทุกครั้งที่เปิดใหม่
 */
export function ReportContentDialog({
  target,
  onClose,
  onDone,
}: {
  target: ReportTarget | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [reason, setReason] = useState<string>('inappropriate');
  const [detail, setDetail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!target) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: target.targetType,
          targetId: target.targetId,
          reason,
          detail: detail.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'ส่งรายงานไม่สำเร็จ');
      onDone(data.message);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalPortal onClose={onClose}>
      <div
        className="fixed inset-0 z-[100] flex animate-fade-in items-center justify-center bg-overlay p-4"
        onClick={onClose}
        role="presentation"
      >
        <form
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-dialog-title"
          onClick={(e) => e.stopPropagation()}
          onSubmit={submit}
          className="max-h-full w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-surface p-6 shadow-pop animate-slide-up"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <IconTile icon={Flag} tone="rose" size="md" />
              <div>
                <h2 id="report-dialog-title" className="text-lg font-bold text-fg">
                  รายงาน{{ post: 'โพสต์', poll: 'โพล', comment: 'ความคิดเห็น', album_photo: 'รูปในอัลบั้ม' }[target.targetType]}
                </h2>
                <p className="text-sm text-fg-muted">ผู้ดูแลระบบจะตรวจสอบและซ่อนหรือลบหากไม่เหมาะสม</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิด"
              className="-mr-2 -mt-2 inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>

          {/* ข้อความที่ถูกรายงาน — แสดงแบบคำพูดยกมา (เส้นซ้าย) เหมือนในคิวรายงานของแอดมิน */}
          <p className="line-clamp-3 break-words border-l-2 border-primary/40 pl-3 text-sm text-fg">
            {target.preview}
          </p>

          <fieldset className="space-y-1">
            <legend className="mb-1.5 text-sm font-medium text-fg">เหตุผล</legend>
            {REASONS.map((r) => (
              <label
                key={r.value}
                className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-control px-3 py-2 text-sm transition-colors ${
                  reason === r.value ? 'bg-primary-soft font-medium text-primary-soft-fg' : 'text-fg hover:bg-surface-2'
                }`}
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={r.value}
                  checked={reason === r.value}
                  onChange={() => setReason(r.value)}
                  className="h-4 w-4 shrink-0 accent-primary"
                />
                {r.label}
              </label>
            ))}
          </fieldset>

          <div className="space-y-1.5">
            <label htmlFor="report-detail" className="block text-sm font-medium text-fg">
              รายละเอียดเพิ่มเติม (ไม่บังคับ)
            </label>
            <textarea
              id="report-detail"
              rows={2}
              maxLength={FIELD_LIMITS.reportDetail}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              className={cx(inputClass, 'block resize-none py-2.5')}
            />
          </div>

          {error && <p className="text-sm text-danger-fg">{error}</p>}

          {/* ส่งรายงานไม่ใช่การลบ (ย้อนกลับไม่ได้) จึงเป็นปุ่มหลัก ไม่ใช่สีแดง */}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className={buttonClass('secondary', 'md', 'cursor-pointer')}>
              ยกเลิก
            </button>
            <button type="submit" disabled={submitting} className={buttonClass('primary', 'md', 'cursor-pointer')}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              ส่งรายงาน
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}
