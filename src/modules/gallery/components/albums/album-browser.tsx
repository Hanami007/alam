'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Eye, Images, Plus, RefreshCw } from 'lucide-react';
import { PageHeader, buttonClass, cardClass, cx } from '@/components/ui/primitives';
import { SelectMenu } from '@/components/ui/select-menu';
import { api, apiErrorMessage } from '@/lib/api-client';
import { sizedSrc } from '@/lib/image-src';
import type { AlbumListResult, AlbumSummary } from '@/modules/gallery/album-types';
import { AlbumDetail } from './album-detail';
import { AlbumFormDialog } from './album-form-dialog';

/** เปลี่ยน ?gen= / ?album= — null = ลบออกจาก URL · ไม่ส่ง = คงค่าเดิม */
export interface AlbumNav {
  gen?: number | null;
  album?: number | null;
}

type ListState =
  | { gen: number | null; reload: number; data: AlbumListResult; error: null }
  | { gen: number | null; reload: number; data: null; error: { status: number; message: string } };

function isPlainClick(e: MouseEvent) {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/**
 * แท็บอัลบั้มรูป: เลือกรุ่น → การ์ดอัลบั้ม · เปิดอัลบั้ม = ?album=<id> (ปุ่มย้อนกลับของเบราว์เซอร์กลับมาหน้ารวม)
 * สถานะทั้งหมดอยู่ใน URL ที่หน้า /gallery เป็นคนอ่าน — คอมโพเนนต์นี้แค่ขอเปลี่ยนผ่าน onNavigate
 */
export function AlbumBrowser({
  gen,
  albumId,
  hrefFor,
  onNavigate,
}: {
  /** ?gen= (null = รุ่นเริ่มต้นที่ server เลือก: รุ่นของฉัน) */
  gen: number | null;
  /** ?album= */
  albumId: number | null;
  hrefFor: (next: AlbumNav) => string;
  /** state = ข้อมูลที่แนบกับรายการประวัติใหม่ (history.state) */
  onNavigate: (next: AlbumNav, mode: 'push' | 'replace', state?: Record<string, unknown>) => void;
}) {
  const inDetail = albumId !== null;
  const [list, setList] = useState<ListState | null>(null);
  const [reload, setReload] = useState(0);
  const [creating, setCreating] = useState(false);
  const createButtonRef = useRef<HTMLButtonElement>(null);

  // กลับจากหน้าอัลบั้มก็โหลดใหม่ด้วย — จำนวนรูปและปกอาจเปลี่ยน (ระหว่างโหลดแสดงข้อมูลเดิมของรุ่นเดียวกันไว้)
  useEffect(() => {
    if (inDetail) return;
    let alive = true;
    api.albums
      .list(gen ?? undefined)
      .then((data) => alive && setList({ gen, reload, data, error: null }))
      .catch(
        (err) =>
          alive &&
          setList({ gen, reload, data: null, error: { status: err?.status ?? 0, message: apiErrorMessage(err) } })
      );
    return () => {
      alive = false;
    };
  }, [gen, reload, inDetail]);

  function openAlbum(id: number, genNumber: number) {
    // ใส่รุ่นใน URL ด้วยเสมอ (เข้าแท็บครั้งแรกยังไม่มี ?gen=) — ลิงก์ที่คัดลอกไปเปิดได้ตรงรุ่น
    // albumFromList ใน history.state = รายการก่อนหน้าคือหน้ารวมแน่นอน (Next.js เก็บ state นี้ไว้ตอน Back/Forward)
    onNavigate({ album: id, gen: genNumber }, 'push', { albumFromList: true });
    window.scrollTo({ top: 0 });
  }

  // ปุ่ม "กลับ": ย้อนประวัติเฉพาะรายการที่เปิดจากหน้ารวมโดยตรง (ไม่ซ้อนประวัติ)
  // ที่เหลือ — เข้าลิงก์ตรง/โหลดใหม่ หรือสลับแท็บไปแล้วกลับมา (ก่อนหน้าเป็นแท็บคลังภาพเก่า) → แทนที่ด้วยหน้ารวมของรุ่นเดียวกัน
  function backToList(genNumber: number | null) {
    if (window.history.state?.albumFromList === true) window.history.back();
    else onNavigate({ album: null, gen: genNumber ?? gen }, 'replace');
  }

  if (inDetail) {
    return (
      <>
        <PageHeader title="อัลบั้มรูป" />
        <AlbumDetail
          key={albumId}
          albumId={albumId}
          listHref={(genNumber) => hrefFor({ album: null, gen: genNumber ?? gen })}
          onBack={backToList}
          onDeleted={backToList}
        />
      </>
    );
  }

  // ข้อมูลของรุ่นที่เลือกอยู่ (อาจเป็นชุดเดิมระหว่างโหลดใหม่) — เปลี่ยนรุ่นแล้วยังไม่ได้ข้อมูล = โครงร่าง
  const current = list && list.gen === gen ? list : null;
  const data = current?.data ?? null;

  return (
    <div className="space-y-5">
      <PageHeader title="อัลบั้มรูป" />

      {current?.error ? (
        <div className={cx(cardClass, 'flex flex-col items-center gap-3 p-8 text-center sm:p-10')}>
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-fg-muted" aria-hidden>
            <Images className="h-6 w-6" />
          </span>
          <p role="alert" className="text-base font-bold text-fg">
            {current.error.message}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => setReload((n) => n + 1)} className={buttonClass('secondary', 'md')}>
              <RefreshCw className="h-4 w-4" aria-hidden />
              ลองใหม่
            </button>
            {gen !== null && (
              <button type="button" onClick={() => onNavigate({ gen: null }, 'replace')} className={buttonClass('primary', 'md')}>
                ดูรุ่นของฉัน
              </button>
            )}
          </div>
        </div>
      ) : !data ? (
        <div role="status" className="space-y-5">
          <span className="sr-only">กำลังโหลดอัลบั้ม…</span>
          <div className="animate-pulse space-y-5" aria-hidden>
            <div className="h-[4.5rem] rounded-card bg-line" />
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 xl:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="aspect-[4/3] rounded-card bg-line" />
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className={cx(cardClass, 'space-y-3 p-4 sm:p-5')}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-[1_1_16rem] flex-wrap items-center gap-x-3 gap-y-2">
                <h2 id="album-gen-heading" className="text-lg font-bold text-fg">
                  อัลบั้มรูป
                </h2>
                <SelectMenu
                  aria-label="เลือกรุ่น"
                  value={String(data.generation.genNumber)}
                  onChange={(v) => onNavigate({ gen: Number(v), album: null }, 'replace')}
                  options={data.generations.map((g) => ({
                    value: String(g.genNumber),
                    label:
                      g.genNumber === data.myGenNumber
                        ? `${g.label} (รุ่นของฉัน)`
                        : g.albumCount > 0
                          ? `${g.label} (${g.albumCount} อัลบั้ม)`
                          : g.label,
                  }))}
                  className="w-full min-w-0 sm:w-64"
                />
              </div>
              {data.canCreate && data.albums.length > 0 && (
                <button ref={createButtonRef} type="button" onClick={() => setCreating(true)} className={buttonClass('primary', 'md', 'shrink-0')}>
                  <Plus className="h-4 w-4" aria-hidden />
                  สร้างอัลบั้ม
                </button>
              )}
            </div>
            {!data.canCreate && (
              <p className="flex items-start gap-2 rounded-control bg-surface-2 px-3 py-2 text-sm text-fg-muted">
                <Eye className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span className="min-w-0">ดูได้อย่างเดียว — เพิ่มรูปได้เฉพาะรุ่นของคุณ</span>
              </p>
            )}
          </div>

          {data.albums.length === 0 ? (
            <div className={cx(cardClass, 'flex flex-col items-center gap-3 p-8 text-center sm:p-10')}>
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-fg-muted" aria-hidden>
                <Images className="h-6 w-6" />
              </span>
              <p className="text-base font-bold text-fg">
                {data.canCreate ? 'ยังไม่มีอัลบั้ม — สร้างอัลบั้มแรกของรุ่นได้เลย' : 'รุ่นนี้ยังไม่มีอัลบั้ม'}
              </p>
              {data.canCreate && (
                <button ref={createButtonRef} type="button" onClick={() => setCreating(true)} className={buttonClass('primary', 'md')}>
                  <Plus className="h-4 w-4" aria-hidden />
                  สร้างอัลบั้ม
                </button>
              )}
            </div>
          ) : (
            <ul aria-labelledby="album-gen-heading" className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 xl:grid-cols-4">
              {data.albums.map((album) => (
                <li key={album.id}>
                  <AlbumCard
                    album={album}
                    href={hrefFor({ album: album.id, gen: data.generation.genNumber })}
                    onOpen={() => openAlbum(album.id, data.generation.genNumber)}
                  />
                </li>
              ))}
            </ul>
          )}

          {creating && (
            <AlbumFormDialog
              mode={{ kind: 'create', genNumber: data.generation.genNumber, genLabel: data.generation.label }}
              onClose={() => {
                setCreating(false);
                requestAnimationFrame(() => createButtonRef.current?.focus());
              }}
              onSaved={() => {
                setCreating(false);
                setReload((n) => n + 1);
                requestAnimationFrame(() => createButtonRef.current?.focus());
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

/**
 * การ์ดอัลบั้ม: ปกรูปล่าสุด + ชื่อ + จำนวนรูป · ขอบกระดาษซ้อนด้านบนบอกว่าเป็น "ชุดรูป" ไม่ใช่รูปเดี่ยว
 * เป็นลิงก์จริง (เปิดแท็บใหม่ได้) — คลิกธรรมดาเปิดในหน้าเดิมไม่โหลดใหม่
 */
function AlbumCard({ album, href, onOpen }: { album: AlbumSummary; href: string; onOpen: () => void }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        onOpen();
      }}
      className="group relative block rounded-card pt-3"
    >
      {/* กระดาษซ้อน 2 ชั้นโผล่เหนือการ์ด — ตกแต่งอย่างเดียว */}
      <span className="absolute inset-x-6 top-0 h-6 rounded-t-card border border-b-0 border-line bg-surface-2" aria-hidden />
      <span className="absolute inset-x-3 top-1.5 h-6 rounded-t-card border border-b-0 border-line bg-surface shadow-card" aria-hidden />
      {/* ยกทั้งการ์ดตอนชี้ที่ส่วนไหนของลิงก์ก็ได้ (รวมขอบกระดาษซ้อน) — สีและเงาเดียวกับ cardInteractiveClass */}
      <span
        className={cx(
          cardClass,
          'relative block p-2 transition-[translate,box-shadow,border-color] duration-200 group-hover:-translate-y-0.5 group-hover:border-primary/35 group-hover:shadow-card-hover',
        )}
      >
        <span className="relative block aspect-[4/3] overflow-hidden rounded-[10px] bg-surface-2">
          {album.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- รูปจาก /api/uploads/albums (ย่อขนาดด้วย ?w=)
            <img
              src={sizedSrc(album.coverUrl, 320)}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-fg-subtle" aria-hidden>
              <Images className="h-8 w-8" />
            </span>
          )}
        </span>
        <span className="block px-1 pt-2.5 line-clamp-2 break-words text-sm font-semibold leading-snug text-fg">{album.name}</span>
        <span className="block px-1 pb-0.5 pt-0.5 text-xs tabular-nums text-fg-muted">{album.photoCount} รูป</span>
      </span>
    </a>
  );
}
