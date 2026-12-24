'use client';

import { useEffect, useState } from 'react';
import { CalendarClock, Coins, Gift, Info, Loader2, Users } from 'lucide-react';
import { useAdminFeedback } from './admin-feedback';

/**
 * แจกแต้มให้สมาชิก (รอบแจก) — สร้างแล้วแจกทันทีให้สมาชิกที่อนุมัติแล้ว + คนที่ได้รับอนุมัติก่อนวันสิ้นสุด
 * API: /api/admin/point-campaigns · ตาราง ms_point_campaigns (migration 058)
 */

interface Campaign {
  id: number;
  title: string;
  message: string | null;
  points: number;
  endsAt: string;
  createdAt: string;
  cancelledAt: string | null;
  createdByName: string | null;
  grantedCount: number;
  grantedPoints: number;
  state: 'active' | 'ended' | 'cancelled';
}

const STATE_BADGE: Record<Campaign['state'], { label: string; cls: string }> = {
  active: { label: 'กำลังแจก', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  ended: { label: 'สิ้นสุดแล้ว', cls: 'border-slate-200 bg-slate-50 text-slate-500' },
  cancelled: { label: 'หยุดแล้ว', cls: 'border-rose-200 bg-rose-50 text-rose-600' },
};

/** วันที่ (YYYY-MM-DD) ตามเวลาไทย บวก n วัน */
function bangkokDate(addDays = 0): string {
  const d = new Date(Date.now() + addDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(d);
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

export function PointCampaigns() {
  const { notify, confirm } = useAdminFeedback();
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [eligibleNow, setEligibleNow] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [title, setTitle] = useState('ฉลองเปิดเว็บใหม่');
  const [points, setPoints] = useState('30');
  const [endDate, setEndDate] = useState(() => bangkokDate(30));
  const [message, setMessage] = useState('ขอบคุณที่มาร่วมฉลองเปิดเว็บ CS MJU CONNECT ใหม่กับเรา');

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/point-campaigns')
      .then((res) => res.json())
      .then((data) => {
        if (!alive) return;
        setCampaigns(data?.success ? data.campaigns : []);
        setEligibleNow(data?.success ? data.eligibleNow : null);
      })
      .catch(() => alive && setCampaigns([]));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const pointsNum = Number(points);
  const pointsValid = Number.isInteger(pointsNum) && pointsNum >= 1 && pointsNum <= 500;
  const minDate = bangkokDate(1);
  const canSubmit = title.trim().length > 0 && pointsValid && endDate >= minDate && !saving;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    const endLabel = new Date(`${endDate}T00:00:00+07:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
    const ok = await confirm({
      title: `แจก ${pointsNum} แต้ม "${title.trim()}"?`,
      message:
        `สมาชิกที่อนุมัติแล้ว ${eligibleNow?.toLocaleString() ?? '-'} คนจะได้แต้มทันทีพร้อมแจ้งเตือน · ` +
        `คนที่ได้รับอนุมัติก่อนสิ้นวันที่ ${endLabel} จะได้อัตโนมัติ · แจกแล้วดึงแต้มคืนไม่ได้`,
      confirmLabel: 'แจกแต้ม',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/point-campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, message, points: pointsNum, endsAt: `${endDate}T23:59:59+07:00` }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'แจกแต้มไม่สำเร็จ');
      notify(`แจก ${pointsNum} แต้มให้สมาชิก ${data.granted.toLocaleString()} คนแล้ว`, 'success');
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'แจกแต้มไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function cancel(c: Campaign) {
    const ok = await confirm({
      title: `หยุดรอบ "${c.title}"?`,
      message: 'คนที่ได้รับอนุมัติหลังจากนี้จะไม่ได้แต้มรอบนี้ · แต้มที่แจกไปแล้วยังอยู่ ไม่ถูกดึงคืน',
      confirmLabel: 'หยุดรอบแจก',
      danger: true,
    });
    if (!ok) return;
    setBusyId(c.id);
    try {
      const res = await fetch('/api/admin/point-campaigns', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: c.id, action: 'cancel' }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'หยุดรอบแจกไม่สำเร็จ');
      notify(`หยุดรอบ "${c.title}" แล้ว`, 'success');
      setReloadKey((k) => k + 1);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'หยุดรอบแจกไม่สำเร็จ', 'error');
    } finally {
      setBusyId(null);
    }
  }

  const inputCls =
    'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100';

  return (
    <div className="space-y-6">
      <section className="space-y-5 rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <Gift className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900">แจกแต้มให้สมาชิก</h2>
            <p className="text-xs text-slate-500">
              แจกทันทีให้สมาชิกที่อนุมัติแล้วทุกคน และคนที่ได้รับอนุมัติก่อนวันสิ้นสุดจะได้อัตโนมัติ · คนละครั้งต่อรอบ
            </p>
          </div>
        </div>

        <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 sm:col-span-2">
            <span className="text-xs font-bold text-slate-600">ชื่อรอบแจก (ขึ้นในแจ้งเตือน)</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={inputCls} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-bold text-slate-600">แต้มต่อคน</span>
            <div className="relative">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={500}
                value={points}
                onChange={(e) => setPoints(e.target.value)}
                className={`${inputCls} pr-12 tabular-nums`}
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-slate-400">แต้ม</span>
            </div>
            {!pointsValid && <span className="text-[11px] text-rose-600">ใส่จำนวนเต็ม 1–500</span>}
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-bold text-slate-600">สมาชิกใหม่ได้ถ้าอนุมัติก่อนสิ้นวันที่</span>
            <input type="date" value={endDate} min={minDate} onChange={(e) => setEndDate(e.target.value)} className={inputCls} />
          </label>
          <label className="grid gap-1.5 sm:col-span-2">
            <span className="text-xs font-bold text-slate-600">ข้อความแจ้งเตือน (ไม่บังคับ)</span>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={300} rows={2} className={`${inputCls} resize-none`} />
          </label>

          <div className="flex flex-col gap-3 rounded-2xl bg-slate-50 p-4 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-xs text-slate-600">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>
                ได้ทันที <b className="text-slate-900">{eligibleNow?.toLocaleString() ?? '–'} คน</b>
                {pointsValid && eligibleNow != null && (
                  <> · รวม <b className="text-slate-900">{(eligibleNow * pointsNum).toLocaleString()} แต้ม</b></>
                )}
                {' '}· แต้มแจกใช้ในเมนูละลายแต้มได้ แต่ไม่นับเป็นแต้มสะสม
              </span>
            </div>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700 active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="h-4 w-4" />} แจกแต้ม
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-4 rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <h3 className="text-base font-bold text-slate-900">รอบแจกที่ผ่านมา</h3>
        {campaigns === null ? (
          <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
        ) : campaigns.length === 0 ? (
          <p className="rounded-2xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-400">ยังไม่เคยแจกแต้ม</p>
        ) : (
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200">
            {campaigns.map((c) => (
              <li key={c.id} className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-bold text-slate-900">{c.title}</p>
                    <span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATE_BADGE[c.state].cls}`}>
                      {STATE_BADGE[c.state].label}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <Coins className="h-3.5 w-3.5 text-amber-500" /> {c.points} แต้ม/คน
                    </span>
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <Users className="h-3.5 w-3.5 text-slate-400" /> ได้แล้ว {c.grantedCount.toLocaleString()} คน ·{' '}
                      {c.grantedPoints.toLocaleString()} แต้ม
                    </span>
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                      {c.state === 'cancelled' && c.cancelledAt ? `หยุดเมื่อ ${fmtDate(c.cancelledAt)}` : `ถึง ${fmtDate(c.endsAt)}`}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    สร้างเมื่อ {fmtDate(c.createdAt)}
                    {c.createdByName ? ` โดย ${c.createdByName}` : ''}
                  </p>
                </div>
                {c.state === 'active' && (
                  <button
                    onClick={() => cancel(c)}
                    disabled={busyId === c.id}
                    className="justify-self-start whitespace-nowrap rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-bold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50 cursor-pointer sm:justify-self-end"
                  >
                    {busyId === c.id ? 'กำลังหยุด…' : 'หยุดรอบแจก'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
