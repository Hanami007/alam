'use client';

import { useState } from 'react';
import { Building2, CheckCircle2, Clock, GraduationCap, Loader2, XCircle } from 'lucide-react';
import { api } from '@/lib/api-client';
import {
  DUAL_ROLE_STATUS_LABEL,
  STAFF_POSITION_LABEL,
  STAFF_POSITIONS,
  isStaffPosition,
  type DualRoleStatus,
  type StaffPosition,
} from '@/lib/member-roles';
import { checkStudentId } from '@/lib/student-id';
import { Badge, IconTile, buttonClass, cardClass, cx, inputClass, type BadgeTone } from '@/components/ui/primitives';

/**
 * บทบาทที่สองในโปรไฟล์ของตัวเอง (ผู้ใช้เลือก 28 ธ.ค. 2569: "เลือกเองในโปรไฟล์ แอดมินยืนยัน")
 * - ศิษย์เก่า: เปิดสวิตช์ "เป็นอาจารย์/บุคลากรในสาขาด้วย" + เลือกตำแหน่ง → รอแอดมินยืนยัน ป้ายจึงขึ้นในโปรไฟล์
 * - อาจารย์ (MJU SSO): เลือกอาจารย์/บุคลากรได้ทันที + กรอกรหัสนักศึกษาเพื่อเป็นศิษย์เก่าด้วย → รอแอดมินยืนยัน
 * API: /api/user/dual-role (ใช้บัญชีที่ล็อกอินเสมอ) · กติกาป้าย: src/lib/member-roles.ts
 * หน้าโปรไฟล์โหลดข้อมูลใหม่หลังบันทึก (onChanged) — parent ควรใส่ key ให้การ์ดนี้เริ่มใหม่ตามข้อมูลล่าสุด
 */

export interface DualRoleCardProps {
  role: string;
  studentStatus: string | null;
  staffPosition: string | null;
  dualRoleStatus: string | null;
  pendingStudentId: string | null;
  hasStudentId: boolean;
  /** รุ่นปัจจุบัน เช่น "รุ่น 28" (อาจารย์ที่ผูกรหัสแล้ว) */
  generation?: string | null;
  onChanged?: () => void | Promise<void>;
  onNotify?: (message: string, type: 'success' | 'error') => void;
}

interface State {
  staffPosition: StaffPosition | null;
  dualRoleStatus: DualRoleStatus | null;
  pendingStudentId: string | null;
  hasStudentId: boolean;
}

// สถานะคำขอ: สี + ไอคอน + คำ (ไม่สื่อด้วยสีอย่างเดียว) — โทนเดียวกับป้ายสถานะในหน้าแอดมิน
const STATUS_CHIP: Record<DualRoleStatus, { tone: BadgeTone; icon: typeof Clock }> = {
  pending: { tone: 'warning', icon: Clock },
  approved: { tone: 'success', icon: CheckCircle2 },
  rejected: { tone: 'danger', icon: XCircle },
};

function StatusChip({ status }: { status: DualRoleStatus }) {
  const { tone, icon: Icon } = STATUS_CHIP[status];
  return (
    <Badge tone={tone} className="shrink-0 whitespace-nowrap">
      <Icon className="h-3 w-3" aria-hidden />
      {DUAL_ROLE_STATUS_LABEL[status]}
    </Badge>
  );
}

/** ปุ่มเลือก อาจารย์ | บุคลากร (radio group) — แคปซูลสองช่อง ตัวที่เลือก = ไล่สีแบรนด์ (แบบตัวเลือกสถานะการศึกษาในหน้าแอดมิน) */
function PositionPicker({
  value,
  disabled,
  onChange,
  label,
}: {
  value: StaffPosition | null;
  disabled?: boolean;
  onChange: (next: StaffPosition) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-grid grid-cols-2 gap-1 rounded-full border border-line bg-surface p-1">
      {STAFF_POSITIONS.map((p) => {
        const active = value === p;
        return (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(p)}
            className={cx(
              'min-h-9 min-w-24 cursor-pointer rounded-full px-4 text-sm font-medium transition-[background-color,color,box-shadow] disabled:cursor-not-allowed disabled:opacity-60',
              active ? 'bg-brand text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
            )}
          >
            {STAFF_POSITION_LABEL[p]}
          </button>
        );
      })}
    </div>
  );
}

