'use client';

import { useState, useEffect, useCallback } from 'react';
import { sizedSrc } from '@/lib/image-src';
import {
  Trophy, Calendar, Users, Vote, Lock, Plus, CheckCircle2,
  ChevronDown, ChevronUp, Clock, RefreshCw, Pencil, Trash2, X, Check,
  History, Eye, EyeOff, Copy, AlertTriangle, Globe,
} from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { DatePicker } from '@/components/ui/date-picker';
import { Badge, IconTile, RankBadge, buttonClass, cardClass, cx, inputClass, type BadgeTone } from '@/components/ui/primitives';
import { useAdminFeedback } from './admin-feedback';

// ชื่อฟิลด์ตรงกับ HofResultRecord ที่ server ส่ง (camelCase)
// — เดิมอ่าน avatar_url / total_votes จึงขึ้น "undefined โหวต" และไม่มีรูปในผลที่ประกาศแล้ว
interface HofResult {
  id: number;
  rank: number;
  name: string;
  avatarUrl?: string | null;
  company?: string | null;
  position?: string | null;
  generation?: string | null;
  achievement?: string | null;
  totalVotes: number;
}

/** คะแนนสดของรอบที่ยังไม่ประกาศผล (GET /api/admin/hof-campaign/history → liveStandings) */
interface HofLiveStanding {
  candidateId: number;
  userId: number;
  name: string;
  avatarUrl: string | null;
  generation: string | null;
  eligible: boolean;
  totalVotes: number;
  totalPoints: number;
  sameGenerationVotes: number;
  otherGenerationVotes: number;
}

/** อันดับ 1–3 ของรุ่นหนึ่ง (GET /api/admin/hof-campaign/history → generationTop3 / liveGenerationTop3) */
interface HofGenerationTop3 {
  generationId: number | null;
  generation: string | null;
  entries: {
    rank: number;
    candidateId: number;
    userId: number | null;
    name: string;
    avatarUrl: string | null;
    totalVotes: number;
    totalPoints: number;
  }[];
}

interface HofCampaign {
  id: number;
  title: string;
  status: string;
  cycleNumber: number | null;
  quarter: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  autoCloseAt: string | null;
  finalizedAt: string | null;
  totalVotes: number;
  totalCandidates: number;
  top10: HofResult[];
  liveStandings?: HofLiveStanding[];
  /** บันทึกไว้ตอนประกาศผล (รอบที่ยังไม่ประกาศเป็น []) */
  generationTop3?: HofGenerationTop3[];
  /** พรีวิวสดของรอบที่ยังไม่ประกาศ */
  liveGenerationTop3?: HofGenerationTop3[];
}

function formatDate(d: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
}

// อันดับ 1–3 = ไอคอนเหรียญสีทอง/เงิน/ทองแดง (RankBadge ชิ้นเดียวกับทั้งเว็บ) · อันดับอื่นเป็นตัวเลข
function RankDisc({ rank }: { rank: number }) {
  return <RankBadge rank={rank} size="lg" />;
}

