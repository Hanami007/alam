'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, EyeOff, Flag, Loader2, Trash2, X, XCircle } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { ReportContentDialog, type ReportTarget } from '@/components/ui/report-content-dialog';
import { buttonClass, cx } from '@/components/ui/primitives';
import { api, apiErrorMessage } from '@/lib/api-client';
import { sizedSrc } from '@/lib/image-src';
import { formatThaiDate } from '@/lib/thai-date';
import type { AlbumPhoto } from '@/modules/gallery/album-types';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** ปุ่มบนพื้นมืดของตัวดูรูป (ข้อยกเว้นสื่อ: พื้นดำทั้งสองธีม แบบตัวดูรูปของคลังภาพเก่า) */
const darkButton =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-white/10 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50';
/** ลูกศรเปลี่ยนรูป — สุดทางแล้วซ่อน (hidden = true) แต่ยังกินที่เดิม รูปไม่ขยับ */
function arrowButton(side: 'left' | 'right', hidden: boolean) {
  return cx(
    'absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80',
    side === 'left' ? 'left-2' : 'right-2',
    hidden && 'pointer-events-none opacity-0',
  );
}

/**
 * ตัวดูรูปเต็มจอของอัลบั้ม: ←/→ เปลี่ยนรูป · Esc ปิด (ModalPortal) · Tab วนอยู่ในกล่อง
 * ลบรูป (ต้องยืนยัน) / รายงานรูป ตามสิทธิ์ที่ server ส่งมากับรูปแต่ละใบ
 * รูปถัดไปยังไม่ได้โหลด (เกินหน้าแรก 60 รูป) → onLoadMore ก่อนแล้วค่อยเลื่อน
 */
