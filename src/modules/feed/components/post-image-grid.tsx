'use client';

import { useEffect, useState } from 'react';
import { sizedSrc } from '@/lib/image-src';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';

/**
 * รูปในการ์ดโพสต์ — แสดงตามสัดส่วนจริงทุกรูป ไม่ครอป ไม่ขยายเกินขนาดไฟล์
 * 1 รูป: กว้างได้เต็มการ์ด สูงไม่เกิน 85% ของจอ (รูปยาวมากจะแคบลงแทนการตัด — เห็นทั้งรูปในจอเดียว)
 * หลายรูป: เรียงเป็นแถว แถวละ 2 รูป (จำนวนคี่ = รูปแรกเต็มแถว) ทุกรูปในแถวสูงเท่ากัน
 *   ความกว้างแบ่งตามสัดส่วนของแต่ละรูป จึงไม่มีส่วนไหนถูกตัด (justified layout แบบอัลบั้มรูป)
 * กดรูปเพื่อดูขนาดใหญ่ เลื่อนดูรูปถัดไปได้ด้วยปุ่มหรือลูกศรบนคีย์บอร์ด
 */
export function PostImageGrid({ images, title }: { images: string[]; title: string }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  // อัตราส่วนกว้าง/สูงของแต่ละรูป รู้หลังโหลดเสร็จ (ระหว่างรอใช้ 1 = สี่เหลี่ยมจัตุรัส)
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const count = images.length;

  useEffect(() => {
    if (openIndex === null) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpenIndex(null);
      if (e.key === 'ArrowRight') setOpenIndex((i) => (i === null ? i : (i + 1) % count));
      if (e.key === 'ArrowLeft') setOpenIndex((i) => (i === null ? i : (i - 1 + count) % count));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openIndex, count]);

  if (count === 0) return null;

  const rememberRatio = (src: string, img: HTMLImageElement) => {
    if (!img.naturalWidth || !img.naturalHeight) return;
    const r = img.naturalWidth / img.naturalHeight;
    setRatios((prev) => (prev[src] === r ? prev : { ...prev, [src]: r }));
  };

  // จำนวนคี่: รูปแรกอยู่แถวเดียว ที่เหลือจับคู่
  const rows: number[][] = [];
  let start = 0;
  if (count % 2 === 1) {
    rows.push([0]);
    start = 1;
  }
  for (let i = start; i < count; i += 2) rows.push([i, i + 1]);

  return (
    <>
      <div className="mt-3 space-y-1">
        {rows.map((row) =>
          row.length === 1 ? (
            <div key={images[row[0]]} className="flex justify-center">
              <button
                type="button"
                onClick={() => setOpenIndex(row[0])}
                aria-label={count === 1 ? 'ดูรูปขนาดใหญ่' : `ดูรูปที่ ${row[0] + 1} จาก ${count}`}
                className="block min-w-0 max-w-full overflow-hidden rounded-control"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- ไฟล์จาก /api/uploads/posts (ย่อแล้ว) */}
                <img
                  src={sizedSrc(images[row[0]], 640)}
                  alt={`${title} รูปที่ ${row[0] + 1}`}
                  loading="lazy"
                  decoding="async"
                  className="block h-auto max-h-[85dvh] w-auto max-w-full"
                />
              </button>
            </div>
          ) : (
            <div key={images[row[0]]} className="flex gap-1">
              {row.map((i) => {
                const r = ratios[images[i]] ?? 1;
                return (
                  <button
                    key={images[i]}
                    type="button"
                    onClick={() => setOpenIndex(i)}
                    aria-label={`ดูรูปที่ ${i + 1} จาก ${count}`}
                    style={{ flex: `${r} 1 0%`, aspectRatio: `${r}` }}
                    className="block min-w-0 overflow-hidden rounded-control bg-surface-2"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- ไฟล์จาก /api/uploads/posts (ย่อแล้ว) */}
                    <img
                      src={sizedSrc(images[i], 320)}
                      alt={`${title} รูปที่ ${i + 1}`}
                      loading="lazy"
                      decoding="async"
                      // รูปที่อยู่ในแคชอาจโหลดเสร็จก่อน React ผูก onLoad — อ่านขนาดจาก element ตรงๆ ด้วย
                      ref={(el) => {
                        if (el?.complete) rememberRatio(images[i], el);
                      }}
                      onLoad={(e) => rememberRatio(images[i], e.currentTarget)}
                      className="block h-full w-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          ),
        )}
      </div>

      {openIndex !== null && (
        <ModalPortal>
          {/* ตัวดูรูปเป็นพื้นดำทั้งสองธีม (แบบแอปดูรูปทั่วไป) */}
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 animate-fade-in"
            onClick={() => setOpenIndex(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`รูปที่ ${openIndex + 1} จาก ${count}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- ไฟล์จาก /api/uploads/posts */}
            <img
              src={sizedSrc(images[openIndex], 640)}
              alt={`${title} รูปที่ ${openIndex + 1}`}
              className="max-h-[88dvh] max-w-full object-contain"
              onClick={(e) => e.stopPropagation()}
            />
            <button
              type="button"
              onClick={() => setOpenIndex(null)}
              aria-label="ปิด"
              className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
            {count > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenIndex((openIndex - 1 + count) % count);
                  }}
                  aria-label="รูปก่อนหน้า"
                  className="absolute left-4 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
                >
                  <ChevronLeft className="h-6 w-6" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenIndex((openIndex + 1) % count);
                  }}
                  aria-label="รูปถัดไป"
                  className="absolute right-4 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
                >
                  <ChevronRight className="h-6 w-6" aria-hidden />
                </button>
                <span className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white tabular-nums">
                  {openIndex + 1} / {count}
                </span>
              </>
            )}
          </div>
        </ModalPortal>
      )}
    </>
  );
}