export function DualRoleCard(props: DualRoleCardProps) {
  const { role, studentStatus, generation, onChanged, onNotify } = props;
  const [state, setState] = useState<State>({
    staffPosition: isStaffPosition(props.staffPosition) ? props.staffPosition : null,
    dualRoleStatus: (props.dualRoleStatus as DualRoleStatus | null) ?? null,
    pendingStudentId: props.pendingStudentId,
    hasStudentId: props.hasStudentId,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<{ state: State }>, successMessage: string) {
    setBusy(true);
    setError('');
    try {
      const res = await action();
      setState({
        staffPosition: res.state.staffPosition,
        dualRoleStatus: res.state.dualRoleStatus,
        pendingStudentId: res.state.pendingStudentId,
        hasStudentId: res.state.hasStudentId,
      });
      onNotify?.(successMessage, 'success');
      await onChanged?.();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (role === 'teacher') return <TeacherSection state={state} busy={busy} error={error} generation={generation} run={run} />;
  if (role !== 'alumni') return null;
  // ศิษย์ปัจจุบันยังขอไม่ได้ (server ตรวจซ้ำ) — ซ่อนการ์ด เว้นแต่มีคำขอค้างจากตอนเป็นศิษย์เก่า
  if (studentStatus !== 'alumni' && !state.dualRoleStatus) return null;
  return <AlumniSection state={state} busy={busy} error={error} run={run} />;
}

type Run = (action: () => Promise<{ state: State }>, successMessage: string) => Promise<boolean>;

function CardShell({ title, subtitle, aside, children }: { title: string; subtitle: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={cx(cardClass, 'space-y-4 p-4 sm:p-5')}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <IconTile icon={Building2} />
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-fg">{title}</h3>
            <p className="mt-0.5 text-sm leading-relaxed text-fg-muted">{subtitle}</p>
          </div>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function ErrorLine({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm font-medium text-danger-fg">
      {message}
    </p>
  );
}

/* ───────── ศิษย์เก่า: ขอเป็นอาจารย์/บุคลากรด้วย ───────── */

function AlumniSection({ state, busy, error, run }: { state: State; busy: boolean; error: string; run: Run }) {
  const status = state.dualRoleStatus;
  const [open, setOpen] = useState(Boolean(status));
  const [choice, setChoice] = useState<StaffPosition | null>(state.staffPosition);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const current = state.staffPosition ? STAFF_POSITION_LABEL[state.staffPosition] : null;
  const chosen = choice ? STAFF_POSITION_LABEL[choice] : null;

  function submit() {
    if (!choice) return;
    run(
      () => api.user.requestDualRole({ staffPosition: choice }),
      `ส่งคำขอเป็น${STAFF_POSITION_LABEL[choice]}แล้ว รอแอดมินยืนยัน`
    );
  }

  async function remove() {
    const done = await run(
      () => api.user.cancelDualRole(),
      status === 'approved' ? 'เอาป้ายออกจากโปรไฟล์แล้ว' : 'ยกเลิกคำขอแล้ว'
    );
    if (done) {
      setOpen(false);
      setChoice(null);
      setConfirmingRemove(false);
    }
  }

  function toggle() {
    if (!open) {
      setOpen(true);
      return;
    }
    if (!status) {
      setOpen(false);
      return;
    }
    // ยืนยันแล้ว: ถามก่อน เพราะขอกลับต้องรอแอดมินยืนยันใหม่ · รอ/ไม่ผ่าน: ยกเลิกได้เลย
    if (status === 'approved') setConfirmingRemove(true);
    else remove();
  }

  const subtitle =
    status === 'approved'
      ? `ป้าย "${current}" แสดงในโปรไฟล์ของคุณแล้ว`
      : status === 'pending'
        ? `ขอเป็น${current}ในสาขา — ป้ายจะแสดงเมื่อแอดมินยืนยัน`
        : status === 'rejected'
          ? `แอดมินยังยืนยันไม่ได้ว่าคุณเป็น${current}ในสาขา แก้แล้วส่งใหม่ได้`
          : 'ถ้าคุณทำงานเป็นอาจารย์หรือบุคลากรของสาขาด้วย เลือกตำแหน่งแล้วให้แอดมินยืนยัน';

  return (
    <CardShell
      title="เป็นอาจารย์/บุคลากรในสาขาด้วย"
      subtitle={subtitle}
      aside={
        <button
          type="button"
          role="switch"
          aria-checked={open}
          aria-label="เป็นอาจารย์/บุคลากรในสาขาด้วย"
          disabled={busy}
          onClick={toggle}
          // สวิตช์แบบเดียวกับการตั้งค่าความเป็นส่วนตัวในโปรไฟล์ · before: ขยายพื้นที่กดเป็น ~44px โดยไม่ขยับเลย์เอาต์
          className={cx(
            "relative mt-2 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-colors before:absolute before:-inset-2.5 before:content-[''] disabled:cursor-not-allowed disabled:opacity-50",
            open ? 'border-primary bg-primary' : 'border-control bg-surface-2',
          )}
        >
          <span
            className={cx(
              'pointer-events-none inline-block h-4.5 w-4.5 rounded-full transition-transform',
              open ? 'translate-x-5 bg-on-primary' : 'translate-x-0 bg-fg-muted',
            )}
          />
        </button>
      }
    >
      {confirmingRemove && (
        <div className="space-y-3 rounded-control bg-danger-soft p-3.5">
          <p className="text-sm font-medium text-danger-fg">
            เอาป้าย &ldquo;{current}&rdquo; ออกจากโปรไฟล์? ถ้าจะขอกลับต้องรอแอดมินยืนยันใหม่
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={remove} className={buttonClass('danger', 'sm', 'min-h-9! cursor-pointer')}>
              {busy ? 'กำลังบันทึก...' : 'เอาป้ายออก'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmingRemove(false)}
              className={buttonClass('secondary', 'sm', 'min-h-9! cursor-pointer')}
            >
              ไม่เอาออก
            </button>
          </div>
        </div>
      )}

      {open && !confirmingRemove && (
        // เส้นคั่นแทนกล่องซ้อนในการ์ด
        <div className="space-y-3 border-t border-line pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <PositionPicker value={choice} disabled={busy} onChange={setChoice} label="ตำแหน่งในสาขา" />
            {status && <StatusChip status={status} />}
          </div>

          {status === 'approved' && choice && choice !== state.staffPosition && (
            <p className="text-xs font-medium text-warning-fg">เปลี่ยนเป็น{chosen}แล้วป้ายจะซ่อนไว้จนกว่าแอดมินยืนยันใหม่</p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {(!status || status === 'rejected' || choice !== state.staffPosition) && (
              <button
                type="button"
                disabled={busy || !choice || (status === 'pending' && choice === state.staffPosition)}
                onClick={submit}
                className={buttonClass('primary', 'sm', 'min-h-9! cursor-pointer')}
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                {!status
                  ? 'ส่งให้แอดมินยืนยัน'
                  : status === 'rejected'
                    ? choice === state.staffPosition
                      ? 'ส่งคำขออีกครั้ง'
                      : `ส่งคำขอเป็น${chosen ?? ''}`
                    : `เปลี่ยนเป็น${chosen ?? ''}`}
              </button>
            )}
            {status === 'pending' && (
              <button type="button" disabled={busy} onClick={remove} className={buttonClass('ghost', 'sm', 'min-h-9! cursor-pointer')}>
                ยกเลิกคำขอ
              </button>
            )}
          </div>
          {!status && (
            <p className="text-xs leading-relaxed text-fg-muted">
              แอดมินจะได้รับแจ้งและตรวจสอบก่อน ระหว่างนี้ยังไม่มีป้ายในโปรไฟล์ และคุณยังเป็นศิษย์เก่าตามเดิม
            </p>
          )}
        </div>
      )}
      <ErrorLine message={error} />
    </CardShell>
  );
}

/* ───────── อาจารย์: เลือกตำแหน่ง + เป็นศิษย์เก่าด้วย ───────── */

function TeacherSection({
  state,
  busy,
  error,
  generation,
  run,
}: {
  state: State;
  busy: boolean;
  error: string;
  generation?: string | null;
  run: Run;
}) {
  const [studentId, setStudentId] = useState('');
  const status = state.dualRoleStatus;
  const cleaned = studentId.replace(/[\s-]/g, '');
  const check = cleaned ? checkStudentId(cleaned) : null;

  function choosePosition(next: StaffPosition) {
    if (next === state.staffPosition) return;
    run(() => api.user.requestDualRole({ staffPosition: next }), `บันทึกตำแหน่ง${STAFF_POSITION_LABEL[next]}แล้ว`);
  }

  async function submitStudentId(e: React.FormEvent) {
    e.preventDefault();
    if (!check?.ok) return;
    const done = await run(
      () => api.user.requestDualRole({ studentId: cleaned }),
      'ส่งรหัสนักศึกษาให้แอดมินยืนยันแล้ว'
    );
    if (done) setStudentId('');
  }

  return (
    <CardShell
      title="บทบาทของคุณในสาขา"
      subtitle="ตำแหน่งแสดงในโปรไฟล์ทันที · ถ้าเคยเรียนที่สาขานี้ ผูกรหัสนักศึกษาเพื่อแสดงเป็นศิษย์เก่าด้วย"
    >
      <div className="space-y-2">
        <p className="text-sm font-medium text-fg">ตำแหน่ง</p>
        <PositionPicker value={state.staffPosition} disabled={busy} onChange={choosePosition} label="ตำแหน่ง" />
      </div>

      {/* เส้นคั่นแทนกล่องซ้อนในการ์ด */}
      <div className="space-y-3 border-t border-line pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-medium text-fg">
            <GraduationCap className="h-4 w-4 shrink-0 text-link" aria-hidden /> เป็นศิษย์เก่าสาขานี้ด้วย
          </p>
          {status && <StatusChip status={status} />}
        </div>

        {state.hasStudentId ? (
          <p className="text-sm text-fg-muted">
            ผูกรหัสนักศึกษาแล้ว{generation ? ` — แสดงเป็นศิษย์เก่า${generation}` : ''} · ต้องการแก้ไขติดต่อผู้ดูแลระบบ
          </p>
        ) : status === 'pending' ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-fg-muted">
              รหัส <span className="font-semibold tabular-nums text-fg">{state.pendingStudentId}</span> รอแอดมินยืนยัน
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => api.user.cancelDualRole(), 'ยกเลิกคำขอผูกรหัสแล้ว')}
              className={buttonClass('ghost', 'sm', 'min-h-9! cursor-pointer')}
            >
              ยกเลิกคำขอ
            </button>
          </div>
        ) : (
          <form onSubmit={submitStudentId} className="space-y-2">
            {status === 'rejected' && (
              <p className="text-sm font-medium text-danger-fg">แอดมินยังยืนยันรหัสที่ส่งไปไม่ได้ ตรวจรหัสแล้วส่งใหม่ได้</p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
              <label className="sr-only" htmlFor="dual-role-student-id">
                รหัสนักศึกษา
              </label>
              <input
                id="dual-role-student-id"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={14}
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="รหัสนักศึกษา 8 หรือ 10 หลัก"
                aria-describedby="dual-role-student-id-hint"
                aria-invalid={check && !check.ok && !check.typing ? true : undefined}
                className={cx(inputClass, 'tabular-nums sm:max-w-[16rem]')}
              />
              <button
                type="submit"
                disabled={busy || !check?.ok}
                className={buttonClass('primary', 'md', 'shrink-0 cursor-pointer')}
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                ส่งให้แอดมินยืนยัน
              </button>
            </div>
            <p
              id="dual-role-student-id-hint"
              className={cx('text-xs leading-relaxed', check && !check.ok && !check.typing ? 'font-medium text-danger-fg' : 'text-fg-muted')}
            >
              {check?.ok
                ? `รุ่น ${check.parsed.generationNumber} (เข้าศึกษาปี ${check.parsed.entryYearBE}) — ระบบตั้งรุ่นให้เมื่อแอดมินยืนยัน`
                : check
                  ? check.reason
                  : 'ระบบคำนวณรุ่นจากรหัสให้ แอดมินตรวจกับรายชื่อนักศึกษาก่อนยืนยัน'}
            </p>
          </form>
        )}
      </div>
      <ErrorLine message={error} />
    </CardShell>
  );
}
