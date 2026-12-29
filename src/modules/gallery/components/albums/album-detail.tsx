'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { ArrowLeft, EyeOff, ImagePlus, Images, Loader2, PencilLine, RefreshCw, Trash2, XCircle } from 'lucide-react';
import { Badge, buttonClass, cardClass, cx } from '@/components/ui/primitives';
import { api, apiErrorMessage } from '@/lib/api-client';
import { sizedSrc } from '@/lib/image-src';
import type { AlbumPhoto, AlbumPhotoPage } from '@/modules/gallery/album-types';
import { AlbumFormDialog } from './album-form-dialog';
import { AlbumLightbox } from './album-lightbox';
import { AlbumUploader, type AlbumUploaderHandle } from './album-uploader';

type DetailState =
  | { status: 'loading' }
  | { status: 'error'; httpStatus: number; message: string }
  | { status: 'ready'; album: AlbumPhotoPage['album']; canUpload: boolean; total: number; photos: AlbumPhoto[]; pages: number };

/** รวมรูปหน้าถัดไปเข้ากับที่มีอยู่ — ตัดตัวซ้ำ (offset เลื่อนได้ถ้ามีคนเพิ่ม/ลบรูประหว่างโหลด) */
function mergePhotos(current: AlbumPhoto[], next: AlbumPhoto[]) {
  const seen = new Set(current.map((p) => p.id));
  return [...current, ...next.filter((p) => !seen.has(p.id))];
}

