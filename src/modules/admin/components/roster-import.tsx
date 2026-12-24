'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, FileText, FileUp, Info, Loader2, Trash2, Upload } from 'lucide-react';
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
      <section className="rounded-3xl border border-indigo-100 bg-indigo-50/60 p-5">
        <div className="flex items-start gap-3">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-indigo-500" />
          <div className="space-y-2 text-sm text-slate-700">
            <p className="font-bold text-slate-900">ไฟล์มาจากไหน</p>
            <ol className="list-decimal space-y-1 pl-5 text-xs leading-relaxed">
              <li>
                เปิด{' '}
                <a href="https://edu.mju.ac.th/www/StudentList.aspx" target="_blank" rel="noopener noreferrer" className="font-bold text-indigo-600 underline">
                  edu.mju.ac.th → รายชื่อนักศึกษา
                </a>{' '}
                เลือกคณะวิทยาศาสตร์ · สาขาวิทยาการคอมพิวเตอร์ 4 ปี · ปีที่เข้า แล้วกดแสดงรายชื่อ
              </li>
              <li>เปิดไฟล์รายชื่อที่ได้ → กดพิมพ์ → เลือก &quot;บันทึกเป็น PDF&quot; (ปีละไฟล์)</li>
              <li>ลากไฟล์มาวางด้านล่าง (หลายไฟล์พร้อมกันได้) ตรวจตัวอย่าง แล้วกดบันทึก</li>
            </ol>
            <p className="text-xs text-slate-500">
              ไม่มีสถานะ หรือ &quot;11 : รักษาสภาพ&quot; = <b>ศิษย์ปัจจุบัน</b> · สถานะอื่นทั้งหมด (สำเร็จการศึกษา ลาออก พ้นสภาพ หมดสภาพ ฯลฯ) ={' '}
              <b>ศิษย์เก่า</b> · ระบบเก็บรหัส ชื่อ และสถานะ — ชื่อใช้เทียบกับผู้สมัครในหน้าอนุมัติเท่านั้น (รายชื่อที่นำเข้าก่อนหน้านี้ยังไม่มีชื่อ นำเข้าใหม่ได้)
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
        className={`rounded-3xl border-2 border-dashed p-8 text-center transition-colors ${
          dragOver ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 bg-white'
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
          <p className="inline-flex items-center gap-2 text-sm font-bold text-indigo-600">
            <Loader2 className="h-4 w-4 animate-spin" /> กำลังอ่าน {reading}…
          </p>
        ) : (
          <>
            <FileUp className="mx-auto h-9 w-9 text-indigo-400" />
            <p className="mt-2 text-sm font-bold text-slate-800">ลากไฟล์ PDF รายชื่อมาวางที่นี่</p>
            <p className="text-xs text-slate-500">หรือ</p>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" /> เลือกไฟล์
            </button>
          </>
        )}
      </section>

      {/* ตัวอย่างก่อนบันทึก */}
      {previews.length > 0 && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5">
          <h3 className="text-base font-bold text-slate-900">ตรวจก่อนบันทึก</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {previews.map((p) => (
              <div key={p.key} className="rounded-2xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-sm font-bold text-slate-900">
                      <FileText className="h-4 w-4 shrink-0 text-slate-400" /> {p.fileName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      ปีที่เข้า {p.entryYearBE ?? '—'} · {p.program ?? 'ไม่พบชื่อสาขา'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviews((prev) => prev.filter((x) => x.key !== p.key))}
                    aria-label={`เอาไฟล์ ${p.fileName} ออก`}
                    className="rounded-full p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">ทั้งหมด {p.total}</span>
                  <span className="rounded-full bg-teal-50 px-2.5 py-1 text-teal-700">ศิษย์ปัจจุบัน {p.studying}</span>
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">ศิษย์เก่า {p.alumni}</span>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-indigo-700">เป็นสมาชิกแล้ว {p.matched}</span>
                </div>
                {p.warnings.map((w) => (
                  <p key={w} className="mt-2 flex items-start gap-1.5 text-xs font-bold text-amber-700">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}
                  </p>
                ))}
                {p.notes.length > 0 && (
                  <p className="mt-2 text-xs text-slate-500">
                    หมายเหตุ: {p.notes.length} คน {p.notes[0].note} — นับเป็นศิษย์เก่าตามกติกา ({p.notes.map((n) => n.studentId).join(', ')})
                  </p>
                )}
              </div>
            ))}
          </div>

          <div>
            <p className="mb-2 text-sm font-bold text-slate-900">สมาชิกที่สถานะจะเปลี่ยน ({changes.length} คน)</p>
            {changes.length === 0 ? (
              <p className="rounded-2xl bg-slate-50 p-3 text-xs text-slate-500">สถานะสมาชิกทุกคนตรงกับรายชื่ออยู่แล้ว</p>
            ) : (
              <div className="max-h-72 overflow-y-auto rounded-2xl border border-slate-100">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-bold">สมาชิก</th>
                      <th className="px-3 py-2 font-bold">รหัส</th>
                      <th className="px-3 py-2 font-bold">เปลี่ยนเป็น</th>
                      <th className="hidden px-3 py-2 font-bold sm:table-cell">สถานะในเอกสาร</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {changes.map((c) => (
                      <tr key={c.userId}>
                        <td className="px-3 py-2 font-bold text-slate-800">{c.name}</td>
                        <td className="px-3 py-2 text-slate-600">{c.studentId}</td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            {c.from ? STATUS_LABEL[c.from] : '—'}
                            <ArrowRight className="h-3 w-3" />
                            <b className={c.to === 'alumni' ? 'text-amber-700' : 'text-teal-700'}>{STATUS_LABEL[c.to]}</b>
                          </span>
                        </td>
                        <td className="hidden px-3 py-2 text-slate-500 sm:table-cell">{c.statusText ?? 'ไม่มีสถานะ (กำลังเรียน)'}</td>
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
              className="rounded-full border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              ล้างทั้งหมด
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || merged.size === 0}
              className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-5 py-2 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              บันทึกรายชื่อ {merged.size.toLocaleString()} คน
              {changes.length > 0 ? ` · เปลี่ยนสถานะ ${changes.length} คน` : ''}
            </button>
          </div>
        </section>
      )}

      {/* รายชื่อที่นำเข้าแล้ว */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5">
        <h3 className="text-base font-bold text-slate-900">รายชื่อที่นำเข้าแล้ว</h3>
        <p className="mb-3 text-xs text-slate-500">
          ผู้สมัครที่รหัสอยู่ในรายชื่อจะได้สถานะตามรายชื่ออัตโนมัติ · ปีที่นำเข้าแล้วแต่ไม่พบรหัส จะขึ้นป้าย &quot;ไม่พบในรายชื่อทางการ&quot; ในหน้าอนุมัติสมาชิก
        </p>
        {years === null ? (
          <p className="text-xs text-slate-400">กำลังโหลด…</p>
        ) : years.length === 0 ? (
          <p className="rounded-2xl bg-slate-50 p-3 text-xs text-slate-500">ยังไม่ได้นำเข้ารายชื่อ</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-xs">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-bold">ปีที่เข้า</th>
                  <th className="py-2 pr-3 font-bold">ทั้งหมด</th>
                  <th className="py-2 pr-3 font-bold">ศิษย์ปัจจุบัน</th>
                  <th className="py-2 pr-3 font-bold">ศิษย์เก่า</th>
                  <th className="py-2 font-bold">นำเข้าล่าสุด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {years.map((y) => (
                  <tr key={String(y.entryYearBE)}>
                    <td className="py-2 pr-3 font-bold text-slate-800">{y.entryYearBE ?? 'ไม่ระบุ'}</td>
                    <td className="py-2 pr-3">{y.total}</td>
                    <td className="py-2 pr-3 text-teal-700">{y.studying}</td>
                    <td className="py-2 pr-3 text-amber-700">{y.alumni}</td>
                    <td className="py-2 text-slate-500">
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