export function AlbumLightbox({
  photos,
  index,
  total,
  albumName,
  onIndexChange,
  onClose,
  onDeleted,
  onLoadMore,
}: {
  photos: AlbumPhoto[];
  index: number;
  /** จำนวนรูปทั้งอัลบั้มที่ผู้ใช้คนนี้เห็น (อาจมากกว่าที่โหลดมาแล้ว) */
  total: number;
  albumName: string;
  onIndexChange: (index: number) => void;
  onClose: (photoId: number) => void;
  onDeleted: (photoId: number) => void;
  /** คืน true ถ้าได้รูปเพิ่ม */
  onLoadMore: () => Promise<boolean>;
}) {
  const photo = photos[index];
  const dialogRef = useRef<HTMLDivElement>(null);
  const reportButtonRef = useRef<HTMLButtonElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [confirmFor, setConfirmFor] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [loadingNext, setLoadingNext] = useState(false);
  const [message, setMessage] = useState<{ photoId: number; text: string; ok: boolean } | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const hasPrev = index > 0;
  const hasNext = index < photos.length - 1 || photos.length < total;

  async function goNext() {
    if (loadingNext) return;
    if (index < photos.length - 1) {
      onIndexChange(index + 1);
      return;
    }
    if (photos.length >= total) return;
    setLoadingNext(true);
    try {
      if (await onLoadMore()) onIndexChange(index + 1);
    } catch {
      setMessage({ photoId: photo.id, ok: false, text: 'โหลดรูปถัดไปไม่สำเร็จ' });
    } finally {
      setLoadingNext(false);
    }
  }

  function goPrev() {
    if (hasPrev) onIndexChange(index - 1);
  }

  async function deletePhoto() {
    setDeleting(true);
    try {
      await api.albums.removePhoto(photo.id);
      setConfirmFor(null);
      onDeleted(photo.id);
    } catch (err) {
      setMessage({ photoId: photo.id, ok: false, text: apiErrorMessage(err) });
    } finally {
      setDeleting(false);
    }
  }

  function openReport() {
    const uploader = photo.uploadedBy?.name;
    setReportTarget({
      targetType: 'album_photo',
      targetId: photo.id,
      preview: `รูปในอัลบั้ม "${albumName}"${uploader ? ` เพิ่มโดย ${uploader}` : ''}`,
    });
    // ย้ายโฟกัสเข้ากล่องรายงานที่เปิดทับอยู่ (ตัวเลือกเหตุผลที่เลือกไว้)
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>('[aria-labelledby="report-dialog-title"] input[type="radio"]:checked')?.focus()
    );
  }

  function closeReport() {
    setReportTarget(null);
    requestAnimationFrame(() => reportButtonRef.current?.focus());
  }

  // ←/→ เปลี่ยนรูป และ Tab วนในกล่อง — ฟังทั้งเอกสาร เพราะโฟกัสอาจอยู่ที่ body หลังกดพื้นที่ว่าง
  // ตอนกล่องรายงานเปิดทับ ปล่อยคีย์ทั้งหมดให้กล่องนั้น
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (reportTarget || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    } else if (e.key === 'Tab') {
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!dialog.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyDown(e);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);

  // เปลี่ยนรูปแล้วโฟกัสหลุดไป body (ปุ่มที่กดหายไป: ลบรูปเสร็จ หรือลูกศรสุดทาง) → ดึงกลับมาที่ปุ่มปิด
  const photoId = photo?.id;
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (dialogRef.current && (!active || active === document.body || active.matches(':disabled'))) {
        closeButtonRef.current?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [photoId]);

  if (!photo) return null;

  const uploadedOn = formatThaiDate(new Date(photo.createdAt));
  const confirming = confirmFor === photo.id;
  const photoMessage = message?.photoId === photo.id ? message : null;
  const close = () => onClose(photo.id);

  return (
    <>
      <ModalPortal onClose={close}>
        <div
          className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-black/90 p-3 sm:p-6"
          onClick={close}
          role="presentation"
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={`รูปในอัลบั้ม ${albumName}`}
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-full w-full max-w-5xl flex-col"
          >
            {/* เวทีรูป: ลูกศรซ้าย/ขวาลอยบนขอบรูป · ปุ่มปิดมุมขวาบน */}
            <div className="relative flex min-h-0 items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- รูปจาก /api/uploads/albums (ย่อขนาดด้วย ?w=) */}
              <img
                key={photo.id}
                src={sizedSrc(photo.url, 640)}
                alt={`รูปที่ ${index + 1} จาก ${total} ในอัลบั้ม ${albumName}`}
                width={photo.width || undefined}
                height={photo.height || undefined}
                className="h-auto max-h-[72dvh] w-auto max-w-full rounded-control object-contain"
              />
              <button type="button" onClick={goPrev} disabled={!hasPrev} aria-label="รูปก่อนหน้า" className={arrowButton('left', !hasPrev)}>
                <ChevronLeft className="h-6 w-6" aria-hidden />
              </button>
              <button
                type="button"
                onClick={goNext}
                disabled={!hasNext || loadingNext}
                aria-label="รูปถัดไป"
                className={arrowButton('right', !hasNext)}
              >
                {loadingNext ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <ChevronRight className="h-6 w-6" aria-hidden />}
              </button>
              <button
                ref={closeButtonRef}
                type="button"
                autoFocus
                onClick={close}
                aria-label="ปิดรูป"
                className="absolute right-2 top-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            {/* แถบข้อมูล: คนเพิ่ม + วันที่แบบไทย · ลำดับรูป · ปุ่มตามสิทธิ์ */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-1 text-white">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  <span className="min-w-0 break-words">{photo.uploadedBy?.name || 'ไม่ทราบชื่อ'}</span>
                  {photo.isHidden && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning-fg">
                      <EyeOff className="h-3.5 w-3.5" aria-hidden />
                      ซ่อนอยู่
                    </span>
                  )}
                </p>
                <p className="text-sm text-white/75">
                  {uploadedOn ? `เพิ่มเมื่อ ${uploadedOn}` : ''}
                  <span className="ml-3 tabular-nums">
                    {index + 1} / {total}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {confirming ? (
                  <>
                    <span className="text-sm text-white/90">ลบรูปนี้ถาวร?</span>
                    {/* โฟกัสเริ่มที่ "ยกเลิก" — Enter ค้าง/กดซ้ำต้องไม่ลบรูปทันที
                        key ต่างจากปุ่มฝั่งไม่ยืนยัน: ไม่งั้น React ใช้ <button> เดิมซ้ำ (อัปเดต ไม่ใช่ mount) แล้ว autoFocus ไม่ทำงาน */}
                    <button
                      key="confirm-cancel"
                      type="button"
                      autoFocus
                      onClick={() => {
                        setConfirmFor(null);
                        requestAnimationFrame(() => deleteButtonRef.current?.focus());
                      }}
                      disabled={deleting}
                      className={darkButton}
                    >
                      ยกเลิก
                    </button>
                    <button
                      key="confirm-delete"
                      type="button"
                      onClick={deletePhoto}
                      disabled={deleting}
                      className={buttonClass('danger', 'sm', 'min-h-9')}
                    >
                      {deleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
                      ลบรูป
                    </button>
                  </>
                ) : (
                  <>
                    {photo.canReport && (
                      <button key="report" ref={reportButtonRef} type="button" onClick={openReport} className={darkButton}>
                        <Flag className="h-4 w-4" aria-hidden />
                        รายงานรูปนี้
                      </button>
                    )}
                    {photo.canDelete && (
                      <button key="delete" ref={deleteButtonRef} type="button" onClick={() => setConfirmFor(photo.id)} className={darkButton}>
                        <Trash2 className="h-4 w-4" aria-hidden />
                        ลบรูป
                      </button>
                    )}
                  </>
                )}
              </div>

              {photoMessage && (
                <p
                  role={photoMessage.ok ? 'status' : 'alert'}
                  className={cx(
                    'flex w-full items-start gap-1.5 rounded-control px-3 py-2 text-sm',
                    photoMessage.ok ? 'bg-white/10 text-white' : 'bg-danger-soft text-danger-fg',
                  )}
                >
                  {photoMessage.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  )}
                  <span className="min-w-0">{photoMessage.text}</span>
                </p>
              )}
            </div>
          </div>
        </div>
      </ModalPortal>

      <ReportContentDialog
        key={reportTarget ? `album_photo-${reportTarget.targetId}` : 'closed'}
        target={reportTarget}
        onClose={closeReport}
        onDone={(text) => {
          const photoId = reportTarget?.targetId ?? photo.id;
          closeReport();
          setMessage({ photoId, ok: true, text: text || 'ส่งรายงานแล้ว' });
        }}
      />
    </>
  );
}
