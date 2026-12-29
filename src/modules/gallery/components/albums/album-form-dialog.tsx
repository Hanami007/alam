'use client';

import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { FolderPlus, Loader2, PencilLine, X, XCircle } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { IconTile, buttonClass, cx, inputClass } from '@/components/ui/primitives';
import { api, apiErrorMessage } from '@/lib/api-client';
import { FIELD_LIMITS } from '@/lib/field-limits';
import type { AlbumSummary } from '@/modules/gallery/album-types';

export type AlbumFormMode =
  | { kind: 'create'; genNumber: number; genLabel: string }
  | { kind: 'edit'; album: AlbumSummary };

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled])';

/**
 * ฟอร์มสร้าง/แก้ไขอัลบั้ม (ชื่อ ≤ 60 · คำอธิบาย ≤ 200) — server ตรวจซ้ำทุกอย่าง
 * ข้อความ error ของ server (ชื่อซ้ำ 409, คำต้องห้าม 400) แสดงในฟอร์ม ไม่ปิดกล่อง
 * ผู้เรียกควรใส่ key ต่อการเปิดแต่ละครั้ง เพื่อล้างค่าในฟอร์ม
 */
export function AlbumFormDialog({
  mode,
  onClose,
  onSaved,
}: {
  mode: AlbumFormMode;
  onClose: () => void;
  onSaved: (album: AlbumSummary) => void;
}) {
  const ids = useId();
  const initial = mode.kind === 'edit' ? mode.album : null;
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; nameField: boolean } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const desc = description.trim() || null;
      const res =
        mode.kind === 'create'
          ? await api.albums.create({ genNumber: mode.genNumber, name, description: desc })
          : await api.albums.update(mode.album.id, { name, description: desc });
      onSaved(res.album);
    } catch (err) {
      const status = (err as { status?: number }).status;
      setError({
        message: apiErrorMessage(err),
        // 409 = ชื่อซ้ำในรุ่น — ชี้ไปที่ช่องชื่อ
        nameField: status === 409,
      });
    } finally {
      setSaving(false);
    }
  }

  // Tab วนอยู่ในกล่อง (ป๊อปอัปแบบ modal)
  function onKeyDown(e: KeyboardEvent<HTMLFormElement>) {
    if (e.key !== 'Tab') return;
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const title = mode.kind === 'create' ? 'สร้างอัลบั้มใหม่' : 'แก้ไขอัลบั้ม';
  const errorId = `${ids}-error`;

  return (
    <ModalPortal onClose={onClose}>
      <div
        className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-overlay p-4"
        onClick={onClose}
        role="presentation"
      >
        <form
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${ids}-title`}
          onClick={(e) => e.stopPropagation()}
          onSubmit={submit}
          onKeyDown={onKeyDown}
          noValidate
          className="max-h-full w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-surface p-5 shadow-pop sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <IconTile icon={mode.kind === 'create' ? FolderPlus : PencilLine} size="md" />
              <div className="min-w-0">
                <h2 id={`${ids}-title`} className="text-lg font-bold text-fg">
                  {title}
                </h2>
                <p className="text-sm text-fg-muted">
                  {mode.kind === 'create' ? `อัลบั้มของ${mode.genLabel}` : 'เปลี่ยนชื่อหรือคำอธิบายได้ รูปในอัลบั้มยังอยู่ครบ'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิด"
              className="-mr-2 -mt-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor={`${ids}-name`} className="text-sm font-medium text-fg">
                ชื่ออัลบั้ม
              </label>
              <span className="text-xs tabular-nums text-fg-muted" aria-hidden>
                {name.length}/{FIELD_LIMITS.albumName}
              </span>
            </div>
            <input
              id={`${ids}-name`}
              autoFocus
              required
              value={name}
              maxLength={FIELD_LIMITS.albumName}
              onChange={(e) => {
                setName(e.target.value);
                if (error?.nameField) setError(null);
              }}
              placeholder="เช่น รับปริญญา 2559"
              aria-invalid={error?.nameField || undefined}
              aria-describedby={error ? errorId : undefined}
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor={`${ids}-description`} className="text-sm font-medium text-fg">
                คำอธิบาย (ไม่บังคับ)
              </label>
              <span className="text-xs tabular-nums text-fg-muted" aria-hidden>
                {description.length}/{FIELD_LIMITS.albumDescription}
              </span>
            </div>
            <textarea
              id={`${ids}-description`}
              rows={3}
              value={description}
              maxLength={FIELD_LIMITS.albumDescription}
              onChange={(e) => setDescription(e.target.value)}
              className={cx(inputClass, 'block resize-none py-2.5')}
            />
          </div>

          {error && (
            <p id={errorId} role="alert" className="flex items-start gap-2 rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger-fg">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0">{error.message}</span>
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className={buttonClass('secondary', 'md')}>
              ยกเลิก
            </button>
            <button type="submit" disabled={saving || !name.trim()} className={buttonClass('primary', 'md')}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {mode.kind === 'create' ? 'สร้างอัลบั้ม' : 'บันทึก'}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}
