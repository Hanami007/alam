'use client';

import { AlertTriangle, BadgeCheck, Building2, CalendarDays, CheckCircle2, GraduationCap, RefreshCw, XCircle } from 'lucide-react';
import { sizedSrc } from '@/lib/image-src';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { STAFF_POSITION_LABEL } from '@/lib/member-roles';
import { Badge, Card, SectionHeader, buttonClass, type BadgeTone } from '@/components/ui/primitives';
import type { PendingDualRole } from '@/modules/admin/services/admin.service';

/**
 * คิวคำขอบทบาทที่สอง (เมนูอนุมัติสมาชิก ใต้คิวผู้สมัคร) — สมาชิกยื่นเองที่หน้าโปรไฟล์
 * - ศิษย์เก่าขอเป็นอาจารย์/บุคลากร: ยืนยัน = ป้ายขึ้นในโปรไฟล์
 * - อาจารย์ขอผูกรหัสนักศึกษา: ยืนยัน = ได้รหัส + รุ่นจากรหัส แสดงเป็นศิษย์เก่าด้วย (เทียบรายชื่อทางการให้ดูประกอบ)
 * ปฏิเสธไม่ลบบัญชี — สมาชิกแก้แล้วส่งใหม่ได้
 * หน้าตาเดียวกับคิวผู้สมัคร (VerificationQueue ใน admin-dashboard.tsx) ที่อยู่ด้านบน
 */

function formatDate(value?: string | null) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
}

// ผลเทียบชื่อกับรายชื่อทางการ: สี + ไอคอน + คำ (เดิมพิมพ์สัญลักษณ์ติ๊ก/เตือนไว้ในข้อความ) — โทนเดียวกับคิวผู้สมัคร
const ROSTER_BADGE: Record<string, { text: string; tone: BadgeTone }> = {
  match: { text: 'ชื่อตรงรายชื่อทางการ', tone: 'success' },
  surname_diff: { text: 'นามสกุลต่างจากรายชื่อ', tone: 'warning' },
  first_diff: { text: 'ชื่อต่างจากรายชื่อ', tone: 'warning' },
  mismatch: { text: 'ชื่อไม่ตรงรายชื่อ', tone: 'danger' },
};

function rosterBadge(r: PendingDualRole): { text: string; tone: BadgeTone } | null {
  if (r.role !== 'teacher') return null;
  if (r.inRoster && r.rosterNameMatch) return ROSTER_BADGE[r.rosterNameMatch];
  if (r.inRoster) return { text: 'อยู่ในรายชื่อทางการ', tone: 'success' };
  return { text: 'ไม่พบในรายชื่อที่นำเข้า', tone: 'neutral' };
}