// ─── Sub-component: Top10 Table ───────────────────────────────────────────────
function Top10Table({
  results, campaignFinalized, onDeleteResult, onUpdateResult,
}: {
  results: HofResult[];
  campaignFinalized: boolean;
  onDeleteResult?: (id: number) => void;
  onUpdateResult?: (id: number, data: { rank?: number; achievement?: string }) => void;
}) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editAchievement, setEditAchievement] = useState('');
  const { confirm } = useAdminFeedback();

  if (results.length === 0) {
    return (
      <p className="p-6 text-center text-sm text-fg-muted">
        ยังไม่มีผลประกาศ TOP 10 ในรอบนี้
      </p>
    );
  }

  return (
    <div className="divide-y divide-line">
      {results.map((r) => (
        <div key={r.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
          <RankDisc rank={r.rank} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {r.avatarUrl && (
                <img src={sizedSrc(r.avatarUrl, 28)} width={28} height={28} loading="lazy" decoding="async" alt={r.name} className="h-7 w-7 rounded-full bg-surface-2 object-cover" />
              )}
              <p className="text-sm font-medium text-fg">{r.name}</p>
              {r.generation && <Badge>{r.generation}</Badge>}
              <Badge tone="primary" className="ml-auto whitespace-nowrap tabular-nums">
                {r.totalVotes ?? 0} โหวต
              </Badge>
            </div>
            {r.company && (
              <p className="mt-0.5 text-xs text-fg-muted">{r.position}{r.position && r.company ? ' · ' : ''}{r.company}</p>
            )}

            {/* Achievement edit */}
            {editingId === r.id ? (
              <div className="mt-2 flex gap-2">
                <input
                  value={editAchievement}
                  onChange={(e) => setEditAchievement(e.target.value)}
                  className={`${inputClass} min-w-0 flex-1`}
                  placeholder="ผลงานดีเด่น..."
                />
                <button
                  type="button"
                  onClick={() => {
                    onUpdateResult?.(r.id, { achievement: editAchievement });
                    setEditingId(null);
                  }}
                  aria-label="บันทึกผลงาน"
                  className={buttonClass('primary', 'md', 'w-10 shrink-0 px-0! cursor-pointer')}
                >
                  <Check className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  aria-label="ยกเลิก"
                  className={buttonClass('secondary', 'md', 'w-10 shrink-0 px-0! cursor-pointer')}
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
            ) : (
              r.achievement && (
                <p className="mt-0.5 line-clamp-2 text-xs text-fg-muted">&ldquo;{r.achievement}&rdquo;</p>
              )
            )}
          </div>

          {/* Admin controls on finalized result */}
          {campaignFinalized && (
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                onClick={() => { setEditingId(r.id); setEditAchievement(r.achievement ?? ''); }}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer"
                title="แก้ไขผลงาน"
                aria-label="แก้ไขผลงาน"
              >
                <Pencil className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (await confirm({ title: `ลบ #${r.rank} ${r.name} ออกจาก TOP 10?`, confirmLabel: 'ลบออก', danger: true })) onDeleteResult?.(r.id);
                }}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-danger-soft hover:text-danger-fg cursor-pointer"
                title="ลบออกจาก TOP 10"
                aria-label="ลบออกจาก TOP 10"
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Sub-component: Live Standings (รอบที่ยังไม่ประกาศผล) ─────────────────────
// ผู้เข้าชิงทุกคน + จำนวนโหวตสด แยกในรุ่น/นอกรุ่น · แถบยาวตามสัดส่วนคนที่ได้มากสุด
// เรียงแบบเดียวกับตอนกดประกาศผล — อันดับ 1–3 ตรงนี้คือคนที่จะติด TOP ถ้าประกาศตอนนี้
function LiveStandings({ standings }: { standings: HofLiveStanding[] }) {
  if (standings.length === 0) {
    return <p className="p-6 text-center text-sm text-fg-muted">ยังไม่มีผู้ได้รับการเสนอชื่อในรอบนี้</p>;
  }
  const maxVotes = Math.max(1, ...standings.map((s) => s.totalVotes));
  // อันดับนับเฉพาะคนที่มีสิทธิ์ติดอันดับ (ศิษย์เก่า) — server เรียงคนมีสิทธิ์ไว้ก่อนแล้ว
  const rankOf = new Map(standings.filter((s) => s.eligible).map((s, i) => [s.candidateId, i + 1]));
  return (
    <ol className="divide-y divide-line">
      {standings.map((s) => {
        const rank = rankOf.get(s.candidateId) ?? 0;
        return (
          <li key={s.candidateId} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <span className="flex w-8 shrink-0 justify-center">
              {s.eligible ? <RankBadge rank={rank} size="md" /> : <span className="text-xs text-fg-muted">—</span>}
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={sizedSrc(s.avatarUrl, 36) || DEFAULT_AVATAR} alt="" loading="lazy" decoding="async" className="h-9 w-9 shrink-0 rounded-full border border-line object-cover" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <p className="truncate text-sm font-medium text-fg">{s.name}</p>
                {s.generation && <Badge>{s.generation}</Badge>}
                {!s.eligible && <Badge tone="warning">ยังไม่จบ — ไม่นับอันดับ</Badge>}
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <div className="h-full rounded-full bg-brand" style={{ width: `${(s.totalVotes / maxVotes) * 100}%` }} />
              </div>
              <p className="mt-0.5 text-xs text-fg-muted tabular-nums">
                ในรุ่น {s.sameGenerationVotes} · นอกรุ่น {s.otherGenerationVotes}
              </p>
            </div>
            <span className="shrink-0 text-right">
              <span className="block text-lg font-bold leading-none tabular-nums text-fg">{s.totalVotes}</span>
              <span className="text-xs text-fg-muted">โหวต</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ─── Sub-component: อันดับ 1–3 แต่ละรุ่น ──────────────────────────────────────
// รุ่นละกล่อง เรียงตามเลขรุ่น (server เรียงมาแล้ว) · อันดับเป็นเหรียญทอง/เงิน/ทองแดง (RankBadge)
// กริด auto-fill ขั้นต่ำ min(100%, 15rem) — จอแคบเหลือ 1 คอลัมน์ ไม่ล้นแนวนอนแม้กว้าง 320px
// นับเฉพาะศิษย์เก่าที่มีรุ่นและได้อย่างน้อย 1 โหวต (กติกาเดียวกับ TOP 10) — รุ่นที่ไม่มีใครได้โหวตจึงไม่ขึ้น
function GenerationTop3List({ groups, live = false }: { groups: HofGenerationTop3[]; live?: boolean }) {
  if (groups.length === 0) {
    return (
      <p className="rounded-control bg-surface-2 px-3 py-4 text-center text-sm text-fg-muted">
        {live ? 'ยังไม่มีศิษย์เก่าที่ได้โหวตในรอบนี้' : 'รอบนี้ไม่มีผู้ติดอันดับในรุ่น'}
      </p>
    );
  }
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3">
      {groups.map((g) => (
        <li key={g.generationId ?? `label:${g.generation ?? ''}`} className="min-w-0 rounded-control border border-line p-3">
          <p className="mb-2 truncate text-sm font-semibold text-fg">{g.generation ?? 'ไม่ระบุรุ่น'}</p>
          <ol className="space-y-2">
            {g.entries.map((e) => (
              <li key={e.candidateId} className="flex min-w-0 items-center gap-2">
                <RankBadge rank={e.rank} size="md" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={sizedSrc(e.avatarUrl, 28) || DEFAULT_AVATAR} alt="" loading="lazy" decoding="async" className="h-7 w-7 shrink-0 rounded-full border border-line object-cover" />
                <span className="min-w-0 flex-1 truncate text-sm text-fg">{e.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-fg-muted">{e.totalVotes} โหวต</span>
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ul>
  );
}

// ─── Sub-component: Campaign Card ─────────────────────────────────────────────
function CampaignCard({
  campaign, isLatest, onFinalize, onDeleteResult, onUpdateResult,
}: {
  campaign: HofCampaign;
  isLatest: boolean;
  onFinalize: (id: number) => void;
  onDeleteResult: (resultId: number) => void;
  onUpdateResult: (resultId: number, data: { rank?: number; achievement?: string }) => void;
}) {
  const [expanded, setExpanded] = useState(isLatest);
  const [finalizing, setFinalizing] = useState(false);
  const { confirm } = useAdminFeedback();

  const isFinalized = !!campaign.finalizedAt;
  const isOpen = campaign.status === 'open';

  async function handleFinalize() {
    const ok = await confirm({
      title: `ประกาศผลรอบ "${campaign.title}"?`,
      message: 'ระบบจะบันทึก TOP 10 และล็อกผลไว้ แอดมินยังแก้ไขอันดับหรือผลงานได้ภายหลัง',
      confirmLabel: 'ประกาศผล',
    });
    if (!ok) return;
    setFinalizing(true);
    try {
      await onFinalize(campaign.id);
    } finally {
      setFinalizing(false);
    }
  }

  const statusConfig: Record<'open' | 'closed' | 'finalized', { label: string; tone: BadgeTone }> = {
    open: { label: 'เปิดรับโหวต', tone: 'success' },
    closed: { label: 'ปิดโหวต', tone: 'warning' },
    finalized: { label: 'ประกาศผลแล้ว', tone: 'primary' },
  };
  const sc = isFinalized ? statusConfig.finalized : statusConfig[campaign.status as 'open' | 'closed'] ?? statusConfig.closed;

  return (
    <div className={cx(cardClass, 'overflow-hidden')}>
      {/* Card Header */}
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-4 p-4 text-left transition-colors hover:bg-surface-2 cursor-pointer sm:p-5"
      >
        <div className="flex min-w-0 items-center gap-3">
          {/* ประกาศผลแล้ว = ทอง · เปิดโหวต = เขียว · ปิดโหวตรอประกาศ = แบรนด์ (ป้ายข้างชื่อบอกสถานะเป็นคำ) */}
          <IconTile icon={Trophy} tone={isFinalized ? 'amber' : isOpen ? 'emerald' : 'brand'} size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-lg font-bold text-fg">{campaign.title}</p>
              {campaign.cycleNumber && (
                <Badge className="whitespace-nowrap">
                  รอบที่ {campaign.cycleNumber}
                </Badge>
              )}
              <Badge tone={sc.tone} className="whitespace-nowrap">
                <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
                {sc.label}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-fg-muted">
              {formatDate(campaign.periodStart)} – {formatDate(campaign.periodEnd)}
              {campaign.totalVotes > 0 && ` · ${campaign.totalVotes.toLocaleString()} โหวต`}
              {campaign.totalCandidates > 0 && ` · ${campaign.totalCandidates} ผู้เข้าชิง`}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-fg-muted">
          {expanded ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
        </div>
      </button>

      {/* Expanded content */}
      {expanded && (
        <div className="space-y-4 border-t border-line p-4 sm:p-5">
          {/* Action buttons */}
          {!isFinalized && campaign.status === 'closed' && (
            <button
              onClick={handleFinalize}
              disabled={finalizing}
              className={buttonClass('primary', 'md', 'cursor-pointer')}
            >
              {finalizing ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden /> : <Lock className="h-4 w-4" aria-hidden />}
              ประกาศผลและบันทึก TOP 10
            </button>
          )}

          {isFinalized && (
            <div className="flex items-start gap-2 text-sm text-fg-muted">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-fg" aria-hidden />
              <p>
                ประกาศผลเมื่อ {formatDate(campaign.finalizedAt)}
                {' · '}แอดมินสามารถแก้ไขผลงานหรือลบรายการได้
              </p>
            </div>
          )}

          {/* TOP 10 results */}
          <div>
            <p className="mb-2 text-sm font-semibold text-fg">
              {isFinalized ? 'ผลประกาศ TOP 10' : 'คะแนนสดรอบนี้ (ยังไม่ประกาศผล)'}
            </p>
            {isFinalized ? (
              <Top10Table
                results={campaign.top10}
                campaignFinalized={isFinalized}
                onDeleteResult={onDeleteResult}
                onUpdateResult={onUpdateResult}
              />
            ) : (
              <LiveStandings standings={campaign.liveStandings ?? []} />
            )}
          </div>

          {/* อันดับ 1–3 แต่ละรุ่น — ประกาศแล้ว = ผลที่บันทึกไว้ · ยังไม่ประกาศ = พรีวิวสด (ถ้าประกาศตอนนี้จะได้ผลนี้) */}
          <div className="border-t border-line pt-4">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-fg">อันดับ 1–3 แต่ละรุ่น</p>
              {!isFinalized && <Badge tone="warning" className="whitespace-nowrap">สด (ยังไม่ประกาศ)</Badge>}
            </div>
            <GenerationTop3List
              groups={(isFinalized ? campaign.generationTop3 : campaign.liveGenerationTop3) ?? []}
              live={!isFinalized}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Sub-component: New Campaign Form ─────────────────────────────────────────
function NewCampaignForm({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const { notify } = useAdminFeedback();
  const [form, setForm] = useState({
    title: '',
    quarter: '',
    period_start: '',
    period_end: '',
  });

  function getDefaultDates() {
    const start = new Date();
    const end = new Date();
    end.setDate(end.getDate() + 90);
    return {
      start: start.toISOString().split('T')[0],
      end: end.toISOString().split('T')[0],
    };
  }

  function handleOpen() {
    const { start, end } = getDefaultDates();
    const now = new Date();
    const q = `Q${Math.ceil((now.getMonth() + 1) / 3)}/${now.getFullYear() + 543}`;
    setForm({ title: `ศิษย์เก่าดีเด่น ${q}`, quarter: q, period_start: start, period_end: end });
    setOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.period_start || !form.period_end) {
      notify('กรุณาเลือกวันเริ่มและวันสิ้นสุดของรอบ', 'error');
      return;
    }
    if (form.period_end < form.period_start) {
      notify('วันสิ้นสุดต้องไม่ก่อนวันเริ่ม', 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/admin/hof-campaign/new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
      setOpen(false);
      onCreated();
      notify('สร้างรอบโหวตใหม่เรียบร้อยแล้ว', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className={buttonClass('primary', 'md', 'cursor-pointer')}
      >
        <Plus className="h-4 w-4" aria-hidden />
        สร้างรอบใหม่ (3 เดือน)
      </button>

      {open && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 animate-fade-in">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="hof-new-campaign-title"
              className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-surface p-5 shadow-pop animate-slide-up"
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 id="hof-new-campaign-title" className="flex items-center gap-3 text-lg font-bold text-fg">
                  <IconTile icon={Trophy} tone="amber" size="md" />
                  สร้างรอบโหวตใหม่
                </h2>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="ปิด"
                  className="-mr-2 flex h-10 w-10 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="hof-new-title" className="mb-1.5 block text-sm font-medium text-fg">ชื่อแคมเปญ *</label>
                  <input
                    id="hof-new-title"
                    required
                    value={form.title}
                    onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    className={inputClass}
                    placeholder="ศิษย์เก่าดีเด่น Q3/2569"
                  />
                </div>
                <div>
                  <label htmlFor="hof-new-quarter" className="mb-1.5 block text-sm font-medium text-fg">ป้ายกำกับ (Quarter)</label>
                  <input
                    id="hof-new-quarter"
                    value={form.quarter}
                    onChange={(e) => setForm((f) => ({ ...f, quarter: e.target.value }))}
                    className={inputClass}
                    placeholder="Q3/2569"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-fg">วันเริ่ม *</label>
                    <DatePicker
                      value={form.period_start}
                      onChange={(period_start) => setForm((f) => ({ ...f, period_start }))}
                      placeholder="เลือกวันเริ่ม"
                      minYear={new Date().getFullYear() - 1}
                      triggerClassName={inputClass}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-fg">วันสิ้นสุด *</label>
                    <DatePicker
                      value={form.period_end}
                      onChange={(period_end) => setForm((f) => ({ ...f, period_end }))}
                      placeholder="เลือกวันสิ้นสุด"
                      minYear={new Date().getFullYear() - 1}
                      align="right"
                      triggerClassName={inputClass}
                    />
                  </div>
                </div>
                <div className="flex items-start gap-2 rounded-control bg-warning-soft px-3 py-2.5 text-sm text-warning-fg">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <p>การสร้างรอบใหม่จะปิด campaign ที่เปิดอยู่โดยอัตโนมัติ</p>
                </div>
                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className={buttonClass('secondary', 'md', 'cursor-pointer')}
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className={buttonClass('primary', 'md', 'cursor-pointer')}
                  >
                    {loading ? 'กำลังสร้าง...' : 'สร้างรอบใหม่'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export function HofCampaignManager() {
  const [history, setHistory] = useState<HofCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  // โหลดไม่สำเร็จ ต้องบอกตรงๆ — เดิมเงียบแล้วขึ้น "ยังไม่มี campaign" เหมือนไม่มีข้อมูลโหวตเลย
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<'current' | 'history'>('current');

  // จัดการ public_api_key เองได้จากตรงนี้ — เดิมมีแค่ข้อความ static บอกให้ไปตั้ง env เอง
  // ทั้งที่ค่าเริ่มต้นในระบบยังเป็น placeholder 'CHANGE_ME_BEFORE_PRODUCTION' ที่ commit ไว้ใน
  // .env.production.example (ใครอ่าน repo ก็รู้ค่าได้) แอดมินควรหมุนคีย์เองได้ทันทีโดยไม่ต้อง
  // รอโปรแกรมเมอร์มาแก้ DB ให้
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [apiKeyLoading, setApiKeyLoading] = useState(true);
  const [apiKeyVisible, setApiKeyVisible] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [confirmingRegenerate, setConfirmingRegenerate] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/hof-campaign/history');
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || `โหลดข้อมูลไม่สำเร็จ (HTTP ${res.status})`);
      setHistory(data.history);
      setLoadError(null);
    } catch (err) {
      console.error('[HofCampaignManager] load error:', err);
      setLoadError(err instanceof Error ? err.message : 'โหลดข้อมูลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadApiKey = useCallback(async () => {
    setApiKeyLoading(true);
    try {
      const res = await fetch('/api/admin/public-api-key');
      const data = await res.json();
      setApiKey(data.apiKey || null);
    } catch (err) {
      console.error('[HofCampaignManager] load api key error:', err);
    } finally {
      setApiKeyLoading(false);
    }
  }, []);

  useEffect(() => { loadHistory(); }, [loadHistory]);
  useEffect(() => { loadApiKey(); }, [loadApiKey]);

  async function handleRegenerateApiKey() {
    setRegenerating(true);
    try {
      const res = await fetch('/api/admin/public-api-key', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
      setApiKey(data.apiKey);
      setApiKeyVisible(true);
      setConfirmingRegenerate(false);
    } catch (err) {
      console.error('[HofCampaignManager] regenerate api key error:', err);
    } finally {
      setRegenerating(false);
    }
  }

  async function handleFinalize(campaignId: number) {
    const res = await fetch('/api/admin/hof-campaign/finalize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaign_id: campaignId }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
    await loadHistory();
  }

  async function handleDeleteResult(resultId: number) {
    await fetch(`/api/admin/hof-campaign/results/${resultId}`, { method: 'DELETE' });
    await loadHistory();
  }

  async function handleUpdateResult(resultId: number, body: { rank?: number; achievement?: string }) {
    await fetch(`/api/admin/hof-campaign/results/${resultId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    await loadHistory();
  }

  const current = history.filter((c) => c.status === 'open' || (!c.finalizedAt && c.status === 'closed'));
  const past = history.filter((c) => !!c.finalizedAt);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <IconTile icon={Trophy} tone="amber" size="md" />
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-lg font-bold text-fg">จัดการโหวตศิษย์เก่าดีเด่น</h2>
            <p className="text-sm text-fg-muted">รีเซ็ตทุก 3 เดือน — บันทึก TOP 10 ย้อนหลังไว้ตลอด</p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => loadHistory()}
            className={buttonClass('secondary', 'md', 'cursor-pointer')}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
            รีเฟรช
          </button>
          <NewCampaignForm onCreated={loadHistory} />
        </div>
      </div>

      {/* View toggle — แคปซูล: อันที่เลือก = ไล่สีแบรนด์ */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'current', label: 'รอบปัจจุบัน', icon: Vote },
          { key: 'history', label: `ประวัติทุกรอบ (${past.length})`, icon: History },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            onClick={() => setView(key as 'current' | 'history')}
            className={cx(
              'inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-medium transition-[background-color,color,box-shadow]',
              view === key
                ? 'border-transparent bg-brand text-on-primary shadow-glow-sm'
                : 'border-line bg-surface text-fg-muted hover:bg-surface-2 hover:text-fg',
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2].map((i) => <div key={i} className="h-24 rounded-card bg-line" />)}
        </div>
      ) : loadError ? (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-card border border-danger/30 bg-danger-soft p-6 text-center">
          <AlertTriangle className="h-6 w-6 text-danger-fg" aria-hidden />
          <div>
            <p className="text-sm font-semibold text-danger-fg">โหลดข้อมูลโหวตศิษย์เก่าดีเด่นไม่สำเร็จ</p>
            <p className="mt-1 text-sm text-fg-muted">{loadError}</p>
          </div>
          <button type="button" onClick={() => loadHistory()} className={buttonClass('secondary', 'sm', 'cursor-pointer')}>
            <RefreshCw className="h-4 w-4" aria-hidden /> ลองใหม่
          </button>
        </div>
      ) : (
        <>
          {view === 'current' && (
            <div className="space-y-4">
              {current.length === 0 ? (
                <div className="space-y-3 rounded-card border-2 border-dashed border-line p-8 text-center">
                  <IconTile icon={Trophy} tone="amber" size="lg" />
                  <p className="text-sm font-medium text-fg">ยังไม่มี campaign ที่กำลังดำเนินการ</p>
                  <p className="text-sm text-fg-muted">กด &ldquo;สร้างรอบใหม่&rdquo; เพื่อเริ่มรอบโหวตถัดไป</p>
                </div>
              ) : (
                current.map((c, i) => (
                  <CampaignCard
                    key={c.id}
                    campaign={c}
                    isLatest={i === 0}
                    onFinalize={handleFinalize}
                    onDeleteResult={handleDeleteResult}
                    onUpdateResult={handleUpdateResult}
                  />
                ))
              )}
            </div>
          )}

          {view === 'history' && (
            <div className="space-y-4">
              {past.length === 0 ? (
                <p className="rounded-card border-2 border-dashed border-line p-8 text-center text-sm text-fg-muted">
                  ยังไม่มีประวัติการประกาศผล — หลังจากประกาศผลรอบแรกแล้วจะแสดงที่นี่
                </p>
              ) : (
                past.map((c, i) => (
                  <CampaignCard
                    key={c.id}
                    campaign={c}
                    isLatest={i === 0}
                    onFinalize={handleFinalize}
                    onDeleteResult={handleDeleteResult}
                    onUpdateResult={handleUpdateResult}
                  />
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* API Info */}
      <div className={cx(cardClass, 'space-y-3 p-4 sm:p-5')}>
        <h3 className="flex items-center gap-2.5 text-base font-semibold text-fg">
          <IconTile icon={Globe} tone="cyan" size="sm" />
          Public API สำหรับเว็บภายนอก
        </h3>
        <div className="space-y-1">
          <code className="block rounded-control bg-surface-2 px-3 py-2 text-xs text-fg">
            GET /api/public/hof/top10?api_key=YOUR_KEY
          </code>
          <code className="block rounded-control bg-surface-2 px-3 py-2 text-xs text-fg">
            GET /api/public/hof/history?api_key=YOUR_KEY
          </code>
        </div>

        {/* คีย์ปัจจุบัน + ปุ่มหมุนคีย์เอง — แทนที่ข้อความ static เดิมที่บอกให้ไปแก้ .env เอง */}
        <div className="space-y-2 border-t border-line pt-3">
          <p className="text-sm font-medium text-fg">API Key ปัจจุบัน</p>
          {apiKeyLoading ? (
            <p className="text-sm text-fg-muted">กำลังโหลด...</p>
          ) : (
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-control bg-surface-2 px-3 py-2 font-mono text-xs text-fg">
                {apiKeyVisible ? (apiKey || 'ยังไม่มีคีย์') : apiKey ? '•'.repeat(24) : 'ยังไม่มีคีย์'}
              </code>
              {apiKey && (
                <>
                  <button
                    type="button"
                    onClick={() => setApiKeyVisible((v) => !v)}
                    title={apiKeyVisible ? 'ซ่อนคีย์' : 'แสดงคีย์'}
                    aria-label={apiKeyVisible ? 'ซ่อนคีย์' : 'แสดงคีย์'}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer"
                  >
                    {apiKeyVisible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(apiKey)}
                    title="คัดลอกคีย์"
                    aria-label="คัดลอกคีย์"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer"
                  >
                    <Copy className="h-4 w-4" aria-hidden />
                  </button>
                </>
              )}
            </div>
          )}
          {apiKey === 'CHANGE_ME_BEFORE_PRODUCTION' && (
            <div className="flex items-start gap-2 rounded-control bg-warning-soft px-3 py-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-fg" aria-hidden />
              <p className="text-sm text-warning-fg">
                นี่คือคีย์ default ที่ใครอ่านโค้ดต้นทางก็รู้ค่าได้ ยังไม่ปลอดภัย กดหมุนคีย์ใหม่ก่อนเปิดให้เว็บภายนอกใช้งานจริง
              </p>
            </div>
          )}

          {confirmingRegenerate ? (
            <div className="flex flex-wrap items-center gap-2 rounded-control bg-danger-soft p-3">
              <span className="min-w-0 flex-1 basis-60 text-sm text-danger-fg">
                คีย์เก่าจะใช้ไม่ได้ทันที เว็บภายนอกที่ใช้คีย์เดิมอยู่จะเรียก API ไม่ผ่านจนกว่าจะอัปเดตคีย์ใหม่
              </span>
              <button
                onClick={() => setConfirmingRegenerate(false)}
                disabled={regenerating}
                className={buttonClass('secondary', 'sm', 'shrink-0 cursor-pointer')}
              >
                ยกเลิก
              </button>
              <button
                onClick={handleRegenerateApiKey}
                disabled={regenerating}
                className={buttonClass('danger', 'sm', 'shrink-0 cursor-pointer')}
              >
                {regenerating ? 'กำลังหมุน...' : 'ยืนยันหมุนคีย์'}
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmingRegenerate(true)}
              className={buttonClass('secondary', 'sm', 'cursor-pointer')}
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
              หมุนคีย์ใหม่
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
