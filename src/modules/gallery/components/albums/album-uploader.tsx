'use client';

import { useId, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { CheckCircle2, Clock, Loader2, MinusCircle, X, XCircle } from 'lucide-react';
import { cx } from '@/components/ui/primitives';
import { ApiError, api, apiErrorMessage } from '@/lib/api-client';
import { compressImageToDataUrl } from '@/lib/compress-image';

/** ค่าตามสเปก: เลือกได้ครั้งละ 10 รูป · ไฟล์ต้นฉบับ ≤ 10MB · ย่อให้ด้านยาว ≤ 2048px และ ≤ 1.5MB ก่อนส่ง */
const MAX_FILES = 10;
const MAX_ORIGINAL_BYTES = 10 * 1024 * 1024;
const COMPRESS = { maxSide: 2048, maxBytes: 1.5 * 1024 * 1024 };
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

type Status = 'waiting' | 'compressing' | 'sending' | 'done' | 'error' | 'skipped';

interface UploadItem {
  key: string;
  name: string;
  status: Status;
  error?: string;
}

const STATUS_TEXT: Record<Exclude<Status, 'error'>, string> = {
  waiting: 'รอคิว',
  compressing: 'กำลังย่อ',
  sending: 'กำลังส่ง',
  done: 'เสร็จ',
  skipped: 'ไม่ได้ส่ง',
};

export interface AlbumUploaderHandle {
  /** เปิดหน้าต่างเลือกไฟล์ (ปุ่ม "เพิ่มรูป" อยู่ที่หัวอัลบั้ม) */
  pick: () => void;
}

/**
 * เพิ่มรูปเข้าอัลบั้ม: ตรวจไฟล์ → ย่อในเบราว์เซอร์ → ส่งทีละรูปตามลำดับ (ไม่ส่งพร้อมกัน)
 * แสดงสถานะรายรูป · เจอ 429 (ครบเพดานรายวัน) หยุดรูปที่เหลือทันที · มีรูปเข้าแล้ว → onFinished ให้หน้าอัลบั้มโหลดกริดใหม่
 */
export function AlbumUploader({
  ref,
  albumId,
  onBusyChange,
  onFinished,
}: {
  ref?: Ref<AlbumUploaderHandle>;
  albumId: number;
  onBusyChange: (busy: boolean) => void;
  onFinished: () => void;
}) {
  const ids = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [busy, setBusy] = useState(false);
  // ข้อความระดับการเลือกทั้งชุด: เลือกเกิน 10 รูป / หยุดเพราะครบเพดานรายวัน
  const [notice, setNotice] = useState<string | null>(null);

  useImperativeHandle(ref, () => ({ pick: () => inputRef.current?.click() }), []);

  function patch(key: string, next: Partial<UploadItem>) {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...next } : it)));
  }

  function setRunning(running: boolean) {
    setBusy(running);
    onBusyChange(running);
  }

  async function handleFiles(fileList: FileList | null) {
    const files = Array.from(fileList ?? []);
    if (inputRef.current) inputRef.current.value = '';
    if (files.length === 0 || busy) return;

    if (files.length > MAX_FILES) {
      setItems([]);
      setNotice('เลือกได้ครั้งละไม่เกิน 10 รูป');
      return;
    }

    const stamp = Date.now();
    const batch = files.map((file, i) => {
      const error = !ACCEPTED.includes(file.type)
        ? 'รองรับเฉพาะไฟล์ JPG, PNG หรือ WebP'
        : file.size > MAX_ORIGINAL_BYTES
          ? 'ใหญ่เกิน 10MB'
          : undefined;
      const item: UploadItem = { key: `${stamp}-${i}`, name: file.name, status: error ? 'error' : 'waiting', error };
      return { file, item };
    });
    setItems(batch.map((b) => b.item));
    setNotice(null);
    setRunning(true);

    let uploaded = 0;
    const queue = batch.filter((b) => b.item.status === 'waiting');
    for (let i = 0; i < queue.length; i++) {
      const { file, item } = queue[i];
      patch(item.key, { status: 'compressing' });
      let dataUrl: string;
      try {
        dataUrl = await compressImageToDataUrl(file, COMPRESS);
      } catch (err) {
        patch(item.key, {
          status: 'error',
          error:
            err instanceof Error && err.message === 'too-large'
              ? 'ย่อแล้วยังใหญ่เกินไป ลองใช้รูปอื่น'
              : 'เปิดไฟล์รูปนี้ไม่ได้',
        });
        continue;
      }

      patch(item.key, { status: 'sending' });
      try {
        await api.albums.upload(albumId, dataUrl);
        uploaded += 1;
        patch(item.key, { status: 'done' });
      } catch (err) {
        const message = apiErrorMessage(err);
        patch(item.key, { status: 'error', error: message });
        if (err instanceof ApiError && err.status === 429) {
          // ครบเพดานรายวัน: รูปที่เหลือส่งไปก็ไม่ผ่าน — หยุดทั้งชุด
          const rest = new Set(queue.slice(i + 1).map((q) => q.item.key));
          setItems((prev) => prev.map((it) => (rest.has(it.key) ? { ...it, status: 'skipped' } : it)));
          setNotice(message);
          break;
        }
      }
    }

    setRunning(false);
    if (uploaded > 0) onFinished();
  }

  const doneCount = items.filter((it) => it.status === 'done').length;
  const current = items.find((it) => it.status === 'compressing' || it.status === 'sending');

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      {(items.length > 0 || notice) && (
        <section aria-labelledby={`${ids}-title`} className="space-y-2 border-t border-line pt-4">
          <div className="flex items-center justify-between gap-3">
            <h3 id={`${ids}-title`} className="text-sm font-semibold text-fg">
              เพิ่มรูป
              {items.length > 0 && (
                <span className="ml-1 font-normal tabular-nums text-fg-muted">
                  {' '}
                  เสร็จ {doneCount}/{items.length} รูป
                </span>
              )}
            </h3>
            {!busy && (
              <button
                type="button"
                onClick={() => {
                  setItems([]);
                  setNotice(null);
                }}
                aria-label="ปิดรายการเพิ่มรูป"
                className="-mr-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>

          {/* ประกาศให้โปรแกรมอ่านหน้าจอทีละขั้น ไม่อ่านทั้งรายการทุกครั้งที่สถานะเปลี่ยน */}
          <p className="sr-only" role="status">
            {current
              ? `${STATUS_TEXT[current.status as 'compressing' | 'sending']} ${current.name}`
              : busy || items.length === 0
                ? ''
                : `เสร็จ ${doneCount} จาก ${items.length} รูป`}
          </p>

          {notice && (
            <p role="alert" className="flex items-start gap-2 rounded-control bg-warning-soft px-3 py-2.5 text-sm text-warning-fg">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0">{notice}</span>
            </p>
          )}

          {items.length > 0 && (
            <ul className="divide-y divide-line">
              {items.map((it) => (
                <li key={it.key} className="flex items-start gap-3 py-2 text-sm">
                  <StatusIcon status={it.status} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-fg">{it.name}</p>
                    <p
                      className={cx(
                        'text-xs',
                        it.status === 'error' ? 'text-danger-fg' : it.status === 'done' ? 'text-success-fg' : 'text-fg-muted',
                      )}
                    >
                      {it.status === 'error' ? it.error : STATUS_TEXT[it.status]}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <p className="text-xs text-fg-muted">JPG, PNG หรือ WebP ไฟล์ละไม่เกิน 10MB เลือกได้ครั้งละ 10 รูป ระบบย่อรูปให้ก่อนส่ง</p>
        </section>
      )}
    </>
  );
}

function StatusIcon({ status }: { status: Status }) {
  const cls = 'mt-0.5 h-4 w-4 shrink-0';
  if (status === 'compressing' || status === 'sending') return <Loader2 className={cx(cls, 'animate-spin text-link')} aria-hidden />;
  if (status === 'done') return <CheckCircle2 className={cx(cls, 'text-success-fg')} aria-hidden />;
  if (status === 'error') return <XCircle className={cx(cls, 'text-danger-fg')} aria-hidden />;
  if (status === 'skipped') return <MinusCircle className={cx(cls, 'text-fg-muted')} aria-hidden />;
  return <Clock className={cx(cls, 'text-fg-muted')} aria-hidden />;
}