/** คอลัมน์ตอนการ์ดกว้าง (container query) — การ์ดแคบแต่ละแถวเรียงลงเป็นการ์ดแทน */
const DUAL_COLS = '@4xl:grid-cols-[minmax(11rem,1.2fr)_minmax(12rem,1.6fr)_minmax(5.5rem,0.6fr)_11rem]';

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
    <Card className="@container overflow-hidden">
      <div className="space-y-1 p-4 sm:p-5">
        <SectionHeader
          as="h2"
          title="คำขอยืนยันตำแหน่ง/บทบาทที่สอง"
          icon={BadgeCheck}
          action={
            loaded && (
              <Badge tone="primary" className="shrink-0 tabular-nums">
                {requests.length} คำขอ
              </Badge>
            )
          }
        />
        <p className="pl-7 text-sm text-fg-muted">
          ศิษย์เก่าที่เป็นอาจารย์/บุคลากรในสาขาด้วย และอาจารย์ที่ขอผูกรหัสนักศึกษาเพื่อแสดงเป็นศิษย์เก่า
        </p>
      </div>

      {!loaded ? (
        <div className="px-4 pb-4 sm:px-5 sm:pb-5">
          <div className="h-16 animate-pulse rounded-control bg-line" />
        </div>
      ) : requests.length === 0 ? (
        <p className="border-t border-line px-4 py-6 text-center text-sm text-fg-muted sm:px-5">
          ไม่มีคำขอค้าง — สมาชิกขอได้จากหน้าโปรไฟล์ของตัวเอง
        </p>
      ) : (
        <div className="border-t border-line">
          <div className={`hidden ${DUAL_COLS} gap-x-4 border-b border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg-muted sm:px-5 @4xl:grid`}>
            <span>ผู้ขอ</span>
            <span>คำขอ</span>
            <span>ขอเมื่อ</span>
            <span className="text-right">ตัดสินใจ</span>
          </div>
          <ul className="divide-y divide-line">
            {requests.map((r) => {
              const busy = actionLoadingId === r.id;
              const roster = rosterBadge(r);
              const position = r.staffPosition ? STAFF_POSITION_LABEL[r.staffPosition] : 'อาจารย์/บุคลากร';
              return (
                <li
                  key={r.id}
                  className={`grid grid-cols-1 gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-surface-2 sm:px-5 @4xl:items-center ${DUAL_COLS}`}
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
                      className="h-10 w-10 shrink-0 rounded-full bg-surface-2 object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-fg">{r.name}</p>
                      <p className="truncate text-xs text-fg-muted" title={r.email ?? ''}>
                        {r.email || (r.role === 'teacher' ? 'อาจารย์ (MJU SSO)' : '-')}
                      </p>
                    </div>
                  </div>

                  {/* สิ่งที่ขอ */}
                  <div className="min-w-0 space-y-1 pl-13 @4xl:pl-0">
                    {r.role === 'alumni' ? (
                      <>
                        <p className="flex items-center gap-1.5 text-sm font-medium text-fg">
                          <Building2 className="h-4 w-4 shrink-0 text-link" aria-hidden />
                          ศิษย์เก่าขอเป็น{position}ในสาขา
                        </p>
                        <p className="truncate text-xs text-fg-muted">
                          {[r.generation, r.studentId && `รหัส ${r.studentId}`].filter(Boolean).join(' · ') || 'ไม่ระบุรุ่น'}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="flex flex-wrap items-center gap-x-1.5 text-sm font-medium text-fg">
                          <GraduationCap className="h-4 w-4 shrink-0 text-link" aria-hidden />
                          {position}ขอผูกรหัส <span className="tabular-nums">{r.pendingStudentId}</span>
                        </p>
                        <p className="text-xs text-fg-muted">ยืนยันแล้วจะแสดงเป็นศิษย์เก่า{r.generation ?? ''}</p>
                        {roster && (
                          <Badge
                            tone={roster.tone}
                            title={r.rosterName ? `ชื่อในรายชื่อทางการ: ${r.rosterName}` : undefined}
                            className="whitespace-nowrap"
                          >
                            {/* ไอคอนคู่สี (ไม่สื่อด้วยสีอย่างเดียว) */}
                            {roster.tone === 'success' ? (
                              <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden />
                            ) : roster.tone !== 'neutral' ? (
                              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
                            ) : null}
                            {roster.text}
                          </Badge>
                        )}
                        {/* ชื่อไม่ตรงรายชื่อ → โชว์ชื่อทางการให้เห็นเลยโดยไม่ต้องชี้ (จอมือถือไม่มี tooltip) */}
                        {r.rosterName && r.rosterNameMatch && r.rosterNameMatch !== 'match' && (
                          <p className="truncate text-xs font-medium text-warning-fg" title={r.rosterName}>
                            ทางการ: {r.rosterName}
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 whitespace-nowrap pl-13 text-sm text-fg-muted @4xl:pl-0">
                    <CalendarDays className="h-3.5 w-3.5 shrink-0 @4xl:hidden" aria-hidden />
                    <span className="@4xl:hidden">ขอเมื่อ</span> {formatDate(r.requestedAt)}
                  </div>

                  <div className="flex gap-1.5 pl-13 @4xl:justify-end @4xl:pl-0">
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => onDecide(r, 'approved')}
                      className={buttonClass('primary', 'sm', 'min-h-9! whitespace-nowrap cursor-pointer')}
                    >
                      {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />} ยืนยัน
                    </button>
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => onDecide(r, 'rejected')}
                      className={buttonClass('danger', 'sm', 'min-h-9! whitespace-nowrap cursor-pointer')}
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden /> ปฏิเสธ
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}
