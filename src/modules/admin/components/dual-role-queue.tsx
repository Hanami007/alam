'use client';

import { Building2, CalendarDays, CheckCircle2, GraduationCap, RefreshCw, XCircle } from 'lucide-react';
import { sizedSrc } from '@/lib/image-src';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { STAFF_POSITION_LABEL } from '@/lib/member-roles';
import type { PendingDualRole } from '@/modules/admin/services/admin.service';

/**
 * คิวคำขอบทบาทที่สอง (เมนูอนุมัติสมาชิก ใต้คิวผู้สมัคร) — สมาชิกยื่นเองที่หน้าโปรไฟล์
 * - ศิษย์เก่าขอเป็นอาจารย์/บุคลากร: ยืนยัน = ป้ายขึ้นในโปรไฟล์
 * - อาจารย์ขอผูกรหัสนักศึกษา: ยืนยัน = ได้รหัส + รุ่นจากรหัส แสดงเป็นศิษย์เก่าด้วย (เทียบรายชื่อทางการให้ดูประกอบ)
 * ปฏิเสธไม่ลบบัญชี — สมาชิกแก้แล้วส่งใหม่ได้
 */

function formatDate(value?: string | null) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
}

const ROSTER_BADGE: Record<string, { text: string; cls: string }> = {
  match: { text: '✓ ชื่อตรงรายชื่อทางการ', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  surname_diff: { text: '⚠ นามสกุลต่างจากรายชื่อ', cls: 'border-amber-200 bg-amber-50 text-amber-800' },
  first_diff: { text: '⚠ ชื่อต่างจากรายชื่อ', cls: 'border-amber-200 bg-amber-50 text-amber-800' },
  mismatch: { text: '⚠ ชื่อไม่ตรงรายชื่อ', cls: 'border-orange-300 bg-orange-50 text-orange-700' },
};

function rosterBadge(r: PendingDualRole) {
  if (r.role !== 'teacher') return null;
  if (r.inRoster && r.rosterNameMatch) return ROSTER_BADGE[r.rosterNameMatch];
  if (r.inRoster) return { text: '✓ อยู่ในรายชื่อทางการ', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
  return { text: '– ไม่พบในรายชื่อที่นำเข้า', cls: 'border-slate-200 bg-white text-slate-500' };
}

export function DualRoleQueue({
  requests,
  loaded,
  actionLoadingId,
  onDecide,
}: {
  requests: PendingDualRole[];
  loaded: boolean;
  /** คำขอที่กำลังบันทึกผล — ระหว่างนั้นปิดปุ่มทุกแถว (ตัดสินทีละคำขอ) */
  actionLoadingId: number | null;
  onDecide: (request: PendingDualRole, decision: 'approved' | 'rejected') => void;
}) {
  const anyBusy = actionLoadingId !== null;
  return (
    <section className="space-y-4 rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">คำขอยืนยันตำแหน่ง/บทบาทที่สอง</h2>
          <p className="text-xs text-slate-500">
            ศิษย์เก่าที่เป็นอาจารย์/บุคลากรในสาขาด้วย และอาจารย์ที่ขอผูกรหัสนักศึกษาเพื่อแสดงเป็นศิษย์เก่า
          </p>
        </div>
        {loaded && (
          <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">
            {requests.length} คำขอ
          </span>
        )}
      </div>

      {!loaded ? (
        <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
      ) : requests.length === 0 ? (
        <p className="rounded-2xl bg-slate-50 px-4 py-4 text-center text-xs text-slate-500">
          ไม่มีคำขอค้าง — สมาชิกขอได้จากหน้าโปรไฟล์ของตัวเอง
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200">
          {requests.map((r) => {
            const busy = actionLoadingId === r.id;
            const roster = rosterBadge(r);
            const position = r.staffPosition ? STAFF_POSITION_LABEL[r.staffPosition] : 'อาจารย์/บุคลากร';
            return (
              <li
                key={r.id}
                className="grid grid-cols-1 gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-slate-50/80 lg:grid-cols-[minmax(11rem,1.2fr)_minmax(12rem,1.6fr)_6rem_9.25rem] lg:items-center"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={sizedSrc(r.avatarUrl, 40) || DEFAULT_AVATAR}
                    width={40}
                    height={40}
                    loading="lazy"
                    decoding="async"
                    alt=""
                    className="h-10 w-10 shrink-0 rounded-xl border border-white object-cover shadow-xs"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{r.name}</p>
                    <p className="truncate text-[11px] text-slate-400" title={r.email ?? ''}>
                      {r.email || (r.role === 'teacher' ? 'อาจารย์ (MJU SSO)' : '-')}
                    </p>
                  </div>
                </div>

                {/* สิ่งที่ขอ */}
                <div className="min-w-0 space-y-1 pl-13 lg:pl-0">
                  {r.role === 'alumni' ? (
                    <>
                      <p className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden />
                        ศิษย์เก่าขอเป็น{position}ในสาขา
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {[r.generation, r.studentId && `รหัส ${r.studentId}`].filter(Boolean).join(' · ') || 'ไม่ระบุรุ่น'}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                        <GraduationCap className="h-3.5 w-3.5 shrink-0 text-indigo-500" aria-hidden />
                        {position}ขอผูกรหัส <span className="font-mono tabular-nums">{r.pendingStudentId}</span>
                      </p>
                      <p className="text-[11px] text-slate-500">ยืนยันแล้วจะแสดงเป็นศิษย์เก่า{r.generation ?? ''}</p>
                      {roster && (
                        <span
                          title={r.rosterName ? `ชื่อในรายชื่อทางการ: ${r.rosterName}` : undefined}
                          className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold ${roster.cls}`}
                        >
                          {roster.text}
                        </span>
                      )}
                      {r.rosterName && r.rosterNameMatch && r.rosterNameMatch !== 'match' && (
                        <p className="truncate text-[11px] font-semibold text-amber-700" title={r.rosterName}>
                          ทางการ: {r.rosterName}
                        </p>
                      )}
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1.5 whitespace-nowrap pl-13 text-xs text-slate-500 lg:pl-0">
                  <CalendarDays className="h-3.5 w-3.5 shrink-0 text-slate-400 lg:hidden" aria-hidden />
                  <span className="lg:hidden">ขอเมื่อ</span> {formatDate(r.requestedAt)}
                </div>

                <div className="flex gap-1.5 pl-13 lg:justify-end lg:pl-0">
                  <button
                    type="button"
                    disabled={anyBusy}
                    onClick={() => onDecide(r, 'approved')}
                    className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-xs transition-all hover:bg-emerald-700 active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />} ยืนยัน
                  </button>
                  <button
                    type="button"
                    disabled={anyBusy}
                    onClick={() => onDecide(r, 'rejected')}
                    className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-bold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden /> ปฏิเสธ
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
