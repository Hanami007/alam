'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/layout/app-shell';
import { Badge, IconTile, PageHeader, RankBadge as MedalRank, cardClass, cx } from '@/components/ui/primitives';
import { CandidateAvatar, MEDAL } from '@/modules/hall-of-fame/components/hof-parts';
import { AlertCircle, Trophy, ChevronDown, ChevronUp, Calendar, Users, ArrowLeft } from 'lucide-react';

interface HofResultEntry {
  rank: number;
  name: string;
  avatar_url?: string;
  company?: string;
  position?: string;
  generation?: string;
  achievement?: string;
  total_votes: number;
}

interface HofCycle {
  campaign_id: number;
  title: string;
  quarter: string | null;
  period_start: string | null;
  period_end: string | null;
  finalized_at: string | null;
  total_votes: number;
  top10: HofResultEntry[];
}

function formatDate(d: string | null) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('th-TH', {
    year: 'numeric', month: 'long', day: 'numeric',
  });
}

/** สีเหรียญของอันดับ 1–3 (ทอง/เงิน/ทองแดง) · อันดับอื่นไม่มี */
function medalOf(rank: number) {
  return rank >= 1 && rank <= 3 ? MEDAL[rank - 1] : null;
}

/** อันดับ 1–3 ใช้สีเหรียญ (ทอง/เงิน ตัวเข้ม · ทองแดง ตัวขาว — ผ่าน 4.5:1) · อันดับอื่นเป็นวงกลมม่วงอ่อน — แสดงตัวเลขเสมอ ไม่สื่ออันดับด้วยสีอย่างเดียว */
function RankBadge({ rank, size = 'md' }: { rank: number; size?: 'sm' | 'md' }) {
  // อันดับ 1–3 = ไอคอนเหรียญสี (แบบเดิม) · อันดับอื่นเป็นตัวเลข — ใช้ชิ้นเดียวกับทั้งเว็บ
  return <MedalRank rank={rank} size={size === 'md' ? 'lg' : 'md'} className={size === 'md' ? 'w-9' : 'w-7'} />;
}

/** แถวผลโหวต — อยู่ในการ์ดของรอบ จึงเป็นแถวคั่นเส้น ไม่ใช่กล่องซ้อน · TOP 3 มีวงสีเหรียญรอบรูป + คะแนนไล่สี */
function ResultCard({ entry, isTop3 }: { entry: HofResultEntry; isTop3: boolean }) {
  const medal = isTop3 ? medalOf(entry.rank) : null;
  return (
    <div className="flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5">
      <RankBadge rank={entry.rank} />
      <CandidateAvatar
        src={entry.avatar_url}
        name={entry.name}
        className={cx(
          'shrink-0 rounded-full',
          isTop3 ? 'h-11 w-11 text-base' : 'h-9 w-9 text-sm',
          medal && `ring-2 ring-offset-2 ring-offset-surface ${medal.ring}`
        )}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className={cx('font-semibold text-fg', isTop3 ? 'text-base' : 'text-sm')}>{entry.name}</p>
          {entry.generation && <Badge>{entry.generation}</Badge>}
        </div>
        {(entry.position || entry.company) && (
          <p className="mt-0.5 text-sm text-fg-muted">
            {entry.position}{entry.position && entry.company ? ' · ' : ''}{entry.company}
          </p>
        )}
        {entry.achievement && (
          <p className="mt-1 line-clamp-2 text-sm text-fg-muted">&ldquo;{entry.achievement}&rdquo;</p>
        )}
      </div>
      <div className="shrink-0 text-right">
        <p className={cx('font-bold leading-tight tabular-nums', isTop3 ? 'text-xl' : 'text-base text-fg')}>
          {isTop3 ? <span className="text-gradient">{entry.total_votes.toLocaleString()}</span> : entry.total_votes.toLocaleString()}
        </p>
        <p className="text-xs text-fg-muted">โหวต</p>
      </div>
    </div>
  );
}

