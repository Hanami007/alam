'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ListChecks,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { Badge, Button, IconTile, cardClass, cx, inputClass, type BadgeTone } from '@/components/ui/primitives';
import type { CheckStatus, ResearchOverview } from '@/modules/research/services/research.service';

/**
 * ข้อมูลวิจัย (อยู่ในแท็บสถิติระบบ) — เช็กความพร้อมตามเช็กลิสต์ · ยอดเหตุการณ์รายวัน · ส่งออก Excel แบบไม่ระบุตัวตน
 * ข้อมูลจาก GET /api/admin/research และ GET /api/admin/research/export
 */

const nf = new Intl.NumberFormat('th-TH');
const DAY_MS = 86_400_000;
/** นาฬิกาเซิร์ฟเวอร์ต่างจากเครื่องแอดมินเกินนี้ถือว่าผิด (การนับ "วันถัดไป" จะเพี้ยน) */
const CLOCK_TOLERANCE_MS = 2 * 60_000;

function localDate(offsetDays = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date(Date.now() + offsetDays * DAY_MS));
}

function thaiDay(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' });
}

const STATUS_UI: Record<CheckStatus, { icon: typeof CheckCircle2; tone: string; badge: BadgeTone; text: string }> = {
  ok: { icon: CheckCircle2, tone: 'text-success-fg', badge: 'success', text: 'พร้อม' },
  warn: { icon: AlertTriangle, tone: 'text-warning-fg', badge: 'warning', text: 'ควรตรวจ' },
  fail: { icon: XCircle, tone: 'text-danger-fg', badge: 'danger', text: 'ยังไม่พร้อม' },
};

