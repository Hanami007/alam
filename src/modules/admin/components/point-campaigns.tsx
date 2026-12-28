'use client';

import { useEffect, useState } from 'react';
import { CalendarClock, Coins, Gift, Info, Loader2, Users, XCircle } from 'lucide-react';
import { Badge, Button, IconTile, SectionHeader, cardClass, cx, inputClass, type BadgeTone } from '@/components/ui/primitives';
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

const STATE_BADGE: Record<Campaign['state'], { label: string; tone: BadgeTone }> = {
  active: { label: 'กำลังแจก', tone: 'success' },
  ended: { label: 'สิ้นสุดแล้ว', tone: 'neutral' },
  cancelled: { label: 'หยุดแล้ว', tone: 'danger' },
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

  return (
    <div className="space-y-6">
      <section className={cx(cardClass, 'space-y-5 p-4 sm:p-5')}>
        <div className="flex items-start gap-3">
          <IconTile icon={Gift} tone="emerald" size="md" />
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-lg font-bold text-fg">แจกแต้มให้สมาชิก</h2>
            <p className="text-sm text-fg-muted">
              แจกทันทีให้สมาชิกที่อนุมัติแล้วทุกคน และคนที่ได้รับอนุมัติก่อนวันสิ้นสุดจะได้อัตโนมัติ · คนละครั้งต่อรอบ
            </p>
          </div>
        </div>

        <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 sm:col-span-2">
            <span className="text-sm font-medium text-fg">ชื่อรอบแจก (ขึ้นในแจ้งเตือน)</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={inputClass} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium text-fg">แต้มต่อคน</span>
            <div className="relative">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={500}
                value={points}
                onChange={(e) => setPoints(e.target.value)}
                aria-invalid={!pointsValid}
                className={`${inputClass} pr-12 tabular-nums`}
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-fg-muted">แต้ม</span>
            </div>
            {!pointsValid && (
              <span className="flex items-center gap-1 text-xs text-danger-fg">
                <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                ใส่จำนวนเต็ม 1–500
              </span>
            )}
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium text-fg">สมาชิกใหม่ได้ถ้าอนุมัติก่อนสิ้นวันที่</span>
            <input type="date" value={endDate} min={minDate} onChange={(e) => setEndDate(e.target.value)} className={inputClass} />
          </label>
          <label className="grid gap-1.5 sm:col-span-2">
            <span className="text-sm font-medium text-fg">ข้อความแจ้งเตือน (ไม่บังคับ)</span>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={300}
              rows={2}
              className={cx(inputClass, 'min-h-24 resize-none py-2.5')}
            />
          </label>

          {/* สรุปก่อนกดแจก — แยกด้วยเส้น ไม่ซ้อนกล่องในการ์ด */}
          <div className="flex flex-col gap-3 border-t border-line pt-4 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-sm text-fg-muted">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                ได้ทันที <b className="font-semibold text-fg tabular-nums">{eligibleNow?.toLocaleString() ?? '–'} คน</b>
                {pointsValid && eligibleNow != null && (
                  <> · รวม <b className="font-semibold text-fg tabular-nums">{(eligibleNow * pointsNum).toLocaleString()} แต้ม</b></>
                )}
                {' '}· แต้มแจกใช้ในเมนูละลายแต้มได้ แต่ไม่นับเป็นแต้มสะสม
              </span>
            </div>
            <Button type="submit" disabled={!canSubmit} className="shrink-0 whitespace-nowrap">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Gift className="h-4 w-4" aria-hidden />} แจกแต้ม
            </Button>
          </div>
        </form>
      </section>

      <section className={cx(cardClass, 'space-y-4 p-4 sm:p-5')}>
        <SectionHeader title="รอบแจกที่ผ่านมา" icon={CalendarClock} tone="blue" />
        {campaigns === null ? (
          <div className="h-20 animate-pulse rounded-control bg-line" />
        ) : campaigns.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-fg-muted">ยังไม่เคยแจกแต้ม</p>
        ) : (
          <ul className="-mx-4 divide-y divide-line border-t border-line sm:-mx-5">
            {campaigns.map((c) => (
              <li
                key={c.id}
                className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4 py-3 transition-colors hover:bg-surface-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 break-words text-sm font-medium text-fg">{c.title}</p>
                    <Badge tone={STATE_BADGE[c.state].tone} className="whitespace-nowrap">
                      {STATE_BADGE[c.state].label}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
                      <Coins className="h-3.5 w-3.5" aria-hidden /> {c.points} แต้ม/คน
                    </span>
                    <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
                      <Users className="h-3.5 w-3.5" aria-hidden /> ได้แล้ว {c.grantedCount.toLocaleString()} คน ·{' '}
                      {c.grantedPoints.toLocaleString()} แต้ม
                    </span>
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                      {c.state === 'cancelled' && c.cancelledAt ? `หยุดเมื่อ ${fmtDate(c.cancelledAt)}` : `ถึง ${fmtDate(c.endsAt)}`}
                    </span>
                  </div>
                  <p className="text-xs text-fg-muted">
                    สร้างเมื่อ {fmtDate(c.createdAt)}
                    {c.createdByName ? ` โดย ${c.createdByName}` : ''}
                  </p>
                </div>
                {c.state === 'active' && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => cancel(c)}
                    disabled={busyId === c.id}
                    className="justify-self-start whitespace-nowrap sm:justify-self-end"
                  >
                    {busyId === c.id ? 'กำลังหยุด…' : 'หยุดรอบแจก'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