function CycleSection({ cycle, defaultOpen }: { cycle: HofCycle; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const top3 = cycle.top10.slice(0, 3);
  const rest = cycle.top10.slice(3);

  return (
    <section className={cx(cardClass, 'overflow-hidden')}>
      {/* Header */}
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center justify-between gap-4 p-4 text-left transition-colors hover:bg-surface-2 sm:p-5"
      >
        <div className="flex min-w-0 items-center gap-3">
          {/* รอบล่าสุดใช้ไอคอนสีทอง (รางวัล) · รอบเก่าเป็นไอคอนสีกลาง */}
          {defaultOpen ? (
            <IconTile icon={Trophy} tone="amber" />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-fg-muted" aria-hidden>
              <Trophy className="h-5 w-5" aria-hidden />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-lg font-bold text-fg">{cycle.title}</p>
              {defaultOpen && <Badge tone="brand">ล่าสุด</Badge>}
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-fg-muted">
              <Calendar className="h-3.5 w-3.5" aria-hidden />
              {formatDate(cycle.period_start)} – {formatDate(cycle.period_end)}
              {cycle.total_votes > 0 && (
                <>
                  <span aria-hidden>·</span>
                  <Users className="h-3.5 w-3.5" aria-hidden />
                  {cycle.total_votes.toLocaleString()} โหวตรวม
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-muted">
          {open ? <ChevronUp className="h-5 w-5" aria-hidden /> : <ChevronDown className="h-5 w-5" aria-hidden />}
        </div>
      </button>

      {/* TOP 3 Preview (always shown) */}
      {!open && cycle.top10.length > 0 && (
        <div className="border-t border-line px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            {top3.map((r) => (
              <div key={r.rank} className="flex items-center gap-2 rounded-full bg-surface-2 py-1 pl-1 pr-3">
                <RankBadge rank={r.rank} size="sm" />
                <p className="text-sm font-medium text-fg">{r.name}</p>
              </div>
            ))}
            {cycle.top10.length > 3 && (
              <p className="text-sm text-fg-muted">+{cycle.top10.length - 3} คน</p>
            )}
          </div>
        </div>
      )}

      {/* Full results */}
      {open && (
        <div className="border-t border-line">
          {cycle.top10.length === 0 ? (
            <p className="p-6 text-center text-sm text-fg-muted">ยังไม่มีผลประกาศ</p>
          ) : (
            <>
              {/* TOP 3 */}
              <div className="divide-y divide-line">
                {top3.map((entry) => (
                  <ResultCard key={entry.rank} entry={entry} isTop3={true} />
                ))}
              </div>
              {/* 4-10 */}
              {rest.length > 0 && (
                <>
                  <p className="border-y border-line bg-surface-2 px-4 py-2 text-xs font-semibold text-fg-muted sm:px-5">อันดับ 4–10</p>
                  <div className="divide-y divide-line">
                    {rest.map((entry) => (
                      <ResultCard key={entry.rank} entry={entry} isTop3={false} />
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default function HofResultsPage() {
  const [cycles, setCycles] = useState<HofCycle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch('/api/hof/results/history');
        const data = await res.json();
        if (data.success) setCycles(data.cycles);
        else setError(data.error || 'โหลดข้อมูลไม่สำเร็จ');
      } catch {
        setError('เกิดข้อผิดพลาดในการโหลดข้อมูล');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <AppShell>
      {/* ความกว้าง/ระยะเดียวกับหน้าโหวต — สลับไปมาแล้วหัวหน้าอยู่ที่เดิม */}
      <div className="mx-auto max-w-6xl space-y-6 px-2 py-2 animate-slide-up sm:px-4 lg:group-data-[sidebar=collapsed]/shell:max-w-[1600px]">
        {/* ลิงก์กลับ + h1 สำหรับโปรแกรมอ่านหน้าจอ (ไม่มีแถวหัวหน้าที่มองเห็น) */}
        <div>
          <Link
            href="/hall-of-fame"
            className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-link hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden /> กลับไปยัง Hall of Fame
          </Link>
          <PageHeader title="ผล TOP 10 ทุกรอบ" />
        </div>

        {loading ? (
          <div className="space-y-4 animate-pulse" aria-hidden>
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-32 rounded-card bg-line" />
            ))}
          </div>
        ) : error ? (
          <p className="flex items-center justify-center gap-2 rounded-card bg-danger-soft p-6 text-center text-sm font-medium text-danger-fg">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
            {error}
          </p>
        ) : cycles.length === 0 ? (
          <div className={cx(cardClass, 'p-10 text-center sm:p-12')}>
            <IconTile icon={Trophy} tone="amber" size="lg" className="mb-4" />
            <p className="text-lg font-bold text-fg">ยังไม่มีผลประกาศ TOP 10</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-fg-muted">ผลจะปรากฏที่นี่หลังจากปิดรอบโหวตและประกาศผลแล้ว</p>
          </div>
        ) : (
          <div className="space-y-4">
            {cycles.map((cycle, i) => (
              <CycleSection key={cycle.campaign_id} cycle={cycle} defaultOpen={i === 0} />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
