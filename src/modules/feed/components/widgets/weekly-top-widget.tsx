'use client';

import { useEffect, useState } from 'react';
import { Flame, Heart, Info } from 'lucide-react';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { Badge, RankBadge, SectionHeader, cardClass, cx } from '@/components/ui/primitives';

/** ตรงกับ WeeklyTopBoard ใน weekly-top.service.ts (GET /api/feed/weekly-top) */
export interface WeeklyTopEntry {
  rank: number;
  userId: number;
  name: string;
  avatar: string | null;
  generation: string | null;
  kind: 'post' | 'poll';
  targetId: number | null;
  title: string;
  likes: number;
  points: number;
}

export interface WeeklyTopBoard {
  weekStart: string;
  endsAt: string;
  current: WeeklyTopEntry[];
  lastWeek: WeeklyTopEntry[];
  prizes: number[];
  minLikes: number;
  firstPostBonus: number | null;
}


function timeLeft(endsAt: string, now: number): string {
  const ms = new Date(endsAt).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return 'กำลังปิดรอบ';
  const hours = Math.floor(ms / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days > 0) return `ปิดรอบใน ${days} วัน ${hours % 24} ชม.`;
  if (hours > 0) return `ปิดรอบใน ${hours} ชม.`;
  return `ปิดรอบใน ${Math.max(1, Math.floor(ms / 60_000))} นาที`;
}

/**
 * โพสต์ยอดนิยมประจำสัปดาห์ — อันดับสดของสัปดาห์นี้ + ผู้ชนะสัปดาห์ที่แล้ว
 * นับเฉพาะถูกใจที่ได้ในสัปดาห์นี้ รีเซ็ตทุกวันจันทร์ (กติกาเต็มอยู่ใน weekly-top.service.ts)
 * รางวัล/กติกาซ่อนไว้หลังปุ่ม "กติกา" — เจ้าของเว็บขอเอาคำอธิบายไปซ่อน (28 ธ.ค. 2569)
 */
export function WeeklyTopWidget({ board }: { board: WeeklyTopBoard | null }) {
  const [now, setNow] = useState(() => Date.now());
  const [showRules, setShowRules] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  if (!board) return null;
  const prizes = board.prizes.join(' / ');

  return (
    <section className={cx(cardClass, 'p-4')}>
      <SectionHeader
        icon={Flame}
        tone="rose"
        title="โพสต์ยอดนิยมสัปดาห์นี้"
        action={
          <button
            type="button"
            onClick={() => setShowRules((v) => !v)}
            aria-expanded={showRules}
            aria-controls="weekly-top-rules"
            className={cx(
              'inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium transition-colors',
              showRules ? 'bg-primary-soft text-primary-soft-fg' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
            )}
          >
            <Info className="h-3.5 w-3.5" aria-hidden /> กติกา
          </button>
        }
      />
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge tone="neutral" className="tabular-nums">{timeLeft(board.endsAt, now)}</Badge>
      </div>
      {showRules && (
        <div id="weekly-top-rules" className="mt-2 space-y-1 rounded-xl bg-surface-2 px-3 py-2.5 text-xs leading-relaxed text-fg">
          <p className="font-semibold">อันดับ 1–3 รับ {prizes} แต้ม</p>
          <p className="text-fg-muted">
            ต้องได้อย่างน้อย {board.minLikes} ถูกใจ · นับเฉพาะถูกใจที่ได้ในสัปดาห์นี้ (ไม่นับถูกใจของตัวเอง) · รีเซ็ตทุกวันจันทร์ · 1 คนได้ 1 อันดับ
          </p>
        </div>
      )}

      <div className="mt-3 space-y-1">
        {board.current.length === 0 ? (
          <p className="py-3 text-center text-sm text-fg-muted">
            ยังไม่มีโพสต์ที่ได้ถึง {board.minLikes} ถูกใจในสัปดาห์นี้ โพสต์เลย แล้วเป็นคนแรกบนบอร์ด
          </p>
        ) : (
          board.current.map((e, idx) => (
            <a
              key={`${e.kind}-${e.targetId}`}
              href={e.targetId ? `#${e.kind}-${e.targetId}` : undefined}
              className="-mx-2 flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2"
            >
              <RankBadge rank={e.rank} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={e.avatar || DEFAULT_AVATAR} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-fg">{e.title}</p>
                <p className="truncate text-xs text-fg-muted">
                  {e.name}
                  {e.generation ? ` · ${e.generation}` : ''}
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-1 text-sm font-bold tabular-nums text-fg">
                <Heart className="h-3.5 w-3.5 fill-[#EC4899] text-[#EC4899]" aria-hidden />
                {e.likes}
              </span>
            </a>
          ))
        )}
      </div>

      {board.lastWeek.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="text-xs font-medium text-fg-muted">ผู้ชนะสัปดาห์ที่แล้ว</p>
          <ul className="mt-1.5 space-y-1">
            {board.lastWeek.map((e) => (
              <li key={e.rank} className="flex items-center justify-between gap-2 text-sm text-fg">
                <span className="truncate">
                  <span className="font-medium tabular-nums">{e.rank}.</span> {e.name}
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-link">+{e.points}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
