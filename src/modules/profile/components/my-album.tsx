'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, CircleAlert, Images, Loader2, Lock, Tag, Unlock, UserRound, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { IconTile, TILE_TONE, buttonClass, cardClass, cx, type TileTone } from '@/components/ui/primitives';

/**
 * แท็บ "อัลบั้มของฉัน" ในหน้าโปรไฟล์ (เจ้าของเท่านั้น) — ข้อมูลจาก GET /api/user/photos
 * 1. รูปที่รอฉันยอมรับ (มีคนแท็ก)  2. รูปทำเนียบของฉัน (หาจาก NAS อัตโนมัติ)
 * 3. รูปที่มีฉัน (แท็กที่ยอมรับแล้ว)  4. รุ่นที่ปลดล็อกคลังภาพแล้ว
 */

interface AlbumPhoto {
  tagId: number;
  path: string;
  imageUrl: string;
  generation: string | null;
  folder: string;
  taggedByName: string | null;
  createdAt: string;
}

interface AlbumData {
  portrait: { path: string; imageUrl: string } | null;
  taggedPhotos: AlbumPhoto[];
  pendingTags: AlbumPhoto[];
  unlockedGenerations: string[];
}

function photoCaption(p: AlbumPhoto) {
  return [p.generation, p.folder].filter(Boolean).join(' · ') || 'รูปคลังภาพเก่า';
}