/** คลิกธรรมดาเท่านั้นที่เปลี่ยนมุมมองในหน้า — Ctrl/⌘/กลางเมาส์ ปล่อยให้เปิดแท็บใหม่ตามลิงก์ */
function isPlainClick(e: MouseEvent) {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/** หน้าในอัลบั้ม: หัวอัลบั้ม + ปุ่มตามสิทธิ์ · กริดรูปหน้าละ 60 · ตัวดูรูปเต็มจอ */
export function AlbumDetail({
  albumId,
  listHref,
  onBack,
  onDeleted,
}: {
  albumId: number;
  listHref: (genNumber: number | null) => string;
  onBack: (genNumber: number | null) => void;
  onDeleted: (genNumber: number | null) => void;
}) {
  const [state, setState] = useState<DetailState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const uploaderRef = useRef<AlbumUploaderHandle>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  // จำนวนหน้าที่โหลดอยู่ล่าสุด — refresh หลังอัปโหลด/ลบ เรียกจาก callback ที่จับ state เก่าไว้
  const pagesRef = useRef(1);
  // ลำดับคำขอ refresh/loadMore — ใช้ผลเฉพาะคำขอล่าสุด (ลบรูปติดกันเร็ว ๆ ผลเก่ากลับมาทีหลังจะพารูปที่ลบแล้วกลับมา)
  const requestSeq = useRef(0);

  useEffect(() => {
    if (state.status === 'ready') pagesRef.current = state.pages;
  }, [state]);

  useEffect(() => {
    let alive = true;
    api.albums
      .photos(albumId, 1)
      .then((res) => {
        if (!alive) return;
        setState({ status: 'ready', album: res.album, canUpload: res.canUpload, total: res.total, photos: res.photos, pages: 1 });
      })
      .catch((err) => {
        if (!alive) return;
        setState({ status: 'error', httpStatus: err?.status ?? 0, message: apiErrorMessage(err, 'โหลดอัลบั้มไม่สำเร็จ') });
      });
    return () => {
      alive = false;
    };
  }, [albumId, reloadKey]);

  /** โหลดทุกหน้าที่เปิดอยู่ใหม่ — หลังอัปโหลด/ลบรูป (จำนวน ปก และลำดับหน้าเปลี่ยน) */
  async function refresh() {
    const seq = ++requestSeq.current;
    try {
      const pages: AlbumPhotoPage[] = [];
      // fresh: ห้ามรับผลของคำขอเดียวกันที่ยิงไปก่อนการแก้ไขนี้ (getShared แชร์ GET ที่ยังค้าง)
      for (let p = 1; p <= pagesRef.current; p++) pages.push(await api.albums.photos(albumId, p, { fresh: true }));
      if (seq !== requestSeq.current) return; // มี refresh/loadMore ที่ใหม่กว่าแล้ว
      const last = pages[pages.length - 1];
      setState({
        status: 'ready',
        album: last.album,
        canUpload: last.canUpload,
        total: last.total,
        photos: pages.reduce<AlbumPhoto[]>((all, page) => mergePhotos(all, page.photos), []),
        pages: pages.length,
      });
    } catch {
      // โหลดใหม่ไม่ได้ (เช่นเน็ตหลุด) — คงกริดเดิมไว้ ดีกว่าล้างทิ้ง
    }
  }

  /** โหลดหน้าถัดไป — คืน true ถ้าได้รูปเพิ่ม (ตัวดูรูปใช้ตัดสินว่าเลื่อนไปรูปถัดไปได้ไหม) */
  async function loadMore(): Promise<boolean> {
    if (state.status !== 'ready' || loadingMore) return false;
    const seq = ++requestSeq.current;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const next = await api.albums.photos(albumId, state.pages + 1);
      if (seq !== requestSeq.current) return false; // refresh ที่ใหม่กว่าโหลดหน้าที่เปิดอยู่ใหม่แล้ว
      setState((prev) =>
        prev.status === 'ready'
          ? { ...prev, total: next.total, pages: prev.pages + 1, photos: mergePhotos(prev.photos, next.photos) }
          : prev
      );
      return next.photos.length > 0;
    } catch (err) {
      if (seq !== requestSeq.current) return false;
      setMoreError(apiErrorMessage(err));
      throw err;
    } finally {
      setLoadingMore(false);
    }
  }

  async function deleteAlbum() {
    if (state.status !== 'ready') return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.albums.remove(albumId);
      onDeleted(state.album.generation.genNumber);
    } catch (err) {
      setDeleteError(apiErrorMessage(err));
      setDeleting(false);
    }
  }

  function closeLightbox(photoId: number | null) {
    setLightboxIndex(null);
    // คืนโฟกัสให้รูปที่ดูอยู่ล่าสุดในกริด (รูปถูกลบไปแล้ว → หัวอัลบั้ม)
    requestAnimationFrame(() => {
      const thumb = photoId === null ? null : document.querySelector<HTMLElement>(`[data-album-photo="${photoId}"]`);
      (thumb ?? headingRef.current)?.focus();
    });
  }

  function handlePhotoDeleted(photoId: number) {
    if (state.status !== 'ready') return;
    const remaining = state.photos.filter((p) => p.id !== photoId).length;
    setState((prev) =>
      prev.status === 'ready'
        ? { ...prev, photos: prev.photos.filter((p) => p.id !== photoId), total: Math.max(0, prev.total - 1) }
        : prev
    );
    // รูปที่ลบออกจากทั้งตัวดูรูปและกริด — ยังมีรูปเหลือ = แสดงรูปที่เลื่อนขึ้นมาแทนที่
    if (remaining === 0) closeLightbox(null);
    else setLightboxIndex((i) => (i === null ? null : Math.min(i, remaining - 1)));
    void refresh();
  }

  function cancelDelete() {
    setConfirmDelete(false);
    requestAnimationFrame(() => deleteButtonRef.current?.focus());
  }

  if (state.status === 'loading') {
    return (
      <div role="status" className="space-y-4">
        <span className="sr-only">กำลังโหลดอัลบั้ม…</span>
        <div className="animate-pulse space-y-4" aria-hidden>
          <div className="h-36 rounded-card bg-line" />
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2 lg:grid-cols-6">
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className="aspect-square rounded-control bg-line" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    const missing = state.httpStatus === 404 || state.httpStatus === 403;
    return (
      <div className={cx(cardClass, 'flex flex-col items-center gap-3 p-8 text-center sm:p-10')}>
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-fg-muted" aria-hidden>
          <Images className="h-6 w-6" />
        </span>
        <div role="alert">
          <p className="text-base font-bold text-fg">{state.message}</p>
          <p className="mt-1 text-sm text-fg-muted">
            {missing ? 'อัลบั้มอาจถูกลบไปแล้ว หรือลิงก์ไม่ถูกต้อง' : 'ตรวจการเชื่อมต่อแล้วลองใหม่อีกครั้ง'}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {!missing && (
            <button
              type="button"
              onClick={() => {
                setState({ status: 'loading' });
                setReloadKey((k) => k + 1);
              }}
              className={buttonClass('secondary', 'md')}
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
              ลองใหม่
            </button>
          )}
          <a
            href={listHref(null)}
            onClick={(e) => {
              if (!isPlainClick(e)) return;
              e.preventDefault();
              onBack(null);
            }}
            className={buttonClass('primary', 'md')}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            กลับไปหน้ารวมอัลบั้ม
          </a>
        </div>
      </div>
    );
  }

  const { album, photos, total, canUpload } = state;
  const genNumber = album.generation.genNumber;

  return (
    <div className="space-y-4">
      <section aria-labelledby="album-detail-title" className={cx(cardClass, 'space-y-4 p-4 sm:p-5')}>
        <a
          href={listHref(genNumber)}
          onClick={(e) => {
            if (!isPlainClick(e)) return;
            e.preventDefault();
            onBack(genNumber);
          }}
          aria-label={`กลับไปอัลบั้มทั้งหมดของ${album.generation.label}`}
          className="-ml-1 inline-flex min-h-8 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          กลับ
        </a>

        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-[1_1_18rem]">
            <h2 id="album-detail-title" ref={headingRef} tabIndex={-1} className="break-words text-xl font-bold leading-snug text-fg">
              {album.name}
            </h2>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-fg-muted">
              <span className="font-semibold tabular-nums text-fg">{total} รูป</span>
              {album.createdBy && <span>สร้างโดย {album.createdBy.name}</span>}
              <span>{album.generation.label}</span>
            </p>
            {album.description && (
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-fg">{album.description}</p>
            )}
          </div>

          {(canUpload || album.canEdit || album.canDelete) && (
            <div className="flex flex-wrap gap-2">
              {canUpload && (
                <button
                  type="button"
                  onClick={() => uploaderRef.current?.pick()}
                  disabled={uploading}
                  className={buttonClass('primary', 'md')}
                >
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ImagePlus className="h-4 w-4" aria-hidden />}
                  เพิ่มรูป
                </button>
              )}
              {album.canEdit && (
                <button ref={editButtonRef} type="button" onClick={() => setEditing(true)} className={buttonClass('secondary', 'md')}>
                  <PencilLine className="h-4 w-4" aria-hidden />
                  แก้ไข
                </button>
              )}
              {album.canDelete && (
                <button
                  ref={deleteButtonRef}
                  type="button"
                  onClick={() => {
                    setConfirmDelete(true);
                    setDeleteError(null);
                  }}
                  disabled={confirmDelete}
                  className={buttonClass('secondary', 'md')}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                  ลบอัลบั้ม
                </button>
              )}
            </div>
          )}
        </div>

        {confirmDelete && (
          <div role="group" aria-labelledby="album-delete-question" className="space-y-3 rounded-control bg-danger-soft px-3 py-3 sm:px-4">
            <p id="album-delete-question" className="text-sm font-medium text-danger-fg">
              ลบอัลบั้ม &quot;{album.name}&quot; พร้อมรูปทั้งหมด {total} รูป? ลบแล้วกู้คืนไม่ได้
            </p>
            {deleteError && (
              <p role="alert" className="flex items-start gap-1.5 text-sm text-danger-fg">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span className="min-w-0">{deleteError}</span>
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {/* โฟกัสเริ่มที่ "ยกเลิก" — Enter ค้าง/กดซ้ำต้องไม่ลบทั้งอัลบั้มที่กู้คืนไม่ได้ */}
              <button type="button" autoFocus onClick={cancelDelete} disabled={deleting} className={buttonClass('secondary', 'sm')}>
                ยกเลิก
              </button>
              <button type="button" onClick={deleteAlbum} disabled={deleting} className={buttonClass('danger', 'sm')}>
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
                ลบอัลบั้ม
              </button>
            </div>
          </div>
        )}

        {canUpload && (
          <AlbumUploader ref={uploaderRef} albumId={albumId} onBusyChange={setUploading} onFinished={() => void refresh()} />
        )}
      </section>

      {photos.length === 0 ? (
        <div className={cx(cardClass, 'flex flex-col items-center gap-2 p-8 text-center sm:p-10')}>
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-fg-muted" aria-hidden>
            <Images className="h-6 w-6" />
          </span>
          <p className="text-base font-bold text-fg">อัลบั้มนี้ยังไม่มีรูป</p>
          <p className="text-sm text-fg-muted">
            {canUpload ? 'กด "เพิ่มรูป" เลือกได้ครั้งละ 10 รูป ไฟล์ละไม่เกิน 10MB' : 'เพื่อนในรุ่นนี้ยังไม่ได้เพิ่มรูป'}
          </p>
        </div>
      ) : (
        <ul aria-label={`รูปในอัลบั้ม ${album.name}`} className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2 lg:grid-cols-6">
          {photos.map((photo, i) => (
            <li key={photo.id}>
              <button
                type="button"
                data-album-photo={photo.id}
                onClick={() => setLightboxIndex(i)}
                aria-label={`ดูรูปที่ ${i + 1}${photo.uploadedBy ? ` เพิ่มโดย ${photo.uploadedBy.name}` : ''}${photo.isHidden ? ' (ซ่อนอยู่)' : ''}`}
                className="group relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-control bg-surface-2"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- รูปจาก /api/uploads/albums (ย่อขนาดด้วย ?w=) */}
                <img
                  src={sizedSrc(photo.url, 160)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className={cx(
                    'h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]',
                    photo.isHidden && 'opacity-60',
                  )}
                />
                {photo.isHidden && (
                  <Badge tone="warning" className="absolute left-1.5 top-1.5 font-semibold">
                    <EyeOff className="h-3.5 w-3.5" aria-hidden />
                    ซ่อนอยู่
                  </Badge>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {photos.length < total && (
        <div className="flex flex-col items-center gap-2">
          <button type="button" onClick={() => void loadMore().catch(() => {})} disabled={loadingMore} className={buttonClass('secondary', 'md')}>
            {loadingMore && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            โหลดเพิ่ม
          </button>
          <p className="text-xs tabular-nums text-fg-muted">
            แสดง {photos.length} จาก {total} รูป
          </p>
          {moreError && (
            <p role="alert" className="text-sm text-danger-fg">
              {moreError}
            </p>
          )}
        </div>
      )}

      {lightboxIndex !== null && photos[lightboxIndex] && (
        <AlbumLightbox
          photos={photos}
          index={lightboxIndex}
          total={total}
          albumName={album.name}
          onIndexChange={setLightboxIndex}
          onClose={closeLightbox}
          onDeleted={handlePhotoDeleted}
          onLoadMore={loadMore}
        />
      )}

      {editing && (
        <AlbumFormDialog
          mode={{ kind: 'edit', album }}
          onClose={() => {
            setEditing(false);
            requestAnimationFrame(() => editButtonRef.current?.focus());
          }}
          onSaved={(saved) => {
            setEditing(false);
            setState((prev) => (prev.status === 'ready' ? { ...prev, album: { ...prev.album, ...saved } } : prev));
            requestAnimationFrame(() => editButtonRef.current?.focus());
          }}
        />
      )}
    </div>
  );
}
