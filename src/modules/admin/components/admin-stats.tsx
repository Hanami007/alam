'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Building2,
  ChevronRight,
  Download,
  EyeOff,
  Flag,
  FlaskConical,
  Heart,
  HeartHandshake,
  Image as ImageIcon,
  Loader2,
  LogIn,
  MapPin,
  MessageCircle,
  Newspaper,
  RefreshCw,
  ShieldBan,
  Sparkles,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  Vote,
} from 'lucide-react';
import type { AdminStats as AdminStatsData, CountItem } from '@/modules/admin/services/stats.service';
import { ResearchDataPanel } from './research-data-panel';
import { useAdminFeedback } from './admin-feedback';
import { IconTile, buttonClass, cardClass, cardInteractiveClass, cx, type TileTone } from '@/components/ui/primitives';

/**
 * แท็บ "สถิติ" — ข้อมูลจริงจาก GET /api/admin/stats
 *
 * กราฟทุกตัวเป็นชุดข้อมูลเดียว ใช้สีเดียว (token primary ผ่านเกณฑ์ contrast ทั้งโหมดสว่าง/มืด) จึงไม่มี legend —
 * หัวกราฟบอกแล้วว่าวัดอะไร แท่งกว้างไม่เกิน 24px ปลายมน 4px ตัวเลขใช้สีตัวหนังสือ ไม่ใช้สีแท่ง
 * ไอคอนเป็นกล่องไล่สีตามความหมาย (IconTile) แค่ของตกแต่ง ความหมายอยู่ที่ข้อความเสมอ · แท่งกราฟยังเป็นสีเดียว ไม่ไล่สี
 * ชี้เมาส์ที่แท่งเพื่อดูค่า และดาวน์โหลดเป็นรายงาน Excel ได้ (ใช้แทนมุมมองตาราง)
 */

const nf = new Intl.NumberFormat('th-TH');

// เหรียญอันดับ 1–3 เป็นวงกลมมีตัวเลข (เลิกใช้อีโมจิเหรียญ) — สีเหรียญเป็นข้อยกเว้นของระบบสี, ตัวเลขผ่าน 4.5:1 ทุกวง
const MEDAL_DISC = ['bg-[#F59E0B] text-[#0F172A]', 'bg-[#CBD5E1] text-[#0F172A]', 'bg-[#C2410C] text-white'];

type AdminTab = 'users' | 'reports' | 'members';

function monthLabel(yyyyMm: string, withYear = false) {
  const [y, m] = yyyyMm.split('-').map(Number);
  return new Intl.DateTimeFormat('th-TH', withYear ? { month: 'short', year: '2-digit' } : { month: 'short' }).format(
    new Date(y, m - 1, 1)
  );
}

// ─── ชิ้นส่วน ────────────────────────────────────────────────────────────────

function SectionTitle({ icon, tone = 'brand', title, caption }: { icon: typeof Users; tone?: TileTone; title: string; caption?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h3 className="flex items-center gap-2.5 text-lg font-bold text-fg">
        <IconTile icon={icon} tone={tone} size="sm" /> {title}
      </h3>
      {caption && <p className="text-sm text-fg-muted">{caption}</p>}
    </div>
  );
}

// การ์ดตัวเลข (แบบวิดเจ็ตสถิติหน้าฟีด): กล่องไอคอนสีตามความหมาย · ตัวเลขไล่สี · ป้าย
function StatTile({
  icon,
  tone = 'brand',
  label,
  value,
  hint,
}: {
  icon: typeof Users;
  tone?: TileTone;
  label: string;
  value: number;
  hint?: string;
}) {
  return (
    <div className={cx(cardClass, 'p-4')}>
      <IconTile icon={icon} tone={tone} size="sm" />
      <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
        <span className="text-gradient">{nf.format(value)}</span>
      </p>
      <p className="mt-1.5 text-sm leading-snug text-fg-muted">{label}</p>
      {hint && <p className="mt-0.5 text-xs text-fg-muted">{hint}</p>}
    </div>
  );
}