/** การ์ดชั้นเดียวของแต่ละหมวด — หัวการ์ด = กล่องไอคอนไล่สีตามความหมาย · ด้านในใช้พื้น surface-2 ไม่ซ้อนกล่องมีกรอบ */
function Section({
  icon,
  tone,
  title,
  subtitle,
  children,
}: {
  icon: typeof Tag;
  tone: TileTone;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cx(cardClass, 'p-4 sm:p-5')}>
      <div className="mb-4 flex items-start gap-2.5">
        <IconTile icon={icon} tone={tone} size="sm" />
        <div className="min-w-0 pt-1">
          <h3 className="text-base font-semibold leading-6 text-fg">{title}</h3>
          {subtitle && <p className="mt-0.5 text-sm text-fg-muted">{subtitle}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

export function MyAlbum({ onCountsChange }: { onCountsChange?: (tagged: number, unlocked: number) => void }) {
  const [data, setData] = useState<AlbumData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyTagId, setBusyTagId] = useState<number | null>(null);
  const [viewing, setViewing] = useState<{ imageUrl: string; caption: string; tag?: AlbumPhoto } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/user/photos');
      const json = await res.json();
      setData(json);
      onCountsChange?.(json.taggedPhotos?.length ?? 0, json.unlockedGenerations?.length ?? 0);
    } catch {
      setError('โหลดอัลบั้มไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [onCountsChange]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดอัลบั้มเมื่อเปิดแท็บ
    load();
  }, [load]);

  async function respond(tag: AlbumPhoto, action: 'accept' | 'decline') {
    setBusyTagId(tag.tagId);
    setError(null);
    try {
      const res = await fetch('/api/gallery/photo-tags', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: tag.tagId, action }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'บันทึกไม่สำเร็จ');
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyTagId(null);
    }
  }

  async function removeTag(tag: AlbumPhoto) {
    if (!window.confirm('เอาแท็กของคุณออกจากรูปนี้?')) return;
    setBusyTagId(tag.tagId);
    try {
      const res = await fetch(`/api/gallery/photo-tags?id=${tag.tagId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'ลบแท็กไม่สำเร็จ');
      setViewing(null);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyTagId(null);
    }
  }

  if (loading) {
    return (
      <div role="status" className={cx(cardClass, 'flex items-center justify-center gap-2 p-12 text-sm text-fg-muted')}>
        <Loader2 className="h-4 w-4 animate-spin text-link" aria-hidden /> กำลังโหลดอัลบั้ม...
      </div>
    );
  }
  if (!data) {
    return (
      <p className="flex items-start gap-2 rounded-card bg-danger-soft p-4 text-sm text-danger-fg">
        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>{error || 'โหลดอัลบั้มไม่สำเร็จ'}</span>
      </p>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {error && (
        <p className="flex items-start gap-2 rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger-fg">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </p>
      )}

      {/* 1. รอยอมรับ — การ์ดเดียว รายการด้านในเป็นพื้น surface-2 (ไม่มีกรอบซ้อน) */}
      {data.pendingTags.length > 0 && (
        <section className={cx(cardClass, 'relative isolate overflow-hidden p-4 sm:p-5')}>
          {/* แสงฟุ้งมุมการ์ด (ตกแต่ง) — ให้รายการที่รอตอบดูเด่นกว่าหมวดอื่น */}
          <span className="pointer-events-none absolute -right-12 -top-14 -z-10 h-40 w-40 rounded-full bg-[#D97706]/15 blur-2xl" aria-hidden />
          <h3 className="flex items-start gap-2.5 text-base font-semibold text-fg">
            <IconTile icon={Tag} tone="amber" size="sm" />
            <span className="pt-1 leading-6">มีคนแท็กคุณ {data.pendingTags.length} รูป — ยืนยันว่าเป็นคุณไหม?</span>
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.pendingTags.map((p) => (
              <div key={p.tagId} className="flex gap-3 rounded-control bg-surface-2 p-3">
                <button
                  type="button"
                  onClick={() => setViewing({ imageUrl: p.imageUrl, caption: photoCaption(p) })}
                  className="group shrink-0 overflow-hidden rounded-control"
                >
                  <img
                    src={p.imageUrl}
                    alt={photoCaption(p)}
                    width={64}
                    height={80}
                    loading="lazy"
                    decoding="async"
                    className="h-20 w-16 rounded-control bg-surface object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </button>
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-sm font-semibold text-fg">{photoCaption(p)}</p>
                    <p className="text-xs text-fg-muted">แท็กโดย {p.taggedByName ?? 'สมาชิก'}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyTagId === p.tagId}
                      onClick={() => respond(p, 'accept')}
                      className={buttonClass('primary', 'sm', 'flex-1 whitespace-nowrap')}
                    >
                      <Check className="h-4 w-4" aria-hidden /> ใช่ ฉันเอง
                    </button>
                    <button
                      type="button"
                      disabled={busyTagId === p.tagId}
                      onClick={() => respond(p, 'decline')}
                      className={buttonClass('secondary', 'sm', 'flex-1 whitespace-nowrap')}
                    >
                      <X className="h-4 w-4" aria-hidden /> ไม่ใช่
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,260px)_1fr]">
        {/* 2. รูปทำเนียบ */}
        <Section icon={UserRound} tone="blue" title="รูปทำเนียบของฉัน" subtitle="หาจากคลังภาพอัตโนมัติด้วยรหัสนักศึกษา">
          {data.portrait ? (
            // กรอบไล่สีโทนเดียวกับกล่องไอคอนหมวด — แบบเดียวกับรูปในหนังสือรุ่น
            <button
              type="button"
              onClick={() => setViewing({ imageUrl: data.portrait!.imageUrl, caption: 'รูปทำเนียบของฉัน' })}
              className={cx('group block w-full rounded-[14px] bg-linear-to-br p-[3px] shadow-card', TILE_TONE.blue)}
            >
              <span className="block overflow-hidden rounded-[11px] bg-surface-2">
                <img
                  src={data.portrait.imageUrl}
                  alt="รูปทำเนียบของฉัน"
                  className="aspect-[3/4] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </span>
            </button>
          ) : (
            <div className="rounded-control bg-surface-2 px-4 py-8 text-center">
              <UserRound className="mx-auto h-8 w-8 text-fg-muted" aria-hidden />
              <p className="mt-2 text-sm text-fg-muted">ยังไม่พบรูปทำเนียบของคุณในคลังภาพ</p>
            </div>
          )}
        </Section>

        {/* 3. รูปที่มีฉัน */}
        <Section icon={Images} tone="cyan" title={`รูปที่มีคุณ (${data.taggedPhotos.length})`} subtitle="รูปจากคลังภาพเก่าที่คุณหรือเพื่อนแท็กไว้">
          {data.taggedPhotos.length === 0 ? (
            <div className="rounded-control bg-surface-2 px-4 py-10 text-center">
              <Images className="mx-auto h-8 w-8 text-fg-muted" aria-hidden />
              <p className="mt-3 text-base font-bold text-fg">ยังไม่มีรูปที่แท็กคุณ</p>
              <p className="mt-1 text-sm text-fg-muted">เปิดรูปในคลังภาพเก่าแล้วกด &ldquo;นี่คือฉัน&rdquo; หรือให้เพื่อนแท็กคุณ</p>
              <Link href="/gallery" className={buttonClass('secondary', 'sm', 'mt-4')}>ไปที่คลังภาพเก่า →</Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {data.taggedPhotos.map((p) => (
                <button
                  key={p.tagId}
                  type="button"
                  onClick={() => setViewing({ imageUrl: p.imageUrl, caption: photoCaption(p), tag: p })}
                  className="group overflow-hidden rounded-control bg-surface-2 text-left transition-shadow duration-200 hover:shadow-card-hover"
                >
                  <span className="block overflow-hidden">
                    <img
                      src={p.imageUrl}
                      alt={photoCaption(p)}
                      width={240}
                      height={320}
                      loading="lazy"
                      decoding="async"
                      className="aspect-[3/4] w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  </span>
                  <span className="line-clamp-2 px-2.5 py-1.5 text-xs text-fg-muted">{photoCaption(p)}</span>
                </button>
              ))}
            </div>
          )}
        </Section>
      </div>

      {/* 4. รุ่นที่ปลดล็อก */}
      <Section icon={Unlock} tone="emerald" title="คลังภาพที่ปลดล็อกแล้ว" subtitle="ตอบคำถามประจำรุ่นถูกแล้ว ดูรูปและแท็กคนในรูปได้">
        {data.unlockedGenerations.length === 0 ? (
          <p className="flex flex-wrap items-center gap-2 rounded-control bg-surface-2 px-4 py-4 text-sm text-fg-muted">
            {/* ยังล็อก = วงเส้นประ + ข้อความ (ปลดล็อกแล้ว = กล่องเขียวไล่สี) */}
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-control" aria-hidden>
              <Lock className="h-4 w-4" />
            </span>
            ยังไม่ได้ปลดล็อกรุ่นไหน — ไปตอบคำถามที่ <Link href="/gallery" className="font-medium text-link hover:underline">คลังภาพเก่า</Link>
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {data.unlockedGenerations.map((g) => (
              <Link
                key={g}
                href="/gallery"
                className="inline-flex min-h-9 items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-3.5 text-sm font-semibold text-fg transition-[background-color,border-color] hover:border-success/50 hover:bg-success-soft"
              >
                <IconTile icon={Unlock} tone="emerald" size="sm" className="h-7! w-7! rounded-lg!" /> {g}
              </Link>
            ))}
          </div>
        )}
      </Section>

      {/* ดูรูปใหญ่ */}
      {viewing && (
        <ModalPortal onClose={() => setViewing(null)}>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 animate-fade-in" onClick={() => setViewing(null)}>
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="my-album-viewer-title"
              className="relative max-h-full w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-surface p-4 shadow-pop"
              onClick={(e) => e.stopPropagation()}
            >
              {/* ปุ่มปิดลอยบนรูป — ใช้ scrim ดำโปร่งแสงให้เห็นชัดบนรูปทุกสี */}
              <button
                type="button"
                onClick={() => setViewing(null)}
                aria-label="ปิด"
                className="absolute right-6 top-6 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/75"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
              <img src={viewing.imageUrl} alt={viewing.caption} className="max-h-[70dvh] w-full rounded-control bg-surface-2 object-contain" />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="min-w-0">
                  <p id="my-album-viewer-title" className="text-base font-bold text-fg">{viewing.caption}</p>
                  {viewing.tag?.taggedByName && <p className="text-sm text-fg-muted">แท็กโดย {viewing.tag.taggedByName}</p>}
                </div>
                {viewing.tag && (
                  <button
                    type="button"
                    disabled={busyTagId === viewing.tag.tagId}
                    onClick={() => removeTag(viewing.tag!)}
                    className={buttonClass('danger', 'sm')}
                  >
                    เอาแท็กออก
                  </button>
                )}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
