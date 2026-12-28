'use client';

import Link from 'next/link';
import { Image as ImageIcon, Lock, Unlock } from 'lucide-react';
import { IconTile, SectionHeader, cardClass, cx } from '@/components/ui/primitives';

interface GalleryWidgetProps {
  /** รุ่นที่ปลดล็อกคลังภาพแล้ว เช่น ["รุ่น 28"] (จาก /api/gallery/unlocked-generations) */
  unlockedGenerations: string[];
  /** รุ่นของผู้ใช้เอง — ใช้ชวนไปปลดล็อกรุ่นตัวเองถ้ายังไม่ได้ปลดล็อก */
  userGeneration?: string | null;
}

/**
 * วิดเจ็ตคลังภาพเก่าในหน้าฟีด — แสดงรุ่นที่ปลดล็อกแล้ว (อ่านจาก DB อย่างเดียว ไม่รอ NAS)
 * เดิมอ่านจาก media_assets ซึ่งไม่มีหน้าไหนให้อัปโหลดรูปลงไป จึงเห็นได้แค่รูปตัวอย่าง
 */
export function GalleryWidget({ unlockedGenerations, userGeneration }: GalleryWidgetProps) {
  const shown = unlockedGenerations.slice(0, 3);
  const ownLocked = userGeneration && !unlockedGenerations.includes(userGeneration);

  return (
    <section className={cx(cardClass, 'p-4')}>
      <SectionHeader
        icon={ImageIcon}
        tone="cyan"
        title="คลังภาพเก่า"
        action={
          <Link href="/gallery" className="-my-2 inline-flex min-h-10 shrink-0 items-center px-1 text-sm font-semibold text-link hover:underline">
            ดูทั้งหมด
          </Link>
        }
      />
      <div className="mt-3 space-y-0.5">
        {shown.map((gen) => (
          <Link
            key={gen}
            href="/gallery"
            className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2"
          >
            <IconTile icon={Unlock} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-fg">{gen}</p>
              <p className="text-xs text-fg-muted">ปลดล็อกแล้ว ดูรูปได้</p>
            </div>
          </Link>
        ))}

        {ownLocked && (
          <Link
            href="/gallery"
            className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-dashed border-control text-fg-muted">
              <Lock className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-fg">{userGeneration} ของคุณ</p>
              <p className="text-xs text-fg-muted">ตอบคำถามประจำรุ่นเพื่อดูรูป</p>
            </div>
          </Link>
        )}

        {shown.length === 0 && !ownLocked && (
          <p className="py-2 text-center text-sm text-fg-muted">ยังไม่ได้ปลดล็อกคลังภาพรุ่นไหน</p>
        )}
      </div>
    </section>
  );
}
