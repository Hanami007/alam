'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, FileText, FileUp, Info, Loader2, Trash2, Upload } from 'lucide-react';
import { Badge, IconTile, SectionHeader, buttonClass, cardClass, cx } from '@/components/ui/primitives';
import { useAdminFeedback } from './admin-feedback';

/**
 * นำเข้ารายชื่อนักศึกษาทางการ (PDF จาก edu.mju.ac.th → StudentList) — แยกศิษย์เก่า/ศิษย์ปัจจุบันอัตโนมัติ
 * ไม่มีสถานะ / 11 รักษาสภาพ = ศิษย์ปัจจุบัน · สถานะอื่นทั้งหมด = ศิษย์เก่า (ดู roster.service.ts)
 * อ่านไฟล์ทีละไฟล์ (nginx จำกัด body 1MB) → โชว์ตัวอย่าง → แอดมินกดยืนยันถึงบันทึก
 */

type RosterStatus = 'studying' | 'alumni';
interface RosterRow {
  studentId: string;
  fullName: string | null;
  entryYearBE: number | null;
  statusCode: number | null;
  statusText: string | null;
}
interface RosterChange {
  userId: number;
  name: string;
  studentId: string;
  from: RosterStatus | null;
  to: RosterStatus;
  statusText: string | null;
}
interface FilePreview {
  key: string;
  fileName: string;
  entryYearBE: number | null;
  program: string | null;
  warnings: string[];
  total: number;
  studying: number;
  alumni: number;
  matched: number;
  changes: RosterChange[];
  notes: { studentId: string; note: string }[];
  rows: RosterRow[];
}
interface YearSummary {
  entryYearBE: number | null;
  total: number;
  studying: number;
  alumni: number;
  importedAt: string;
  sourceLabel: string | null;
}

const STATUS_LABEL: Record<RosterStatus, string> = { studying: 'ศิษย์ปัจจุบัน', alumni: 'ศิษย์เก่า' };