export function ResearchDataPanel() {
  const [data, setData] = useState<ResearchOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [clockSkewMs, setClockSkewMs] = useState(0);
  // ตารางรายวัน: 14 วันล่าสุด · ส่งออก: ตั้งแต่วันเริ่มเก็บ (หรือ 7 วันล่าสุดถ้ายังไม่ถึง) ถึงวันนี้
  const [view] = useState(() => ({ from: localDate(-13), to: localDate() }));
  const [exportRange, setExportRange] = useState(() => ({ from: '', to: localDate() }));
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sentAt = Date.now();
      const res = await fetch(`/api/admin/research?from=${view.from}&to=${view.to}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || 'โหลดข้อมูลวิจัยไม่สำเร็จ');
      const receivedAt = Date.now();
      setClockSkewMs(new Date(body.serverNow).getTime() - (sentAt + receivedAt) / 2);
      setData(body);
      setExportRange((r) =>
        r.from ? r : { ...r, from: localDate() >= body.period.start ? body.period.start : localDate(-6) }
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [view]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดข้อมูลครั้งแรกตอนเปิดแท็บ
    load();
  }, [load]);

  async function exportExcel() {
    setExporting(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/research/export?from=${exportRange.from}&to=${exportRange.to}`);
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'ส่งออกไม่สำเร็จ');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `research-data_${exportRange.from}_${exportRange.to}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  if (!data) {
    return (
      <div className={cx(cardClass, 'p-8 text-center text-sm text-fg-muted')}>
        {error ? (
          <p className="inline-flex items-center gap-2 text-danger-fg">
            <XCircle className="h-4 w-4 shrink-0" aria-hidden />
            {error}
          </p>
        ) : (
          <Loader2 className="mx-auto h-5 w-5 animate-spin" aria-hidden />
        )}
      </div>
    );
  }

  const checks = data.checks.map((c) =>
    c.key === 'time' && Math.abs(clockSkewMs) > CLOCK_TOLERANCE_MS
      ? { ...c, status: 'warn' as const, detail: `นาฬิกาเซิร์ฟเวอร์ต่างจากเครื่องนี้ ${Math.round(Math.abs(clockSkewMs) / 60_000)} นาที — ตั้งเวลาเซิร์ฟเวอร์ (NTP) ให้ตรงก่อนเริ่มเก็บ` }
      : c
  );
  const ready = checks.filter((c) => c.status === 'ok').length;
  const days = [...data.daily].reverse();
  const recent = data.daily.slice(-3);
  const quietTypes = data.types.filter((t) => recent.every((d) => !d.counts[t.code]));

  return (
    <div className="space-y-4">
      {/* เช็กความพร้อม */}
      <section className={cx(cardClass, 'p-4 sm:p-5')}>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <IconTile icon={ListChecks} tone="emerald" size="sm" />
            <div className="min-w-0 pt-1">
              <h4 className="text-base font-semibold text-fg">ระบบพร้อมเก็บข้อมูลหรือยัง</h4>
              <p className="mt-1 text-sm text-fg-muted">
                พร้อม {ready}/{checks.length} ข้อ · ตรวจสดจากฐานข้อมูล · บันทึกแล้วทั้งหมด {nf.format(data.totalEvents)} เหตุการณ์
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden /> รีเฟรช
          </Button>
        </div>
        <ul className="divide-y divide-line">
          {checks.map((c) => {
            const s = STATUS_UI[c.status];
            return (
              <li key={c.key} className="flex items-start gap-3 py-3">
                <s.icon className={`mt-0.5 h-4.5 w-4.5 shrink-0 ${s.tone}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-fg">
                    {c.label} <Badge tone={s.badge}>{s.text}</Badge>
                  </p>
                  <p className="mt-0.5 text-sm text-fg-muted">{c.detail}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ยอดรายวัน */}
      <section className={cx(cardClass, 'p-4 sm:p-5')}>
        <div className="mb-3 flex items-start gap-2.5">
          <IconTile icon={CalendarDays} tone="cyan" size="sm" />
          <div className="min-w-0 pt-1">
            <h4 className="text-base font-semibold text-fg">เหตุการณ์รายวัน</h4>
            <p className="mt-1 text-sm text-fg-muted">
              14 วันล่าสุด (เวลาไทย) · ใช้ตรวจทุกสัปดาห์ว่าเหตุการณ์ทุกประเภทยังเข้ามา
              {quietTypes.length > 0 && ` · 3 วันล่าสุดยังไม่มี: ${quietTypes.map((t) => t.label).join(', ')}`}
            </p>
          </div>
        </div>
        <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-fg-muted">
                <th className="sticky left-0 bg-surface py-2 pr-3 font-medium">วันที่</th>
                <th className="px-2 py-2 text-right font-medium">ผู้ใช้</th>
                {data.types.map((t) => (
                  <th key={t.code} className={`px-2 py-2 text-right font-medium ${t.isSocialReward ? 'text-primary-soft-fg' : ''}`}>
                    {t.label}
                    {t.isSocialReward && ' *'}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {days.map((d) => (
                <tr key={d.date} className="group border-b border-line transition-colors hover:bg-surface-2">
                  <td className="sticky left-0 whitespace-nowrap bg-surface py-2 pr-3 font-medium text-fg transition-colors group-hover:bg-surface-2">
                    {thaiDay(d.date)}
                  </td>
                  <td className="px-2 py-2 text-right font-semibold text-fg">{d.activeUsers || <span className="text-fg-muted">–</span>}</td>
                  {data.types.map((t) => (
                    <td key={t.code} className="px-2 py-2 text-right text-fg">
                      {d.counts[t.code] ? nf.format(d.counts[t.code]) : <span className="text-fg-muted">–</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* เดิมบอกด้วยสีหัวคอลัมน์อย่างเดียว — เพิ่มเครื่องหมาย * ให้ไม่ต้องพึ่งสี (WCAG 1.4.1) */}
        <p className="mt-3 text-xs text-fg-muted">หัวคอลัมน์ที่มี * = รางวัลทางสังคม · ผู้ใช้ = จำนวนคนที่มีเหตุการณ์ในวันนั้น</p>
      </section>

      {/* ส่งออก Excel */}
      <section className={cx(cardClass, 'p-4 sm:p-5')}>
        <div className="flex items-start gap-2.5">
          <IconTile icon={FileSpreadsheet} tone="brand" size="sm" />
          <div className="min-w-0 pt-1">
            <h4 className="text-base font-semibold text-fg">ส่งออกข้อมูลวิจัย (Excel)</h4>
            <p className="mt-1 text-sm text-fg-muted">
              ชีต events · users · daily · คำอธิบาย — ผู้ใช้เป็นรหัสสุ่มคงที่ ไม่มีชื่อ อีเมล วันเกิด หรือข้อความ · ระบบบันทึกประวัติการส่งออกทุกครั้ง
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="block w-full space-y-1.5 sm:w-44">
            <span className="block text-sm font-medium text-fg">ตั้งแต่</span>
            <input
              type="date"
              value={exportRange.from}
              onChange={(e) => setExportRange((r) => ({ ...r, from: e.target.value }))}
              className={inputClass}
            />
          </label>
          <label className="block w-full space-y-1.5 sm:w-44">
            <span className="block text-sm font-medium text-fg">ถึง</span>
            <input
              type="date"
              value={exportRange.to}
              onChange={(e) => setExportRange((r) => ({ ...r, to: e.target.value }))}
              className={inputClass}
            />
          </label>
          <Button onClick={exportExcel} disabled={exporting || !exportRange.from || !exportRange.to} className="w-full sm:w-auto">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />} ส่งออก Excel
          </Button>
        </div>
        {error && (
          <p className="mt-3 flex items-start gap-1.5 text-sm text-danger-fg">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0">{error}</span>
          </p>
        )}
      </section>
    </div>
  );
}
