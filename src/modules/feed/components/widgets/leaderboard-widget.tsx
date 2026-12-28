'use client';

import Link from 'next/link';
import { sizedSrc } from '@/lib/image-src';
import { Trophy } from 'lucide-react';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { RankBadge, SectionHeader, cardClass, cx } from '@/components/ui/primitives';

export interface LeaderboardEntry {
  id: number;
  name: string;
  generation: string | null;
  points: number;
  /** URL รูปโปรไฟล์ (ไม่มี = รูปเริ่มต้น) */
  avatar: string | null;
}

interface LeaderboardWidgetProps {
  entries: LeaderboardEntry[];
}


export function LeaderboardWidget({ entries }: LeaderboardWidgetProps) {
  const top = entries.slice(0, 3);

  return (
    <section className={cx(cardClass, 'p-4')}>
      <SectionHeader
        icon={Trophy}
        tone="amber"
        title="ศิษย์เก่าดีเด่น Top 3"
        action={
          <Link href="/hall-of-fame" className="-my-2 inline-flex min-h-10 shrink-0 items-center px-1 text-sm font-semibold text-link hover:underline">
            ดูทั้งหมด
          </Link>
        }
      />

      <ol className="mt-3 space-y-1">
        {top.length === 0 ? (
          <li className="py-3 text-center text-sm text-fg-muted">ยังไม่มีผู้ได้รับการเสนอชื่อ Hall of Fame</li>
        ) : (
          top.map((item, idx) => (
            <li key={item.id} className="flex items-center justify-between gap-2 py-1.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <RankBadge rank={idx + 1} />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={sizedSrc(item.avatar, 36) || DEFAULT_AVATAR} width={36} height={36} loading="lazy" decoding="async"
                  alt=""
                  className="h-9 w-9 shrink-0 rounded-full border border-line object-cover"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-fg">{item.name}</p>
                  <p className="text-xs text-fg-muted">{item.generation || 'ไม่ระบุรุ่น'}</p>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <p className="text-base font-bold tabular-nums text-fg">{item.points}</p>
                <p className="text-xs text-fg-muted">คะแนนโหวต</p>
              </div>
            </li>
          ))
        )}
      </ol>
    </section>
  );
}