function Card({ title, subtitle, children, className = '' }: { title: string; subtitle?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cx(cardClass, 'p-4 sm:p-5', className)}>
      <div className="mb-4">
        <h4 className="text-base font-semibold text-fg">{title}</h4>
        {subtitle && <p className="mt-0.5 text-sm text-fg-muted">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

// ว่าง: ข้อความกลางๆ ไม่ใส่กล่องซ้อนในการ์ด
function Empty({ text = 'ยังไม่มีข้อมูล' }: { text?: string }) {
  return <p className="py-8 text-center text-sm text-fg-muted">{text}</p>;
}

/**
 * กราฟแท่งแนวตั้ง — แท่งสีเดียว (primary) ตัวเลขอยู่บนหัวแท่ง แท่งสูงสุดเน้นที่ตัวเลข (สีข้อความหลัก)
 * sort='asc' เรียงจากน้อยไปมาก (ซ้าย→ขวา) ส่วนข้อมูลที่มีลำดับในตัวอยู่แล้ว (เช่น รุ่น) ใช้ 'none'
 * stripPrefix ตัดคำซ้ำหน้าป้าย (เช่น "รุ่น ") ให้ป้ายใต้แท่งสั้นลง แล้วไปบอกครั้งเดียวที่ axisLabel
 */
function VBarChart({
  items,
  unit = 'คน',
  empty,
  sort = 'asc',
  stripPrefix,
  axisLabel,
}: {
  items: CountItem[];
  unit?: string;
  empty?: string;
  sort?: 'asc' | 'none';
  stripPrefix?: string;
  axisLabel?: string;
}) {
  // แตะแท่งเพื่อดูจำนวน (มือถือไม่มี hover) — hook ต้องอยู่ก่อน return ด้านล่าง
  const [picked, setPicked] = useState<string | null>(null);
  if (items.length === 0) return <Empty text={empty} />;
  const rows = sort === 'asc' ? [...items].sort((a, b) => a.count - b.count) : items;
  const max = Math.max(...rows.map((i) => i.count), 1);
  // แท่งเยอะ (> 12) ตัวเลขบนหัวแท่งจะชนกัน — แสดงเฉพาะแท่งสูงสุด ที่เหลือดูจาก tooltip
  const dense = rows.length > 12;
  const shortLabel = (label: string) => (stripPrefix && label.startsWith(stripPrefix) ? label.slice(stripPrefix.length) : label);

  return (
    <div>
      <div className="relative h-48">
        {[1 / 3, 2 / 3].map((f) => (
          <div key={f} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${f * 80}%` }} />
        ))}
        <div className="relative flex h-full items-end gap-2 border-b border-line sm:gap-3">
          {rows.map((item, i) => {
            const isMax = item.count === max;
            return (
              <button
                type="button"
                key={item.label}
                onClick={() => setPicked((v) => (v === item.label ? null : item.label))}
                className="group relative flex h-full min-w-0 flex-1 cursor-default flex-col items-center justify-end"
                title={`${item.label}: ${nf.format(item.count)} ${unit}`}
              >
                {(!dense || isMax) && (
                  <span className={`mb-1 text-xs tabular-nums ${isMax ? 'font-semibold text-fg' : 'font-medium text-fg-muted'}`}>
                    {nf.format(item.count)}
                  </span>
                )}
                <div
                  className={`w-full max-w-6 rounded-t-[4px] transition-colors group-hover:bg-primary-hover ${picked === item.label ? 'bg-primary-hover' : 'bg-primary'}`}
                  style={{ height: `${Math.max((item.count / max) * 80, 2)}%` }}
                />
                <div
                  className={`pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-control border border-line bg-surface px-2 py-1 text-xs text-fg shadow-pop group-hover:block ${
                    i >= rows.length / 2 ? 'right-0' : 'left-0'
                  } ${picked === item.label ? 'block' : 'hidden'}`}
                >
                  {item.label} · {nf.format(item.count)} {unit}
                </div>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-2 flex gap-2 sm:gap-3">
        {rows.map((item) => (
          <span
            key={item.label}
            className="line-clamp-2 min-w-0 flex-1 break-words text-center text-xs leading-tight text-fg-muted"
          >
            {shortLabel(item.label)}
          </span>
        ))}
      </div>
      {axisLabel && <p className="mt-1.5 text-center text-xs font-medium text-fg-muted">{axisLabel}</p>}
    </div>
  );
}

/** คอลัมน์รายเดือน — ติดตัวเลขเฉพาะเดือนล่าสุดและเดือนที่สูงสุด ที่เหลือดูจาก tooltip */
function MonthColumnChart({ items }: { items: CountItem[] }) {
  // แตะแท่งเพื่อดูจำนวน (มือถือไม่มี hover) — แตะซ้ำเพื่อซ่อน
  const [picked, setPicked] = useState<number | null>(null);
  const max = Math.max(...items.map((i) => i.count), 1);
  const peakIndex = items.reduce((best, item, i) => (item.count > items[best].count ? i : best), 0);
  const total = items.reduce((sum, i) => sum + i.count, 0);
  if (total === 0) return <Empty text="ยังไม่มีการสมัครใน 12 เดือนนี้" />;

  return (
    <div>
      <div className="relative h-44">
        {/* เส้นตารางบาง 3 เส้น (ทึบ ไม่ใช่เส้นประ) */}
        {[0.25, 0.5, 0.75].map((f) => (
          <div key={f} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${f * 85}%` }} />
        ))}
        <div className="relative flex h-full items-end gap-1 border-b border-line sm:gap-2">
          {items.map((item, i) => {
            const showLabel = item.count > 0 && (i === items.length - 1 || i === peakIndex);
            return (
              <button
                type="button"
                key={item.label}
                onClick={() => setPicked((v) => (v === i ? null : i))}
                aria-label={`${monthLabel(item.label, true)} ${nf.format(item.count)} คน`}
                className="group relative flex h-full flex-1 cursor-default flex-col items-center justify-end"
              >
                {showLabel && <span className="mb-1 text-xs font-medium text-fg tabular-nums">{nf.format(item.count)}</span>}
                <div
                  className={`w-full max-w-6 rounded-t-[4px] transition-colors group-hover:bg-primary-hover ${picked === i ? 'bg-primary-hover' : 'bg-primary'} ${item.count === 0 ? 'opacity-0' : ''}`}
                  style={{ height: `${(item.count / max) * 85}%` }}
                />
                {/* tooltip — พื้นที่ชี้/แตะคือทั้งคอลัมน์ ไม่ใช่แค่แท่ง · ครึ่งขวาชิดขวา ไม่ให้ล้นขอบการ์ดบนมือถือ */}
                <div
                  className={`pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-control border border-line bg-surface px-2 py-1 text-xs text-fg shadow-pop group-hover:block ${
                    i >= items.length / 2 ? 'right-0' : 'left-0'
                  } ${picked === i ? 'block' : 'hidden'}`}
                >
                  {monthLabel(item.label, true)} · {nf.format(item.count)} คน
                </div>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-2 flex gap-1 sm:gap-2">
        {items.map((item, i) => (
          <span
            key={item.label}
            className={`min-w-0 flex-1 text-center text-xs ${i === items.length - 1 ? 'font-medium text-fg' : 'text-fg-muted'}`}
          >
            {monthLabel(item.label)}
          </span>
        ))}
      </div>
    </div>
  );
}

function AttentionChip({
  icon: Icon,
  label,
  value,
  onClick,
}: {
  icon: typeof Flag;
  label: string;
  value: number;
  onClick?: () => void;
}) {
  const needsAction = value > 0;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cx(cardClass, onClick && cardInteractiveClass, 'group flex items-center gap-3 px-4 py-3 text-left cursor-pointer disabled:cursor-default')}
    >
      {/* มีงานค้าง = โทนส้ม (เตือน) · ไม่มี = โทนเขียว (เรียบร้อย) — ข้อความด้านขวาบอกความหมายเสมอ */}
      <IconTile icon={Icon} tone={needsAction ? 'amber' : 'emerald'} size="md" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-fg">{label}</p>
        <p className="text-xs text-fg-muted">
          {needsAction ? (
            <>
              <span className="text-sm font-semibold text-fg tabular-nums">{nf.format(value)}</span> รายการรอดำเนินการ
            </>
          ) : (
            'ไม่มีงานค้าง'
          )}
        </p>
      </div>
      {onClick && <ChevronRight className="h-4 w-4 shrink-0 text-fg-muted group-hover:text-fg" aria-hidden />}
    </button>
  );
}

// ─── ดาวน์โหลด Excel ───────────────────────────────────────────────────────────

/**
 * รายงานสถิติเป็น Excel ที่จัดหน้าแล้ว (สร้างฝั่งเซิร์ฟเวอร์ — src/modules/admin/services/stats-export.ts)
 * hideNames: แผ่นแต้มสะสม/ข้อมูลดิบแสดงรหัสผู้ใช้แทนชื่อจริง
 */
async function downloadStatsExcel(hideNames: boolean) {
  const res = await fetch(`/api/admin/stats/export${hideNames ? '?hideNames=1' : ''}`);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'ดาวน์โหลดรายงานไม่สำเร็จ');
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'alumni-stats.xlsx';
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── หน้าแท็บ ────────────────────────────────────────────────────────────────

export function AdminStats({ onNavigate }: { onNavigate?: (tab: AdminTab) => void }) {
  const [stats, setStats] = useState<AdminStatsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [hideNames, setHideNames] = useState(false);
  const { notify } = useAdminFeedback();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/stats');
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'โหลดสถิติไม่สำเร็จ');
      setStats(data);
    } catch (err: any) {
      setError(err.message || 'โหลดสถิติไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลครั้งแรกเมื่อเปิดแท็บ
    load();
  }, [load]);

  if (loading && !stats) {
    return (
      <div className="space-y-4">
        <div className="h-40 animate-pulse rounded-card bg-line" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-card bg-line" />)}
        </div>
        <p className="flex items-center justify-center gap-2 py-4 text-sm text-fg-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> กำลังโหลดสถิติ...
        </p>
      </div>
    );
  }
  if (error && !stats) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-danger-soft p-4 text-sm text-danger-fg">
        <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> {error}</span>
        <button onClick={load} className={buttonClass('secondary', 'sm', 'cursor-pointer')}>ลองใหม่</button>
      </div>
    );
  }
  if (!stats) return null;

  const m = stats.members;
  const e = stats.engagement;
  const updated = new Date(stats.generatedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
  const alumniPct = m.approved > 0 ? (m.alumni / m.approved) * 100 : 0;
  const signups12m = stats.signupsByMonth.reduce((sum, i) => sum + i.count, 0);
  const topPoints = stats.topContributors[0]?.points || 1;

  return (
    <div className="space-y-8">
      {/* ── แถบหลัก: ตัวเลขเด่นตัวเดียวของหน้า ─────────────────────────── */}
      <section className={cx(cardClass, 'p-4 sm:p-5')}>
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-2.5 text-sm text-fg-muted">
              <IconTile icon={BarChart3} tone="brand" size="sm" /> สมาชิกในระบบ (อนุมัติแล้ว)
            </p>
            <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
              <span className="text-gradient">{nf.format(m.approved)}</span>
            </p>
            <p className="mt-2 text-sm text-fg-muted">
              สมัครใหม่ <span className="font-medium tabular-nums text-fg">+{nf.format(m.newLast30Days)}</span> คนใน 30 วัน ·
              Head <span className="font-medium tabular-nums text-fg">{nf.format(m.generationLeaders)}</span> คน
            </p>

            {/* ผู้ใช้ active — นับจากการใช้งานจริง (ไม่ใช่แค่การล็อกอิน) · แบ่งด้วยเส้น ไม่ซ้อนกล่องในการ์ด */}
            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 sm:grid-cols-4">
              {[
                { label: 'ออนไลน์ตอนนี้', value: m.activeNow, live: true },
                { label: 'ใช้งานวันนี้', value: m.activeToday },
                { label: '7 วันล่าสุด', value: m.active7Days },
                { label: '30 วันล่าสุด', value: m.activeLast30Days },
              ].map((a) => (
                <div key={a.label}>
                  <p className="flex items-center gap-1.5 text-xs text-fg-muted">
                    {a.live && <span className="h-2 w-2 shrink-0 rounded-full bg-success" aria-hidden />}
                    {a.label}
                  </p>
                  <p className="text-lg font-semibold tabular-nums text-fg">{nf.format(a.value)} <span className="text-xs font-normal text-fg-muted">คน</span></p>
                </div>
              ))}
            </div>
          </div>

          {/* สัดส่วนศิษย์เก่า / ศิษย์ปัจจุบัน — มีข้อความ + จุดสีกำกับ ไม่ใช้สีอย่างเดียว */}
          <div className="w-full max-w-sm">
            <div className="mb-1.5 flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm text-fg-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden />
                ศิษย์เก่า <b className="font-semibold tabular-nums text-fg">{nf.format(m.alumni)}</b>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full bg-control" aria-hidden />
                ศิษย์ปัจจุบัน <b className="font-semibold tabular-nums text-fg">{nf.format(m.studying)}</b>
              </span>
            </div>
            <div className="flex h-2 gap-0.5 overflow-hidden rounded-full">
              {m.alumni > 0 && <div className="bg-primary" style={{ width: `${alumniPct}%` }} />}
              {m.studying > 0 && <div className="flex-1 bg-control" />}
              {m.approved === 0 && <div className="flex-1 bg-surface-2" />}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-fg-muted">อัปเดต {updated} · ไม่นับบัญชีแอดมิน</p>
              <div className="flex flex-wrap gap-2 [&>*]:whitespace-nowrap">
                <button
                  onClick={load}
                  disabled={loading}
                  className={buttonClass('secondary', 'sm', 'cursor-pointer')}
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden /> รีเฟรช
                </button>
                <label
                  className="inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-full px-2.5 text-sm text-fg transition-colors hover:bg-surface-2"
                  title="แผ่นแต้มสะสมแสดงรหัสผู้ใช้แทนชื่อจริง — ใช้ตอนจะส่งต่อไฟล์"
                >
                  <input
                    type="checkbox"
                    checked={hideNames}
                    onChange={(e) => setHideNames(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  ปิดชื่อจริง
                </label>
                <button
                  onClick={async () => {
                    setDownloading(true);
                    try {
                      await downloadStatsExcel(hideNames);
                    } catch (e) {
                      notify((e as Error).message, 'error');
                    } finally {
                      setDownloading(false);
                    }
                  }}
                  disabled={downloading}
                  className={buttonClass('primary', 'sm', 'cursor-pointer')}
                >
                  {downloading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />} ดาวน์โหลด Excel
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── งานค้าง ───────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <AttentionChip icon={UserCheck} label="สมาชิกรออนุมัติ" value={m.pending} onClick={onNavigate && (() => onNavigate('users'))} />
        <AttentionChip icon={Flag} label="รายงานเนื้อหา" value={stats.moderation.pendingReports} onClick={onNavigate && (() => onNavigate('reports'))} />
      </div>

      {/* ── สมาชิก ───────────────────────────────────────────────────── */}
      <div className="space-y-3">
        <SectionTitle icon={Users} tone="blue" title="ภาพรวมสมาชิก" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile icon={UserPlus} tone="emerald" label="สมัครใหม่ (30 วัน)" value={m.newLast30Days} />
          <StatTile icon={LogIn} tone="cyan" label="ใช้งานใน 7 วัน" value={m.active7Days} hint={`วันนี้ ${nf.format(m.activeToday)} คน`} />
          <StatTile icon={HeartHandshake} tone="pink" label="ยินดีให้คำแนะนำ" value={m.mentors} />
          <StatTile icon={BookOpen} tone="blue" label="อยู่ในหนังสือรุ่น" value={m.inYearbook} hint={m.rejected > 0 ? `ถูกปฏิเสธ ${nf.format(m.rejected)} คน` : undefined} />
        </div>
        <Card title="ผู้สมัครรายเดือน" subtitle={`12 เดือนล่าสุด · รวม ${nf.format(signups12m)} คน · แตะหรือชี้ที่แท่งเพื่อดูจำนวน`}>
          <MonthColumnChart items={stats.signupsByMonth} />
        </Card>
      </div>

      {/* ── ข้อมูลศิษย์เก่า ───────────────────────────────────────────── */}
      <div className="space-y-3">
        <SectionTitle icon={MapPin} tone="cyan" title="ข้อมูลศิษย์เก่า" caption="นับเฉพาะสมาชิกที่อนุมัติแล้ว" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card title="สมาชิกตามรุ่น" subtitle="เรียงตามรุ่น">
            <VBarChart items={stats.byGeneration} sort="none" stripPrefix="รุ่น " axisLabel="รุ่น" />
          </Card>
          <Card title="ประเภทสายงาน" subtitle="เฉพาะคนที่กรอกที่ทำงาน · เรียงน้อยไปมาก">
            <VBarChart items={stats.careerTypes} empty="ยังไม่มีใครกรอกที่ทำงาน" />
          </Card>
          <Card title="จังหวัดภูมิลำเนา" subtitle="8 อันดับแรก · เรียงน้อยไปมาก">
            <VBarChart items={stats.hometownProvinces} />
          </Card>
          <Card title="สถานที่ทำงาน" subtitle="8 อันดับแรก รวมต่างประเทศ · เรียงน้อยไปมาก">
            <VBarChart items={stats.workLocations} empty="ยังไม่มีใครกรอกที่ทำงาน" />
          </Card>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card title="บริษัท / องค์กรที่มีศิษย์เก่ามากที่สุด" subtitle="5 อันดับแรก">
            {stats.topCompanies.length === 0 ? (
              <Empty text="ยังไม่มีใครกรอกที่ทำงาน" />
            ) : (
              <ul className="divide-y divide-line">
                {stats.topCompanies.map((c) => (
                  <li key={c.label} className="flex items-center gap-3 py-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-muted">
                      <Building2 className="h-4 w-4" aria-hidden />
                    </div>
                    <span className="min-w-0 flex-1 text-sm text-fg">{c.label}</span>
                    <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-fg">{nf.format(c.count)} <span className="text-xs font-normal text-fg-muted">คน</span></span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="แต้มสะสมสูงสุด" subtitle="5 อันดับแรก">
            {stats.topContributors.length === 0 ? (
              <Empty text="ยังไม่มีใครได้แต้ม" />
            ) : (
              <ol className="space-y-3">
                {stats.topContributors.map((c, i) => (
                  <li key={c.id}>
                    <div className="mb-1 flex items-center gap-2">
                      <span
                        className={cx(
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs tabular-nums',
                          MEDAL_DISC[i] ? cx('font-bold', MEDAL_DISC[i]) : 'font-medium text-fg-muted',
                        )}
                      >
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1 text-sm font-medium text-fg">{c.name}</span>
                      <span className="shrink-0 text-xs text-fg-muted">{c.generation ?? ''}</span>
                      <span className="min-w-16 shrink-0 whitespace-nowrap text-right text-xs font-semibold tabular-nums text-fg">{nf.format(c.points)} แต้ม</span>
                    </div>
                    <div className="ml-7 h-1.5 rounded-full bg-surface-2">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(c.points / topPoints) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>

      {/* ── การมีส่วนร่วม ─────────────────────────────────────────────── */}
      <div className="space-y-3">
        <SectionTitle icon={Sparkles} tone="pink" title="การมีส่วนร่วม" caption="สะสมทั้งหมด" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile icon={Newspaper} tone="brand" label="โพสต์ที่เผยแพร่" value={e.publishedPosts} hint={`ใหม่ ${nf.format(e.postsLast30Days)} ใน 30 วัน`} />
          <StatTile icon={MessageCircle} tone="blue" label="ความคิดเห็น" value={e.comments} hint={`ใหม่ ${nf.format(e.commentsLast30Days)} ใน 30 วัน`} />
          <StatTile icon={Heart} tone="pink" label="ถูกใจโพสต์" value={e.postReactions} hint={`ความคิดเห็น ${nf.format(e.commentReactions)} · ดาวหนังสือรุ่น ${nf.format(e.yearbookStars)}`} />
          <StatTile icon={Vote} tone="amber" label="โหวตโพล" value={e.pollVotes} hint={`โหวต HOF รอบนี้ ${nf.format(e.hofVotesCurrentCampaign)}`} />
        </div>
      </div>

      {/* ── การดูแลเนื้อหา ───────────────────────────────────────────── */}
      <div className="space-y-3">
        <SectionTitle icon={ShieldBan} tone="rose" title="การดูแลเนื้อหา" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile icon={Flag} tone="rose" label="รายงานรอตรวจ" value={stats.moderation.pendingReports} />
          <StatTile icon={EyeOff} tone="brand" label="โพสต์ที่ซ่อนอยู่" value={stats.moderation.hiddenPosts} />
          <StatTile icon={EyeOff} tone="brand" label="ความคิดเห็นที่ซ่อนอยู่" value={stats.moderation.hiddenComments} />
          <StatTile icon={ShieldBan} tone="rose" label="คำต้องห้ามในระบบ" value={stats.moderation.bannedKeywords} />
        </div>
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
          <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden /> รูปภาพในระบบทั้งหมด {nf.format(e.photos)} รูป
          <Trophy className="ml-3 h-3.5 w-3.5 shrink-0" aria-hidden /> ข้อมูลทั้งหมดในหน้านี้ดาวน์โหลดเป็นรายงาน Excel ได้
        </p>
      </div>

      {/* ── ข้อมูลวิจัย ─────────────────────────────────────────────── */}
      <div className="space-y-3">
        <SectionTitle icon={FlaskConical} tone="brand" title="ข้อมูลวิจัย" caption="ช่วงเก็บข้อมูล 15 ธ.ค. 2569 – 13 ม.ค. 2570" />
        <ResearchDataPanel />
      </div>
    </div>
  );
}