export function RosterImport() {
  const { notify, confirm } = useAdminFeedback();
  const [years, setYears] = useState<YearSummary[] | null>(null);
  const [previews, setPreviews] = useState<FilePreview[]>([]);
  const [reading, setReading] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // โหลดสรุปรายชื่อที่นำเข้าแล้ว — เพิ่ม summaryKey เพื่อโหลดใหม่หลังบันทึก
  const [summaryKey, setSummaryKey] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch('/api/admin/roster')
      .then((res) => res.json())
      .then((data) => alive && setYears(data?.success ? data.years : []))
      .catch(() => alive && setYears([]));
    return () => {
      alive = false;
    };
  }, [summaryKey]);

  async function readFiles(list: FileList | File[]) {
    const files = [...list].filter((f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf');
    if (files.length === 0) {
      notify('เลือกได้เฉพาะไฟล์ PDF', 'error');
      return;
    }
    for (const file of files) {
      setReading(file.name);
      try {
        const form = new FormData();
        form.append('file', file);
        const res = await fetch('/api/admin/roster', { method: 'POST', body: form });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) {
          notify(`${file.name}: ${data?.error || 'อ่านไฟล์ไม่สำเร็จ'}`, 'error');
          continue;
        }
        setPreviews((prev) => [...prev.filter((p) => p.fileName !== file.name), { key: `${file.name}-${Date.now()}`, ...data }]);
      } catch {
        notify(`${file.name}: อ่านไฟล์ไม่สำเร็จ`, 'error');
      }
    }
    setReading(null);
  }

  // รวมทุกไฟล์ (รหัสซ้ำ → ไฟล์หลังสุดชนะ)
  const merged = new Map<string, RosterRow>();
  previews.forEach((p) => p.rows.forEach((r) => merged.set(r.studentId, r)));
  const changeMap = new Map<number, RosterChange>();
  previews.forEach((p) => p.changes.forEach((c) => changeMap.set(c.userId, c)));
  const changes = [...changeMap.values()];

  async function save() {
    if (merged.size === 0) return;
    const ok = await confirm({
      title: `บันทึกรายชื่อ ${merged.size.toLocaleString()} คน?`,
      message:
        changes.length > 0
          ? `สถานะสมาชิก ${changes.length} คนจะถูกเปลี่ยนตามรายชื่อ (บันทึกในประวัติการดำเนินการ) · ผู้สมัครใหม่จะได้สถานะตามรายชื่ออัตโนมัติ`
          : 'ไม่มีสมาชิกที่สถานะต้องเปลี่ยน · ผู้สมัครใหม่จะได้สถานะตามรายชื่ออัตโนมัติ',
      confirmLabel: 'บันทึก',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const sources: Record<number, string | null> = {};
      previews.forEach((p) => {
        if (p.entryYearBE) sources[p.entryYearBE] = p.program;
      });
      const res = await fetch('/api/admin/roster', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: [...merged.values()], sources }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'บันทึกไม่สำเร็จ');
      notify(`บันทึกรายชื่อ ${data.saved.toLocaleString()} คน · อัปเดตสถานะสมาชิก ${data.membersUpdated} คน`, 'success');
      setPreviews([]);
      setSummaryKey((k) => k + 1);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* วิธีใช้ */}
      <section className={cx(cardClass, 'p-4 sm:p-5')}>
        <div className="flex items-start gap-2.5">
          <IconTile icon={Info} tone="cyan" size="sm" />
          <div className="min-w-0 space-y-2 pt-1 text-sm text-fg">
            <h3 className="text-base font-semibold text-fg">ไฟล์มาจากไหน</h3>
            <ol className="list-decimal space-y-1 pl-5 text-sm leading-relaxed">
              <li>
                เปิด{' '}
                <a href="https://edu.mju.ac.th/www/StudentList.aspx" target="_blank" rel="noopener noreferrer" className="font-medium text-link underline">
                  edu.mju.ac.th → รายชื่อนักศึกษา
                </a>{' '}
                เลือกคณะวิทยาศาสตร์ · สาขาวิทยาการคอมพิวเตอร์ 4 ปี · ปีที่เข้า แล้วกดแสดงรายชื่อ
              </li>
              <li>เปิดไฟล์รายชื่อที่ได้ → กดพิมพ์ → เลือก &quot;บันทึกเป็น PDF&quot; (ปีละไฟล์)</li>
              <li>ลากไฟล์มาวางด้านล่าง (หลายไฟล์พร้อมกันได้) ตรวจตัวอย่าง แล้วกดบันทึก</li>
            </ol>
            <p className="text-sm text-fg-muted">
              ไม่มีสถานะ หรือ &quot;11 : รักษาสภาพ&quot; = <b className="font-semibold text-fg">ศิษย์ปัจจุบัน</b> · สถานะอื่นทั้งหมด (สำเร็จการศึกษา ลาออก พ้นสภาพ หมดสภาพ ฯลฯ) ={' '}
              <b className="font-semibold text-fg">ศิษย์เก่า</b> · ระบบเก็บรหัส ชื่อ และสถานะ — ชื่อใช้เทียบกับผู้สมัครในหน้าอนุมัติเท่านั้น (รายชื่อที่นำเข้าก่อนหน้านี้ยังไม่มีชื่อ นำเข้าใหม่ได้)
            </p>
          </div>
        </div>
      </section>

      {/* อัปโหลด */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (!reading && e.dataTransfer.files.length) void readFiles(e.dataTransfer.files);
        }}
        className={`rounded-card border-2 border-dashed p-8 text-center transition-colors ${
          dragOver ? 'border-primary bg-primary-soft' : 'border-control bg-surface'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) void readFiles(e.target.files);
            e.target.value = '';
          }}
        />
        {reading ? (
          <p className="inline-flex items-center gap-2 text-sm font-medium text-fg">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> กำลังอ่าน {reading}…
          </p>
        ) : (
          <>
            <IconTile icon={FileUp} tone="cyan" size="lg" />
            <p className="mt-3 text-sm font-medium text-fg">ลากไฟล์ PDF รายชื่อมาวางที่นี่</p>
            <p className="text-sm text-fg-muted">หรือ</p>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className={buttonClass('primary', 'md', 'mt-2 cursor-pointer')}
            >
              <Upload className="h-4 w-4" aria-hidden /> เลือกไฟล์
            </button>
          </>
        )}
      </section>

      {/* ตัวอย่างก่อนบันทึก */}
      {previews.length > 0 && (
        <section className={cx(cardClass, 'space-y-4 p-4 sm:p-5')}>
          <SectionHeader title="ตรวจก่อนบันทึก" icon={FileText} tone="blue" />
          <div className="divide-y divide-line">
            {previews.map((p) => (
              <div key={p.key} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex min-w-0 items-start gap-1.5 text-sm font-medium text-fg">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" aria-hidden /> <span className="min-w-0 break-words">{p.fileName}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-fg-muted">
                      ปีที่เข้า {p.entryYearBE ?? '—'} · {p.program ?? 'ไม่พบชื่อสาขา'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviews((prev) => prev.filter((x) => x.key !== p.key))}
                    aria-label={`เอาไฟล์ ${p.fileName} ออก`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-danger-soft hover:text-danger-fg cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge className="tabular-nums">ทั้งหมด {p.total}</Badge>
                  <Badge className="tabular-nums">ศิษย์ปัจจุบัน {p.studying}</Badge>
                  <Badge className="tabular-nums">ศิษย์เก่า {p.alumni}</Badge>
                  <Badge tone="primary" className="tabular-nums">เป็นสมาชิกแล้ว {p.matched}</Badge>
                </div>
                {p.warnings.map((w) => (
                  <p key={w} className="mt-2 flex items-start gap-1.5 text-sm text-warning-fg">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {w}
                  </p>
                ))}
                {p.notes.length > 0 && (
                  <p className="mt-2 text-sm text-fg-muted">
                    หมายเหตุ: {p.notes.length} คน {p.notes[0].note} — นับเป็นศิษย์เก่าตามกติกา ({p.notes.map((n) => n.studentId).join(', ')})
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="border-t border-line pt-4">
            <p className="mb-2 text-sm font-semibold text-fg">สมาชิกที่สถานะจะเปลี่ยน ({changes.length} คน)</p>
            {changes.length === 0 ? (
              <p className="text-sm text-fg-muted">สถานะสมาชิกทุกคนตรงกับรายชื่ออยู่แล้ว</p>
            ) : (
              <div className="max-h-72 overflow-y-auto border-y border-line">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-surface-2 text-xs text-fg-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">สมาชิก</th>
                      <th className="px-3 py-2 font-medium">รหัส</th>
                      <th className="px-3 py-2 font-medium">เปลี่ยนเป็น</th>
                      <th className="hidden px-3 py-2 font-medium sm:table-cell">สถานะในเอกสาร</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {changes.map((c) => (
                      <tr key={c.userId} className="transition-colors hover:bg-surface-2">
                        <td className="px-3 py-2 font-medium text-fg">{c.name}</td>
                        <td className="px-3 py-2 tabular-nums text-fg-muted">{c.studentId}</td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1 text-fg-muted">
                            {c.from ? STATUS_LABEL[c.from] : '—'}
                            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
                            <b className="font-semibold text-fg">{STATUS_LABEL[c.to]}</b>
                          </span>
                        </td>
                        <td className="hidden px-3 py-2 text-fg-muted sm:table-cell">{c.statusText ?? 'ไม่มีสถานะ (กำลังเรียน)'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPreviews([])}
              disabled={saving}
              className={buttonClass('secondary', 'md', 'cursor-pointer')}
            >
              ล้างทั้งหมด
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || merged.size === 0}
              className={buttonClass('primary', 'md', 'cursor-pointer')}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle2 className="h-4 w-4" aria-hidden />}
              บันทึกรายชื่อ {merged.size.toLocaleString()} คน
              {changes.length > 0 ? ` · เปลี่ยนสถานะ ${changes.length} คน` : ''}
            </button>
          </div>
        </section>
      )}

      {/* รายชื่อที่นำเข้าแล้ว */}
      <section className={cx(cardClass, 'p-4 sm:p-5')}>
        <SectionHeader title="รายชื่อที่นำเข้าแล้ว" icon={CheckCircle2} tone="emerald" />
        <p className="mb-3 mt-2 text-sm text-fg-muted">
          ผู้สมัครที่รหัสอยู่ในรายชื่อจะได้สถานะตามรายชื่ออัตโนมัติ · ปีที่นำเข้าแล้วแต่ไม่พบรหัส จะขึ้นป้าย &quot;ไม่พบในรายชื่อทางการ&quot; ในหน้าอนุมัติสมาชิก
        </p>
        {years === null ? (
          <p className="text-sm text-fg-muted">กำลังโหลด…</p>
        ) : years.length === 0 ? (
          <p className="text-sm text-fg-muted">ยังไม่ได้นำเข้ารายชื่อ</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead className="bg-surface-2 text-xs text-fg-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">ปีที่เข้า</th>
                  <th className="px-3 py-2 font-medium">ทั้งหมด</th>
                  <th className="px-3 py-2 font-medium">ศิษย์ปัจจุบัน</th>
                  <th className="px-3 py-2 font-medium">ศิษย์เก่า</th>
                  <th className="px-3 py-2 font-medium">นำเข้าล่าสุด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {years.map((y) => (
                  <tr key={String(y.entryYearBE)} className="transition-colors hover:bg-surface-2">
                    <td className="px-3 py-2 font-medium tabular-nums text-fg">{y.entryYearBE ?? 'ไม่ระบุ'}</td>
                    <td className="px-3 py-2 tabular-nums text-fg">{y.total}</td>
                    <td className="px-3 py-2 tabular-nums text-fg">{y.studying}</td>
                    <td className="px-3 py-2 tabular-nums text-fg">{y.alumni}</td>
                    <td className="px-3 py-2 text-fg-muted">
                      {new Date(y.importedAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
