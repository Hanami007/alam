'use client';

import { useEffect, useState, useMemo } from 'react';
import { sizedSrc } from '@/lib/image-src';
import {
  Search,
  Users,
  X,
  Trash2,
  AlertTriangle,
  Crown,
  FileSpreadsheet,
  Loader2,
  SlidersHorizontal,
  CheckCircle2,
  Clock,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { SelectMenu } from '@/components/ui/select-menu';
import { Badge, IconTile, buttonClass, cardClass, cx, inputClass, type BadgeTone } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { isAlsoAlumni, staffBadge } from '@/lib/member-roles';
import { MemberDetailBody } from './member-detail-body';
import { useAdminFeedback } from './admin-feedback';

// ปุ่มชื่อสมาชิกในแถว — ขยายพื้นที่กดเต็มแถวด้วย ::after (แถวต้องเป็น relative) ปุ่มลบในแถวต้อง z-10 ให้อยู่เหนือ
// วงโฟกัสคีย์บอร์ดแสดงรอบทั้งแถว ไม่ใช่แค่ตัวชื่อ
const ROW_OPEN_BUTTON =
  "cursor-pointer text-left text-sm font-medium text-fg after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring";

export interface AdminMember {
  id: number;
  studentId: string | null;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  status: string;
  studentStatus: string | null;
  generation: string | null;
  province: string | null;
  careerType: string | null;
  company: string | null;
  position: string | null;
  avatarUrl: string | null;
  createdAt: string;
  isGenerationLeader?: boolean;
  /** บทบาทที่สอง (อาจารย์/บุคลากร · ศิษย์เก่า) — ป้ายรวมคำนวณด้วย src/lib/member-roles.ts */
  staffPosition?: string | null;
  dualRoleStatus?: string | null;
}

interface MemberListProps {
  members: AdminMember[];
  onDelete?: (userId: number) => Promise<void> | void;
  onChangeStudentStatus?: (userId: number, studentStatus: 'studying' | 'alumni') => Promise<void> | void;
  onToggleGenerationLeader?: (userId: number, makeLeader: boolean) => Promise<void> | void;
  /** ถอนบทบาทที่สองที่ยืนยันแล้ว (ถามยืนยันในนี้ก่อนเรียก) → ข้อมูลสมาชิกหลังถอน */
  onRevokeDualRole?: (member: AdminMember) => Promise<AdminMember>;
}

type StatusFilter = 'all' | 'approved' | 'pending' | 'rejected';
// role = 'alumni' แปลว่า "สมาชิกทั่วไป" (รวมศิษย์ปัจจุบัน) — แยกศิษย์เก่า/ปัจจุบันด้วย studentStatus แทน
type RoleFilter = 'all' | 'admin' | 'teacher' | 'alumni' | 'studying';
// ไม่มีเรียงตามแต้ม/แสดงแต้มในหน้านี้ — เจ้าของเว็บให้เอาออก กันการจัดอันดับ/ประเมินพฤติกรรมสมาชิก (28 ธ.ค. 2569)
type SortKey = 'newest' | 'oldest' | 'name' | 'studentId' | 'generation';

const SORT_LABEL: Record<SortKey, string> = {
  newest: 'สมัครล่าสุด',
  oldest: 'สมัครก่อนสุด',
  name: 'ชื่อ ก-ฮ',
  studentId: 'รหัสนักศึกษา',
  generation: 'รุ่น (น้อย→มาก)',
};

/** เลขรุ่นจาก label "รุ่น 28" → 28 (ไม่มี = ไว้ท้ายสุด) */
function generationNumber(label: string | null): number {
  const n = parseInt(String(label ?? '').replace(/\D/g, ''), 10);
  return Number.isNaN(n) ? Number.MAX_SAFE_INTEGER : n;
}

function uniqueSorted(values: (string | null)[], compare?: (a: string, b: string) => number): string[] {
  return [...new Set(values.filter((v): v is string => Boolean(v && v.trim())))].sort(compare ?? ((a, b) => a.localeCompare(b, 'th')));
}

/**
 * ดาวน์โหลดรายชื่อที่กรอง/เรียงอยู่เป็น Excel (.xlsx) — server สร้างไฟล์จาก ids ตามลำดับบนจอ (POST /api/admin/users/export)
 * แทน CSV เดิม (เจ้าของเว็บสั่ง 28 ธ.ค. 2569) · มีเบอร์โทร/อีเมล/วันเกิด ใช้ภายในแอดมินเท่านั้น
 */
async function downloadMembersExcel(list: AdminMember[]) {
  const blob = await api.admin.exportMembersXlsx(list.map((m) => m.id));
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `members-${day}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function roleInput(m: AdminMember) {
  return { role: m.role, staffPosition: m.staffPosition, dualRoleStatus: m.dualRoleStatus, hasStudentId: Boolean(m.studentId) };
}

/** ป้ายประเภทรวม เช่น "อาจารย์ · ศิษย์เก่า" (1 คนมีได้ 2 บทบาท — บทบาทที่สองนับเฉพาะที่แอดมินยืนยันแล้ว) */
function memberTypeLabel(m: AdminMember): string {
  if (m.role === 'admin') return 'แอดมิน';
  const roles = roleInput(m);
  const student = isAlsoAlumni(roles) ? (m.studentStatus === 'studying' ? 'ศิษย์ปัจจุบัน' : 'ศิษย์เก่า') : null;
  return [staffBadge(roles), student].filter(Boolean).join(' · ') || 'สมาชิก';
}

/** ตัวกรอง "อาจารย์": อาจารย์ (SSO) + ศิษย์เก่าที่แอดมินยืนยันว่าเป็นอาจารย์/บุคลากรแล้ว */
function isStaffMember(m: AdminMember): boolean {
  return m.role !== 'admin' && staffBadge(roleInput(m)) !== null;
}

// ประเภทสมาชิกเป็นหมวดหมู่ ไม่ใช่สถานะ — ใช้ป้ายกลางทั้งหมด (ข้อความบอกความหมาย) ยกเว้นแอดมินที่เน้นด้วยสีหลัก
function memberTypeTone(m: AdminMember): BadgeTone {
  return m.role === 'admin' ? 'primary' : 'neutral';
}

// สถานะบัญชี: สี + ไอคอน + คำ (ไม่สื่อด้วยสีอย่างเดียว)
const STATUS_TONE: Record<string, BadgeTone> = {
  approved: 'success',
  pending: 'warning',
  rejected: 'danger',
};

const STATUS_ICON: Record<string, LucideIcon> = {
  approved: CheckCircle2,
  pending: Clock,
  rejected: XCircle,
};

const STATUS_LABEL: Record<string, string> = {
  approved: 'อนุมัติแล้ว',
  pending: 'รออนุมัติ',
  rejected: 'ปฏิเสธแล้ว',
};

function StatusBadge({ status }: { status: string }) {
  const Icon = STATUS_ICON[status];
  return (
    <Badge tone={STATUS_TONE[status] ?? 'neutral'} className="whitespace-nowrap">
      {Icon && <Icon className="h-3 w-3" aria-hidden />}
      {STATUS_LABEL[status] || status}
    </Badge>
  );
}

/** บทบาทที่สองที่แอดมินยืนยันแล้ว (ถอนได้): ศิษย์เก่าที่เป็นอาจารย์/บุคลากร · อาจารย์ที่ผูกรหัสนักศึกษาแล้ว */
function approvedSecondRole(m: AdminMember): 'staff' | 'alumni_link' | null {
  if (m.role === 'alumni' && m.dualRoleStatus === 'approved') return 'staff';
  if (m.role === 'teacher' && m.studentId) return 'alumni_link';
  return null;
}

export function MemberList({ members, onDelete, onChangeStudentStatus, onToggleGenerationLeader, onRevokeDualRole }: MemberListProps) {
  const { confirm } = useAdminFeedback();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [generationFilter, setGenerationFilter] = useState('all');
  const [provinceFilter, setProvinceFilter] = useState('all');
  const [careerFilter, setCareerFilter] = useState('all');
  const [studentIdPrefix, setStudentIdPrefix] = useState('');
  const [leaderOnly, setLeaderOnly] = useState(false);
  const [phoneFilter, setPhoneFilter] = useState<'all' | 'has' | 'none'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [selectedMember, setSelectedMember] = useState<AdminMember | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [savingLeader, setSavingLeader] = useState(false);
  const [leaderError, setLeaderError] = useState('');
  const [revokingRole, setRevokingRole] = useState(false);
  const [revokeError, setRevokeError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  async function handleExport() {
    setExporting(true);
    setExportError('');
    try {
      await downloadMembersExcel(filtered);
    } catch (err: any) {
      setExportError(err?.message || 'ส่งออก Excel ไม่สำเร็จ');
    } finally {
      setExporting(false);
    }
  }

  // Esc ปิดป๊อปอัปรายละเอียด
  useEffect(() => {
    if (!selectedMember) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selectedMember]);

  // ลบเร็วจากแถวในรายชื่อโดยตรง ไม่ต้องเปิด modal รายละเอียดก่อน — ยังคงต้องกดยืนยันซ้ำ
  // เพราะเป็นการลบถาวร ไม่ใช่แค่เปลี่ยนสถานะ
  const [quickDeleteId, setQuickDeleteId] = useState<number | null>(null);
  const [quickDeleting, setQuickDeleting] = useState<number | null>(null);
  const [quickDeleteError, setQuickDeleteError] = useState<Record<number, string>>({});

  async function handleQuickDelete(userId: number) {
    if (!onDelete) return;
    setQuickDeleting(userId);
    try {
      await onDelete(userId);
      setQuickDeleteId(null);
    } catch (err: any) {
      setQuickDeleteError((prev) => ({ ...prev, [userId]: err?.message || 'เกิดข้อผิดพลาดในการลบสมาชิก' }));
    } finally {
      setQuickDeleting(null);
    }
  }

  function closeModal() {
    setSelectedMember(null);
    setConfirmingDelete(false);
    setDeleteError('');
    setStatusError('');
    setLeaderError('');
    setRevokeError('');
  }

  async function handleRevokeDualRole() {
    if (!selectedMember || !onRevokeDualRole) return;
    const member = selectedMember;
    const teacherLink = approvedSecondRole(member) === 'alumni_link';
    const position = staffBadge(roleInput(member)) ?? 'อาจารย์/บุคลากร';
    const ok = await confirm(
      teacherLink
        ? {
            title: `ยกเลิกการผูกรหัส ${member.studentId} ของ "${member.name}"?`,
            message:
              `บัญชีนี้จะไม่แสดงเป็นศิษย์เก่า${member.generation ?? ''} และเข้าคลังภาพของรหัสนี้ไม่ได้อีก ` +
              `ระบบล้างรหัส รุ่น ปีเข้า/ปีจบ และตำแหน่ง Head ของรุ่น (ถ้ามี) ส่วนตำแหน่ง${position}ยังอยู่\n` +
              'สมาชิกจะได้รับแจ้งเตือน และขอผูกรหัสใหม่ได้ที่หน้าโปรไฟล์',
            confirmLabel: 'ยกเลิกการผูกรหัส',
            danger: true,
          }
        : {
            title: `ถอนบทบาท${position}ของ "${member.name}"?`,
            message:
              `ป้าย "${position}" จะหายจากโปรไฟล์ และไม่นับเป็นอาจารย์/บุคลากรในสาขาอีก\n` +
              'สมาชิกจะได้รับแจ้งเตือน และส่งคำขอใหม่ได้ที่หน้าโปรไฟล์',
            confirmLabel: 'ถอนบทบาท',
            danger: true,
          }
    );
    if (!ok) return;
    setRevokingRole(true);
    setRevokeError('');
    try {
      setSelectedMember(await onRevokeDualRole(member));
    } catch (err: any) {
      setRevokeError(err?.message || 'ถอนบทบาทที่สองไม่สำเร็จ');
    } finally {
      setRevokingRole(false);
    }
  }

  async function handleToggleLeader(makeLeader: boolean) {
    if (!selectedMember || !onToggleGenerationLeader) return;
    setSavingLeader(true);
    setLeaderError('');
    try {
      await onToggleGenerationLeader(selectedMember.id, makeLeader);
      setSelectedMember({ ...selectedMember, isGenerationLeader: makeLeader });
    } catch (err: any) {
      setLeaderError(err?.message || 'บันทึกไม่สำเร็จ');
    } finally {
      setSavingLeader(false);
    }
  }

  async function handleChangeStudentStatus(next: 'studying' | 'alumni') {
    if (!selectedMember || !onChangeStudentStatus) return;
    setSavingStatus(true);
    setStatusError('');
    try {
      await onChangeStudentStatus(selectedMember.id, next);
      setSelectedMember({ ...selectedMember, studentStatus: next });
    } catch (err: any) {
      setStatusError(err?.message || 'เปลี่ยนสถานะไม่สำเร็จ');
    } finally {
      setSavingStatus(false);
    }
  }

  async function handleConfirmDelete() {
    if (!selectedMember || !onDelete) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await onDelete(selectedMember.id);
      setSelectedMember(null);
      setConfirmingDelete(false);
    } catch (err: any) {
      setDeleteError(err?.message || 'เกิดข้อผิดพลาดในการลบสมาชิก');
    } finally {
      setDeleting(false);
    }
  }

  // ตัวเลือกในตัวกรอง สร้างจากข้อมูลสมาชิกที่มีจริง
  const generationOptions = useMemo(
    () => uniqueSorted(members.map((m) => m.generation), (a, b) => generationNumber(a) - generationNumber(b)),
    [members]
  );
  const provinceOptions = useMemo(() => uniqueSorted(members.map((m) => m.province)), [members]);
  const careerOptions = useMemo(() => uniqueSorted(members.map((m) => m.careerType)), [members]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const idPrefix = studentIdPrefix.replace(/\D/g, '');
    const list = members.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (roleFilter === 'admin' && m.role !== 'admin') return false;
      if (roleFilter === 'teacher' && !isStaffMember(m)) return false;
      // ศิษย์เก่า/ศิษย์ปัจจุบัน รวมอาจารย์ที่แอดมินยืนยันรหัสนักศึกษาแล้วด้วย
      if ((roleFilter === 'alumni' || roleFilter === 'studying') &&
          (!isAlsoAlumni(roleInput(m)) || (m.studentStatus === 'studying' ? 'studying' : 'alumni') !== roleFilter)) return false;
      if (generationFilter !== 'all' && m.generation !== generationFilter) return false;
      if (provinceFilter !== 'all' && m.province !== provinceFilter) return false;
      if (careerFilter !== 'all' && m.careerType !== careerFilter) return false;
      if (idPrefix && !(m.studentId || '').startsWith(idPrefix)) return false;
      if (leaderOnly && !m.isGenerationLeader) return false;
      if (phoneFilter === 'has' && !m.phone) return false;
      if (phoneFilter === 'none' && m.phone) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.studentId || '').toLowerCase().includes(q) ||
        (m.email || '').toLowerCase().includes(q) ||
        (m.phone || '').includes(q.replace(/\D/g, '') || '\u0000') ||
        (m.company || '').toLowerCase().includes(q)
      );
    });

    const byText = (a: string | null, b: string | null) => (a || '\uffff').localeCompare(b || '\uffff', 'th');
    const time = (m: AdminMember) => new Date(m.createdAt).getTime() || 0;
    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'oldest': return time(a) - time(b);
        case 'name': return a.name.localeCompare(b.name, 'th');
        case 'studentId': return byText(a.studentId, b.studentId);
        case 'generation': return generationNumber(a.generation) - generationNumber(b.generation) || a.name.localeCompare(b.name, 'th');
        default: return time(b) - time(a);
      }
    });
  }, [members, query, statusFilter, roleFilter, generationFilter, provinceFilter, careerFilter, studentIdPrefix, leaderOnly, phoneFilter, sortBy]);

  // ป้ายตัวกรองที่ใช้อยู่ — กด × เพื่อล้างทีละตัว
  const activeFilters: { label: string; clear: () => void }[] = [
    statusFilter !== 'all' && { label: `สถานะ: ${STATUS_LABEL[statusFilter]}`, clear: () => setStatusFilter('all') },
    roleFilter !== 'all' && {
      label: `ประเภท: ${{ alumni: 'ศิษย์เก่า', studying: 'ศิษย์ปัจจุบัน', teacher: 'อาจารย์/บุคลากร', admin: 'แอดมิน' }[roleFilter]}`,
      clear: () => setRoleFilter('all'),
    },
    generationFilter !== 'all' && { label: generationFilter, clear: () => setGenerationFilter('all') },
    studentIdPrefix.replace(/\D/g, '') && { label: `รหัสขึ้นต้น ${studentIdPrefix.replace(/\D/g, '')}`, clear: () => setStudentIdPrefix('') },
    provinceFilter !== 'all' && { label: `จังหวัด: ${provinceFilter}`, clear: () => setProvinceFilter('all') },
    careerFilter !== 'all' && { label: `สายงาน: ${careerFilter}`, clear: () => setCareerFilter('all') },
    leaderOnly && { label: 'Head', clear: () => setLeaderOnly(false) },
    phoneFilter !== 'all' && { label: phoneFilter === 'has' ? 'มีเบอร์โทร' : 'ไม่มีเบอร์โทร', clear: () => setPhoneFilter('all') },
  ].filter(Boolean) as { label: string; clear: () => void }[];

  function clearAllFilters() {
    setQuery('');
    setStatusFilter('all');
    setRoleFilter('all');
    setGenerationFilter('all');
    setProvinceFilter('all');
    setCareerFilter('all');
    setStudentIdPrefix('');
    setLeaderOnly(false);
    setPhoneFilter('all');
  }

  return (
    <section className={cx(cardClass, 'overflow-hidden')}>
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex min-w-0 items-center gap-3 text-lg font-bold text-fg">
            <IconTile icon={Users} tone="blue" size="md" />
            <span className="min-w-0">รายชื่อสมาชิกในระบบ</span>
          </h2>
          <Badge tone="primary" className="shrink-0 tabular-nums">
            {filtered.length} / {members.length} คน
          </Badge>
        </div>

        {/* Search & Filters */}
        <div className="space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ค้นหาชื่อ, รหัสนักศึกษา, อีเมล, เบอร์โทร หรือบริษัท..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <SelectMenu
              value={sortBy}
              onChange={(v) => setSortBy(v as SortKey)}
              options={(Object.keys(SORT_LABEL) as SortKey[]).map((k) => ({ value: k, label: SORT_LABEL[k] }))}
              prefix="เรียง:"
              aria-label="เรียงลำดับรายชื่อ"
              className="sm:w-56 sm:shrink-0"
            />
            <button
              type="button"
              onClick={handleExport}
              disabled={filtered.length === 0 || exporting}
              className={buttonClass('secondary', 'md', 'shrink-0 cursor-pointer')}
              title="ดาวน์โหลดเฉพาะรายชื่อที่กรองอยู่ เป็นไฟล์ Excel (ข้อมูลละเอียดทุกคอลัมน์)"
            >
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileSpreadsheet className="h-4 w-4" aria-hidden />}
              {exporting ? 'กำลังสร้างไฟล์…' : 'Excel'}
            </button>
          </div>
          {exportError && (
            <p className="text-sm font-medium text-danger-fg" role="alert">
              {exportError}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <SelectMenu
              value={statusFilter}
              onChange={(v) => setStatusFilter(v as StatusFilter)}
              aria-label="กรองตามสถานะบัญชี"
              options={[
                { value: 'all', label: 'ทุกสถานะ' },
                { value: 'approved', label: 'อนุมัติแล้ว' },
                { value: 'pending', label: 'รออนุมัติ' },
                { value: 'rejected', label: 'ปฏิเสธแล้ว' },
              ]}
            />
            <SelectMenu
              value={roleFilter}
              onChange={(v) => setRoleFilter(v as RoleFilter)}
              aria-label="กรองตามประเภทสมาชิก"
              options={[
                { value: 'all', label: 'ทุกประเภท' },
                { value: 'alumni', label: 'ศิษย์เก่า' },
                { value: 'studying', label: 'ศิษย์ปัจจุบัน' },
                { value: 'teacher', label: 'อาจารย์/บุคลากร' },
                { value: 'admin', label: 'แอดมิน' },
              ]}
            />
            <SelectMenu
              value={generationFilter}
              onChange={setGenerationFilter}
              aria-label="กรองตามรุ่น"
              options={[{ value: 'all', label: 'ทุกรุ่น' }, ...generationOptions.map((g) => ({ value: g, label: g }))]}
            />
            <input
              type="text"
              inputMode="numeric"
              value={studentIdPrefix}
              onChange={(e) => setStudentIdPrefix(e.target.value)}
              placeholder="รหัสขึ้นต้น เช่น 65"
              aria-label="กรองรหัสนักศึกษาที่ขึ้นต้นด้วย"
              className={inputClass}
            />
            <SelectMenu
              value={provinceFilter}
              onChange={setProvinceFilter}
              aria-label="กรองตามจังหวัดบ้านเกิด"
              options={[{ value: 'all', label: 'ทุกจังหวัด' }, ...provinceOptions.map((p) => ({ value: p, label: p }))]}
            />
            <SelectMenu
              value={careerFilter}
              onChange={setCareerFilter}
              aria-label="กรองตามสายงาน"
              options={[{ value: 'all', label: 'ทุกสายงาน' }, ...careerOptions.map((c) => ({ value: c, label: c }))]}
            />
            <SelectMenu
              value={phoneFilter}
              onChange={(v) => setPhoneFilter(v as 'all' | 'has' | 'none')}
              aria-label="กรองตามเบอร์โทร"
              options={[
                { value: 'all', label: 'ทุกเบอร์โทร' },
                { value: 'has', label: 'มีเบอร์โทร' },
                { value: 'none', label: 'ไม่มีเบอร์โทร' },
              ]}
            />
            <button
              type="button"
              onClick={() => setLeaderOnly((v) => !v)}
              aria-pressed={leaderOnly}
              className={cx(
                'min-h-10 cursor-pointer rounded-full border px-4 text-sm font-medium transition-[background-color,color,box-shadow]',
                leaderOnly ? 'border-transparent bg-brand text-on-primary shadow-glow-sm' : 'border-control bg-surface text-fg hover:bg-surface-2',
              )}
            >
              Head
            </button>
          </div>

          {activeFilters.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <SlidersHorizontal className="h-4 w-4 text-fg-muted" aria-hidden />
              {activeFilters.map((f) => (
                <button
                  key={f.label}
                  type="button"
                  onClick={f.clear}
                  className="inline-flex items-center gap-1 rounded-full border border-transparent bg-primary-soft px-3 py-1 text-xs font-medium text-primary-soft-fg transition-colors hover:border-primary cursor-pointer"
                  title="ล้างตัวกรองนี้"
                >
                  {f.label} <X className="h-3 w-3" aria-hidden />
                </button>
              ))}
              <button type="button" onClick={clearAllFilters} className="ml-1 text-xs font-medium text-fg-muted underline underline-offset-2 hover:text-fg cursor-pointer">
                ล้างทั้งหมด
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden border-t border-line md:block">
        <div className="grid grid-cols-12 gap-3 border-b border-line bg-surface-2 px-5 py-2 text-xs font-medium text-fg-muted">
          <div className="col-span-5">สมาชิก</div>
          <div className="col-span-2">รุ่น</div>
          <div className="col-span-2">ประเภท</div>
          <div className="col-span-2">สถานะ</div>
          <div className="col-span-1 text-right">ลบ</div>
        </div>
        <div className="max-h-[560px] divide-y divide-line overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-sm text-fg-muted">ไม่พบสมาชิกที่ตรงกับเงื่อนไข</p>
          ) : (
            filtered.map((m) =>
              quickDeleteId === m.id ? (
                <div key={m.id} className="flex items-center justify-between gap-3 bg-danger-soft px-5 py-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-danger-fg" aria-hidden />
                    <span className="text-sm font-medium text-danger-fg">
                      ยืนยันลบ &ldquo;{m.name}&rdquo; ถาวร? {quickDeleteError[m.id] && `— ${quickDeleteError[m.id]}`}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      disabled={quickDeleting === m.id}
                      onClick={() => setQuickDeleteId(null)}
                      className={buttonClass('secondary', 'sm', 'cursor-pointer')}
                    >
                      ยกเลิก
                    </button>
                    <button
                      disabled={quickDeleting === m.id}
                      onClick={() => handleQuickDelete(m.id)}
                      className={buttonClass('danger', 'sm', 'cursor-pointer')}
                    >
                      {quickDeleting === m.id ? 'กำลังลบ...' : 'ยืนยันลบ'}
                    </button>
                  </div>
                </div>
              ) : (
                // ทั้งแถวกดเปิดรายละเอียดได้ ผ่านปุ่มชื่อที่ขยายพื้นที่กดเต็มแถว (after:inset-0) — ไม่ใช้ div กดได้ ใช้คีย์บอร์ดได้
                <div
                  key={m.id}
                  className="relative grid grid-cols-12 items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-2"
                >
                  <div className="col-span-5 flex min-w-0 items-center gap-3">
                    {m.avatarUrl ? (
                      <img
                        src={sizedSrc(m.avatarUrl, 40)} width={40} height={40} loading="lazy" decoding="async"
                        alt={m.name}
                        className="h-9 w-9 shrink-0 rounded-full bg-surface-2 object-cover"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-medium text-primary-soft-fg">
                        {m.name?.charAt(0) || '?'}
                      </div>
                    )}
                    <div className="min-w-0">
                      <button type="button" onClick={() => setSelectedMember(m)} className={ROW_OPEN_BUTTON}>
                        {m.name}
                      </button>
                      <p className="text-xs text-fg-muted">
                        {m.studentId || 'ไม่ระบุรหัส'} · {m.email}
                      </p>
                    </div>
                  </div>
                  <div className="col-span-2 text-sm text-fg-muted">{m.generation || '-'}</div>
                  <div className="col-span-2 flex flex-wrap gap-1">
                    <Badge tone={memberTypeTone(m)}>{memberTypeLabel(m)}</Badge>
                    {m.isGenerationLeader && (
                      <Badge className="whitespace-nowrap">
                        Head
                      </Badge>
                    )}
                  </div>
                  <div className="col-span-2">
                    <StatusBadge status={m.status} />
                  </div>
                  <div className="col-span-1 flex justify-end">
                    {onDelete && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setQuickDeleteId(m.id);
                        }}
                        title="ลบสมาชิกนี้"
                        aria-label={`ลบสมาชิก ${m.name}`}
                        className="relative z-10 flex h-9 w-9 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-danger-soft hover:text-danger-fg cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </div>
                </div>
              )
            )
          )}
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="divide-y divide-line border-t border-line md:hidden">
        {filtered.length === 0 ? (
          <p className="p-6 text-center text-sm text-fg-muted">ไม่พบสมาชิกที่ตรงกับเงื่อนไข</p>
        ) : (
          filtered.map((m) =>
            quickDeleteId === m.id ? (
              <div key={m.id} className="space-y-2.5 bg-danger-soft px-4 py-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-danger-fg" aria-hidden />
                  <p className="text-sm font-medium text-danger-fg">ยืนยันลบ &ldquo;{m.name}&rdquo; ถาวร?</p>
                </div>
                {quickDeleteError[m.id] && (
                  <p className="text-xs font-medium text-danger-fg">{quickDeleteError[m.id]}</p>
                )}
                <div className="flex gap-2">
                  <button
                    disabled={quickDeleting === m.id}
                    onClick={() => setQuickDeleteId(null)}
                    className={buttonClass('secondary', 'md', 'flex-1 cursor-pointer')}
                  >
                    ยกเลิก
                  </button>
                  <button
                    disabled={quickDeleting === m.id}
                    onClick={() => handleQuickDelete(m.id)}
                    className={buttonClass('danger', 'md', 'flex-1 cursor-pointer')}
                  >
                    {quickDeleting === m.id ? 'กำลังลบ...' : 'ยืนยันลบ'}
                  </button>
                </div>
              </div>
            ) : (
              <div
                key={m.id}
                className="relative space-y-2 px-4 py-3 transition-colors hover:bg-surface-2"
              >
                {onDelete && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setQuickDeleteId(m.id);
                    }}
                    title="ลบสมาชิกนี้"
                    aria-label={`ลบสมาชิก ${m.name}`}
                    className="absolute right-2 top-2 z-10 flex h-10 w-10 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-danger-soft hover:text-danger-fg cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                )}
                <div className="flex items-center gap-3 pr-10">
                  {m.avatarUrl ? (
                    <img
                      src={sizedSrc(m.avatarUrl, 40)} width={40} height={40} loading="lazy" decoding="async"
                      alt={m.name}
                      className="h-10 w-10 shrink-0 rounded-full bg-surface-2 object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-medium text-primary-soft-fg">
                      {m.name?.charAt(0) || '?'}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => setSelectedMember(m)} className={ROW_OPEN_BUTTON}>
                      {m.name}
                    </button>
                    <p className="text-xs text-fg-muted">{m.studentId || 'ไม่ระบุรหัส'}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={memberTypeTone(m)}>{memberTypeLabel(m)}</Badge>
                  {m.isGenerationLeader && (
                    <Badge className="whitespace-nowrap">
                      Head
                    </Badge>
                  )}
                  <StatusBadge status={m.status} />
                  {m.generation && <Badge>{m.generation}</Badge>}
                </div>
                <p className="text-xs text-fg-muted">{m.email}</p>
              </div>
            )
          )
        )}
      </div>

      {/* Member Detail Modal */}
      {selectedMember && (
        <ModalPortal>
          <div
            onClick={closeModal}
            className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 animate-fade-in"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="member-detail-title"
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-2xl max-h-[90dvh] space-y-4 overflow-y-auto rounded-2xl bg-surface p-5 shadow-pop animate-slide-up sm:p-6"
            >
              <button
                type="button"
                onClick={closeModal}
                aria-label="ปิด"
                className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>

              <MemberDetailBody member={selectedMember} />

              {onToggleGenerationLeader && selectedMember.role !== 'admin' && (() => {
              const currentLeader = members.find(
                (m) => m.isGenerationLeader && m.generation === selectedMember.generation && m.id !== selectedMember.id
              );
              const canAppoint = selectedMember.status === 'approved' && Boolean(selectedMember.generation);
              return (
                <div className="space-y-2 border-t border-line pt-4">
                  <p className="flex items-center gap-1.5 text-sm font-medium text-fg">
                    <Crown className="h-4 w-4 text-fg-muted" aria-hidden /> Head
                  </p>
                  {selectedMember.isGenerationLeader ? (
                    <>
                      <p className="text-sm text-fg-muted">
                        เป็น Head <b className="font-semibold text-fg">{selectedMember.generation}</b> — ยืนยันสมาชิกใหม่และตั้งคำถามคลังภาพของรุ่นได้
                      </p>
                      <button
                        disabled={savingLeader}
                        onClick={() => handleToggleLeader(false)}
                        className={buttonClass('secondary', 'md', 'w-full cursor-pointer')}
                      >
                        {savingLeader ? 'กำลังบันทึก...' : 'ถอดจาก Head'}
                      </button>
                    </>
                  ) : canAppoint ? (
                    <>
                      <p className="text-sm text-fg-muted">
                        {currentLeader ? (
                          <>Head {selectedMember.generation} ตอนนี้คือ <b className="font-semibold text-fg">{currentLeader.name}</b> — แต่งตั้งคนนี้จะแทนที่คนเดิม</>
                        ) : (
                          <>{selectedMember.generation} ยังไม่มี Head</>
                        )}
                      </p>
                      <button
                        disabled={savingLeader}
                        onClick={() => handleToggleLeader(true)}
                        className={buttonClass('primary', 'md', 'w-full cursor-pointer')}
                      >
                        {savingLeader ? (
                          'กำลังบันทึก...'
                        ) : (
                          <>แต่งตั้งเป็น Head {selectedMember.generation}</>
                        )}
                      </button>
                    </>
                  ) : (
                    <p className="text-sm text-fg-muted">
                      แต่งตั้งได้เฉพาะสมาชิกที่อนุมัติแล้วและระบุรุ่นแล้ว
                    </p>
                  )}
                  {leaderError && <p className="text-xs font-medium text-danger-fg">{leaderError}</p>}
                </div>
              );
            })()}

            {onChangeStudentStatus && selectedMember.role !== 'admin' && (
                <div className="space-y-2 border-t border-line pt-4">
                  <p className="text-sm font-medium text-fg">สถานะการศึกษา</p>
                  {/* ตัวเลือกแบบแคปซูลสองช่อง: สถานะปัจจุบัน = ไล่สีแบรนด์ */}
                  <div className="grid grid-cols-2 gap-1 rounded-full border border-line p-1">
                    {([
                      ['studying', 'ศิษย์ปัจจุบัน'],
                      ['alumni', 'ศิษย์เก่า'],
                    ] as const).map(([value, label]) => {
                      const isCurrent = (selectedMember.studentStatus === 'studying' ? 'studying' : 'alumni') === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          disabled={savingStatus || isCurrent}
                          aria-pressed={isCurrent}
                          onClick={() => handleChangeStudentStatus(value)}
                          className={cx(
                            'min-h-9 cursor-pointer rounded-full px-3 text-sm font-medium transition-[background-color,color,box-shadow] disabled:cursor-default',
                            isCurrent
                              ? 'bg-brand text-on-primary shadow-glow-sm'
                              : 'text-fg-muted hover:bg-surface-2 hover:text-fg disabled:opacity-50',
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-fg-muted">
                    ปกติสมาชิกยืนยันเองที่หน้าโปรไฟล์ ใช้แก้กรณีสถานะไม่ตรงความจริง (บันทึกใน Audit Log)
                  </p>
                  {statusError && <p className="text-xs font-medium text-danger-fg">{statusError}</p>}
                </div>
              )}

              {(() => {
                // บทบาทที่สอง: คำขอที่รอยืนยัน (ตัดสินที่เมนูอนุมัติสมาชิก) · บทบาทที่ยืนยันแล้ว ถอนได้จากตรงนี้
                const secondRole = onRevokeDualRole ? approvedSecondRole(selectedMember) : null;
                const pending = selectedMember.dualRoleStatus === 'pending';
                if (!secondRole && !pending) return null;
                return (
                  <div className="space-y-2 border-t border-line pt-4">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg">
                      บทบาทที่สอง
                      {pending && (
                        <Badge tone="warning">
                          <Clock className="h-3 w-3" aria-hidden /> รอยืนยันบทบาทที่สอง
                        </Badge>
                      )}
                    </p>
                    {pending && <p className="text-sm text-fg-muted">ตรวจและยืนยันคำขอได้ที่เมนู &ldquo;อนุมัติสมาชิก&rdquo;</p>}
                    {secondRole && (
                      <>
                        <p className="text-sm text-fg-muted">
                          {secondRole === 'staff' ? (
                            <>แอดมินยืนยันแล้วว่าเป็น<b className="font-semibold text-fg">{staffBadge(roleInput(selectedMember))}</b>ในสาขา</>
                          ) : (
                            <>
                              ผูกรหัสนักศึกษา <b className="font-semibold tabular-nums text-fg">{selectedMember.studentId}</b> แล้ว
                              {selectedMember.generation && <> — แสดงเป็นศิษย์เก่า{selectedMember.generation}</>}
                            </>
                          )}
                        </p>
                        <button
                          type="button"
                          disabled={revokingRole}
                          onClick={handleRevokeDualRole}
                          className={buttonClass('secondary', 'md', 'w-full cursor-pointer')}
                        >
                          {revokingRole
                            ? 'กำลังบันทึก...'
                            : secondRole === 'staff'
                              ? 'ถอนบทบาทที่สอง'
                              : 'ยกเลิกการผูกรหัสนักศึกษา'}
                        </button>
                        {revokeError && <p className="text-xs font-medium text-danger-fg">{revokeError}</p>}
                      </>
                    )}
                  </div>
                );
              })()}

              {onDelete && (
                <div className="border-t border-line pt-4">
                  {!confirmingDelete ? (
                    <button
                      onClick={() => setConfirmingDelete(true)}
                      className={buttonClass('danger', 'md', 'w-full cursor-pointer')}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                      ลบสมาชิกนี้
                    </button>
                  ) : (
                    <div className="space-y-3 rounded-control bg-danger-soft p-3">
                      <p className="text-sm font-medium text-danger-fg">
                        ยืนยันการลบ &ldquo;{selectedMember.name}&rdquo;? ระบบจะลบข้อมูลทั้งหมดของสมาชิกคนนี้
                        (โพสต์ คอมเมนต์ โหวต รูปภาพ ฯลฯ) การกระทำนี้ไม่สามารถย้อนกลับได้
                      </p>
                      {deleteError && (
                        <p className="text-xs font-medium text-danger-fg">{deleteError}</p>
                      )}
                      <div className="flex gap-2">
                        <button
                          onClick={() => {
                            setConfirmingDelete(false);
                            setDeleteError('');
                          }}
                          disabled={deleting}
                          className={buttonClass('secondary', 'md', 'flex-1 cursor-pointer')}
                        >
                          ยกเลิก
                        </button>
                        <button
                          onClick={handleConfirmDelete}
                          disabled={deleting}
                          className={buttonClass('danger', 'md', 'flex-1 cursor-pointer')}
                        >
                          {deleting ? 'กำลังลบ...' : 'ยืนยันลบ'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </ModalPortal>
      )}
    </section>
  );
}

