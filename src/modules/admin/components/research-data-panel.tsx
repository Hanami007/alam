'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Loader2, RefreshCw, XCircle } from 'lucide-react';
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

const STATUS_UI: Record<CheckStatus, { icon: typeof CheckCircle2; tone: string; text: string }> = {
  ok: { icon: CheckCircle2, tone: 'text-emerald-600', text: 'พร้อม' },
  warn: { icon: AlertTriangle, tone: 'text-amber-600', text: 'ควรตรวจ' },
  fail: { icon: XCircle, tone: 'text-rose-600', text: 'ยังไม่พร้อม' },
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
      <div className="rounded-[28px] border border-slate-200/80 bg-white p-8 text-center text-sm text-slate-500 shadow-card">
        {error ? error : <Loader2 className="mx-auto h-5 w-5 animate-spin text-indigo-500" />}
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
      <section className="rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-card">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-800">ระบบพร้อมเก็บข้อมูลหรือยัง</h4>
            <p className="mt-0.5 text-xs text-slate-400">
              พร้อม {ready}/{checks.length} ข้อ · ตรวจสดจากฐานข้อมูล · บันทึกแล้วทั้งหมด {nf.format(data.totalEvents)} เหตุการณ์
            </p>
          </div>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> รีเฟรช
          </button>
        </div>
        <ul className="divide-y divide-slate-100">
          {checks.map((c) => {
            const s = STATUS_UI[c.status];
            return (
              <li key={c.key} className="flex items-start gap-3 py-2.5">
                <s.icon className={`mt-0.5 h-4.5 w-4.5 shrink-0 ${s.tone}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-800">
                    {c.label} <span className={`ml-1 text-xs font-bold ${s.tone}`}>{s.text}</span>
                  </p>
                  <p className="text-xs text-slate-500">{c.detail}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ยอดรายวัน */}
      <section className="rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-card">
        <div className="mb-3">
          <h4 className="text-sm font-bold text-slate-800">เหตุการณ์รายวัน</h4>
          <p className="mt-0.5 text-xs text-slate-400">
            14 วันล่าสุด (เวลาไทย) · ใช้ตรวจทุกสัปดาห์ว่าเหตุการณ์ทุกประเภทยังเข้ามา
            {quietTypes.length > 0 && ` · 3 วันล่าสุดยังไม่มี: ${quietTypes.map((t) => t.label).join(', ')}`}
          </p>
        </div>
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[900px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="sticky left-0 bg-white py-2 pr-3 font-semibold">วันที่</th>
                <th className="px-2 py-2 text-right font-semibold">ผู้ใช้</th>
                {data.types.map((t) => (
                  <th key={t.code} className={`px-2 py-2 text-right font-semibold ${t.isSocialReward ? 'text-indigo-600' : ''}`}>
                    {t.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {days.map((d) => (
                <tr key={d.date} className="border-b border-slate-100">
                  <td className="sticky left-0 whitespace-nowrap bg-white py-1.5 pr-3 font-medium text-slate-700">{thaiDay(d.date)}</td>
                  <td className="px-2 py-1.5 text-right font-bold text-slate-800">{d.activeUsers || <span className="text-slate-300">–</span>}</td>
                  {data.types.map((t) => (
                    <td key={t.code} className="px-2 py-1.5 text-right text-slate-700">
                      {d.counts[t.code] ? nf.format(d.counts[t.code]) : <span className="text-slate-300">–</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">หัวคอลัมน์สีม่วง = รางวัลทางสังคม · ผู้ใช้ = จำนวนคนที่มีเหตุการณ์ในวันนั้น</p>
      </section>

      {/* ส่งออก Excel */}
      <section className="rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-card">
        <h4 className="text-sm font-bold text-slate-800">ส่งออกข้อมูลวิจัย (Excel)</h4>
        <p className="mt-0.5 text-xs text-slate-400">
          ชีต events · users · daily · คำอธิบาย — ผู้ใช้เป็นรหัสสุ่มคงที่ ไม่มีชื่อ อีเมล วันเกิด หรือข้อความ · ระบบบันทึกประวัติการส่งออกทุกครั้ง
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-500">
            ตั้งแต่
            <input
              type="date"
              value={exportRange.from}
              onChange={(e) => setExportRange((r) => ({ ...r, from: e.target.value }))}
              className="mt-1 block h-10 rounded-xl border border-slate-200 px-3 text-sm text-slate-800"
            />
          </label>
          <label className="text-xs text-slate-500">
            ถึง
            <input
              type="date"
              value={exportRange.to}
              onChange={(e) => setExportRange((r) => ({ ...r, to: e.target.value }))}
              className="mt-1 block h-10 rounded-xl border border-slate-200 px-3 text-sm text-slate-800"
            />
          </label>
          <button
            type="button"
            onClick={exportExcel}
            disabled={exporting || !exportRange.from || !exportRange.to}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} ส่งออก Excel
          </button>
        </div>
        {error && <p className="mt-2 text-xs font-semibold text-rose-600">{error}</p>}
      </section>
    </div>
  );
}
