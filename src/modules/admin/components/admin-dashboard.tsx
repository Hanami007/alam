'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { sizedSrc } from '@/lib/image-src';
import {
  Flag,
  CheckCircle2,
  ShieldBan,
  Star,
  Users,
  Vote,
  XCircle,
  RefreshCw,
  Sparkles,
  UserCheck,
  AlertTriangle,
  ArrowRight,
  History,
  BarChart3,
  LayoutDashboard,
  CalendarDays,
  GraduationCap,
  Settings,
  Smile,
  FileUp,
  Gift,
  Trophy,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { KeywordFilterManager } from './keyword-filter-manager';
import { MemberList, type AdminMember } from './member-list';
import { WallWidgetManager } from './wall-widget-manager';
import { HofCampaignManager } from './hof-campaign-manager';
import { AuditLog } from './audit-log';
import { ContentReportQueue } from './content-report-queue';
import { AdminStats } from './admin-stats';
import { StickerManager } from './sticker-manager';
import { RosterImport } from './roster-import';
import { PointCampaigns } from './point-campaigns';
import { DualRoleQueue } from './dual-role-queue';
import { AdminFeedbackProvider, useAdminFeedback } from './admin-feedback';
import type { PendingDualRole } from '@/modules/admin/services/admin.service';
import { api } from '@/lib/api-client';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import {
  Badge,
  Card,
  IconTile,
  PageHeader,
  SectionHeader,
  buttonClass,
  cardClass,
  cardInteractiveClass,
  cx,
  type BadgeTone,
  type TileTone,
} from '@/components/ui/primitives';
import { staffBadge } from '@/lib/member-roles';

type AdminTab =
  | 'home'
  | 'stats'
  | 'users'
  | 'reports'
  | 'members'
  | 'widgets'
  | 'keywords'
  | 'hof'
  | 'stickers'
  | 'roster'
  | 'points'
  | 'audit';

interface NavItem {
  id: AdminTab;
  label: string;
  description: string;
  icon: LucideIcon;
}

// เมนูแบ่งตามลักษณะงาน — งานค้างที่ต้องรีบทำอยู่บนสุด ถัดมาเป็นงานเนื้อหา สมาชิก และระบบ
const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'ภาพรวม',
    items: [
      { id: 'home', label: 'หน้าแรก', description: 'สรุปงานที่ต้องทำวันนี้และทางลัดไปทุกเมนู', icon: LayoutDashboard },
      { id: 'stats', label: 'สถิติระบบ', description: 'กราฟสมาชิก รุ่น จังหวัด และการมีส่วนร่วม', icon: BarChart3 },
    ],
  },
  {
    title: 'งานรอดำเนินการ',
    items: [
      { id: 'users', label: 'อนุมัติสมาชิก', description: 'ตรวจสอบผู้สมัครใหม่ก่อนเข้าใช้งานระบบ', icon: UserCheck },
      { id: 'reports', label: 'รายงานเนื้อหา', description: 'โพสต์และคอมเมนต์ที่สมาชิกแจ้งว่าไม่เหมาะสม', icon: Flag },
    ],
  },
  {
    title: 'เนื้อหาบนวอลล์',
    items: [
      { id: 'widgets', label: 'วิดเจ็ตหน้าวอลล์', description: 'เปิด/ปิดและจัดลำดับกล่องข้อมูลด้านข้างวอลล์', icon: Sparkles },
      { id: 'keywords', label: 'กรองคำไม่เหมาะสม', description: 'คำต้องห้ามที่ระบบจะบล็อกหรือเตือน', icon: ShieldBan },
    ],
  },
  {
    title: 'สมาชิกและกิจกรรม',
    items: [
      { id: 'members', label: 'รายชื่อสมาชิก', description: 'ค้นหา แก้สถานะ แต่งตั้ง Head', icon: Users },
      { id: 'roster', label: 'นำเข้ารายชื่อนักศึกษา', description: 'อัปโหลด PDF รายชื่อจากสำนักทะเบียน แยกศิษย์เก่า/ศิษย์ปัจจุบันอัตโนมัติ', icon: FileUp },
      { id: 'hof', label: 'HOF ศิษย์เก่าดีเด่น', description: 'สร้างรอบโหวต ประกาศผล และดูประวัติ', icon: Vote },
      { id: 'points', label: 'แจกแต้ม', description: 'แจกแต้มให้สมาชิกทุกคน เช่น ฉลองเปิดเว็บ', icon: Gift },
      { id: 'stickers', label: 'สติกเกอร์ละลายแต้ม', description: 'รูปสติกเกอร์ในตู้สุ่มของเมนูละลายแต้ม', icon: Smile },
    ],
  },
  {
    title: 'ระบบ',
    items: [{ id: 'audit', label: 'ประวัติการดำเนินการ', description: 'บันทึกทุกการกระทำของผู้ดูแลระบบ', icon: History }],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function AdminDashboard() {
  return (
    <AdminFeedbackProvider>
      <AdminConsole />
    </AdminFeedbackProvider>
  );
}

function fetchAdminData() {
  return Promise.allSettled([
    api.admin.getOverview(),
    api.admin.getVerifications(),
    api.admin.getAllUsers(),
    api.admin.getHofCampaign(),
    api.admin.getDualRoles(),
  ]);
}

function formatThaiDate(value?: string | null) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
}

function AdminConsole() {
  const { notify, confirm } = useAdminFeedback();
  const rootRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('home');
  const [pendingReportCount, setPendingReportCount] = useState(0);
  const handleReportCount = useCallback((count: number) => setPendingReportCount(count), []);
  const [loading, setLoading] = useState(true);
  // แยกจาก loading — ตอนกดรีเฟรชไม่ต้องล้างตัวเลขเดิมเป็น "กำลังโหลด"
  const [hasLoadedStats, setHasLoadedStats] = useState(false);
  const [stats, setStats] = useState<any>({
    totalAlumni: 0,
    totalGenerations: 0,
    outstandingAlumni: 0,
    pendingApprovals: 0,
  });
  const [pendingUsers, setPendingUsers] = useState<any[]>([]);
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);
  const [hofCampaign, setHofCampaign] = useState<{ id: number; status: 'open' | 'closed'; title: string } | null>(null);
  // คำขอบทบาทที่สอง (อาจารย์/บุคลากร · ศิษย์เก่า) — แสดงในเมนูอนุมัติสมาชิก ใต้คิวผู้สมัคร
  const [pendingDualRoles, setPendingDualRoles] = useState<PendingDualRole[]>([]);
  const [dualRoleLoadingId, setDualRoleLoadingId] = useState<number | null>(null);

  const applyAdminData = useCallback((results: Awaited<ReturnType<typeof fetchAdminData>>) => {
    const [statsRes, usersRes, membersRes, hofRes, dualRolesRes] = results;
    if (statsRes.status === 'fulfilled' && statsRes.value) setStats(statsRes.value);
    if (usersRes.status === 'fulfilled' && Array.isArray(usersRes.value)) setPendingUsers(usersRes.value);
    if (membersRes.status === 'fulfilled' && Array.isArray(membersRes.value)) setMembers(membersRes.value);
    if (hofRes.status === 'fulfilled' && hofRes.value?.campaign) setHofCampaign(hofRes.value.campaign);
    if (dualRolesRes.status === 'fulfilled' && Array.isArray(dualRolesRes.value)) setPendingDualRoles(dualRolesRes.value);
    setLoading(false);
    setHasLoadedStats(true);
  }, []);

  function loadReportCount() {
    return fetch('/api/admin/reports')
      .then((r) => r.json())
      .then((d) => setPendingReportCount(d?.pendingCount ?? 0))
      .catch(() => {});
  }

  async function loadAdminData(showLoading = false) {
    if (showLoading) setLoading(true);
    const [results] = await Promise.all([fetchAdminData(), loadReportCount()]);
    applyAdminData(results);
    if (showLoading) notify('อัปเดตข้อมูลล่าสุดแล้ว', 'success');
  }

  useEffect(() => {
    let isMounted = true;
    fetchAdminData().then((results) => {
      if (isMounted) applyAdminData(results);
    });
    // จำนวนรายงานเนื้อหาที่รอตรวจ แสดงบนเมนูก่อนเปิดแท็บ
    fetch('/api/admin/reports')
      .then((r) => r.json())
      .then((d) => {
        if (isMounted) setPendingReportCount(d?.pendingCount ?? 0);
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [applyAdminData]);

  /** เปลี่ยนเมนู — ถ้าเลื่อนลงไปไกลแล้ว (มือถือ) พากลับขึ้นไปหัวเนื้อหา */
  function goTo(tab: AdminTab) {
    setActiveTab(tab);
    const top = rootRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleDeleteMember(userId: number) {
    await api.admin.deleteUser(userId);
    setMembers((prev) => prev.filter((m) => m.id !== userId));
  }

  // หัวหน้ารุ่น: รุ่นละ 1 คน — แต่งตั้งคนใหม่ = คนเดิมของรุ่นนั้นหลุดตำแหน่ง
  async function handleToggleGenerationLeader(userId: number, makeLeader: boolean) {
    if (makeLeader) {
      await api.admin.appointGenerationLeader(userId);
      setMembers((prev) => {
        const generation = prev.find((m) => m.id === userId)?.generation;
        return prev.map((m) =>
          m.id === userId ? { ...m, isGenerationLeader: true } : m.generation === generation ? { ...m, isGenerationLeader: false } : m
        );
      });
    } else {
      await api.admin.removeGenerationLeader(userId);
      setMembers((prev) => prev.map((m) => (m.id === userId ? { ...m, isGenerationLeader: false } : m)));
    }
  }

  async function handleChangeStudentStatus(userId: number, studentStatus: 'studying' | 'alumni') {
    await api.admin.setStudentStatus(userId, studentStatus);
    setMembers((prev) => prev.map((m) => (m.id === userId ? { ...m, studentStatus } : m)));
  }

  async function handleUserVerification(user: any, decision: 'approved' | 'rejected') {
    // ปฏิเสธ = ลบบัญชีผู้สมัครออกจากระบบ ต้องยืนยันก่อน (อนุมัติกดครั้งเดียวได้เลย)
    if (decision === 'rejected') {
      const ok = await confirm({
        title: `ปฏิเสธ "${user.name}"?`,
        message: 'บัญชีและข้อมูลการสมัครจะถูกลบออกจากระบบทันที — ถ้าต้องการเข้าระบบภายหลังต้องสมัครใหม่',
        confirmLabel: 'ปฏิเสธ',
        danger: true,
      });
      if (!ok) return;
    }
    setActionLoadingId(user.id);
    try {
      await api.admin.verifyUser(user.id, decision);
      setPendingUsers((prev) => prev.filter((u) => u.id !== user.id));
      // รายชื่อสมาชิก: ปฏิเสธ = บัญชีถูกลบ เอาออกทันที · อนุมัติ = เปลี่ยนสถานะ
      setMembers((prev) =>
        decision === 'rejected'
          ? prev.filter((m) => m.id !== user.id)
          : prev.map((m) => (m.id === user.id ? { ...m, status: 'approved' } : m))
      );
      setStats((prev: any) => ({
        ...prev,
        pendingApprovals: Math.max(0, (prev.pendingApprovals || 1) - 1),
        totalAlumni: decision === 'approved' ? (prev.totalAlumni || 0) + 1 : prev.totalAlumni,
      }));
      notify(decision === 'approved' ? `อนุมัติ ${user.name} แล้ว` : `ปฏิเสธ ${user.name} แล้ว`, 'success');
    } catch (err: any) {
      notify(err.message || 'เกิดข้อผิดพลาดในการดำเนินการ', 'error');
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleDualRoleDecision(request: PendingDualRole, decision: 'approved' | 'rejected') {
    if (dualRoleLoadingId !== null) return; // ตัดสินทีละคำขอ (ปุ่มในคิวปิดอยู่แล้ว กันกดซ้อนอีกชั้น)
    // ผูกรหัสให้อาจารย์ = บัญชีได้รุ่นและสิทธิ์คลังภาพของรหัสนั้น ต้องยืนยันก่อน (ศิษย์เก่าขอป้ายตำแหน่ง กดครั้งเดียวได้)
    if (decision === 'approved' && request.role === 'teacher') {
      const ok = await confirm({
        title: `ผูกรหัส ${request.pendingStudentId} กับบัญชี${staffBadge({ role: 'teacher', staffPosition: request.staffPosition })} ${request.name}?`,
        message: `บัญชีนี้จะแสดงเป็นศิษย์เก่า${request.generation ?? ''} และเข้าถึงคลังภาพของรหัสนี้ได้`,
        confirmLabel: 'ยืนยันผูกรหัส',
      });
      if (!ok) return;
    }
    setDualRoleLoadingId(request.id);
    try {
      await api.admin.decideDualRole(request.id, decision, {
        staffPosition: request.staffPosition,
        pendingStudentId: request.pendingStudentId,
      });
      setPendingDualRoles((prev) => prev.filter((r) => r.id !== request.id));
      notify(decision === 'approved' ? `ยืนยันคำขอของ ${request.name} แล้ว` : `ปฏิเสธคำขอของ ${request.name} แล้ว`, 'success');
      // ป้ายในรายชื่อสมาชิก (และรหัส/รุ่นของอาจารย์ที่ผูกรหัส) เปลี่ยนตาม — โหลดรายชื่อใหม่เงียบๆ
      api.admin.getAllUsers().then((list) => Array.isArray(list) && setMembers(list)).catch(() => {});
    } catch (err: any) {
      notify(err.message || 'บันทึกผลไม่สำเร็จ', 'error');
      // คำขออาจถูกแก้/ยกเลิก/ตัดสินไปแล้ว — โหลดคิวใหม่ให้เห็นสถานะจริง แทนแถวเดิมที่ค้างอยู่
      await api.admin
        .getDualRoles()
        .then((list) => Array.isArray(list) && setPendingDualRoles(list))
        .catch(() => {});
    } finally {
      setDualRoleLoadingId(null);
    }
  }

  /**
   * ถอนบทบาทที่สองที่ยืนยันแล้ว (modal รายละเอียดสมาชิก ถามยืนยันมาแล้ว) — คืนข้อมูลสมาชิกหลังถอนให้ modal แสดงต่อ
   * error โยนต่อให้ MemberList แสดงใต้ปุ่ม
   */
  async function handleRevokeDualRole(member: AdminMember): Promise<AdminMember> {
    const teacherLink = member.role === 'teacher';
    await api.admin.revokeDualRole(member.id);
    notify(teacherLink ? `ยกเลิกการผูกรหัสของ ${member.name} แล้ว` : `ถอนบทบาทที่สองของ ${member.name} แล้ว`, 'success');
    const patched: AdminMember = teacherLink
      ? { ...member, studentId: null, generation: null, dualRoleStatus: null, isGenerationLeader: false }
      : { ...member, staffPosition: null, dualRoleStatus: null };
    // ป้าย/รุ่น/Head เปลี่ยน — โหลดรายชื่อใหม่ (โหลดไม่ได้ = แก้แถวนี้ในหน้าเอง)
    const list = await api.admin.getAllUsers().catch(() => null);
    if (Array.isArray(list)) {
      setMembers(list);
      return list.find((m) => m.id === member.id) ?? patched;
    }
    setMembers((prev) => prev.map((m) => (m.id === member.id ? patched : m)));
    return patched;
  }

  // โพสต์ในระบบเผยแพร่อัตโนมัติ ไม่มีคิวอนุมัติจริง — งานค้างจริงคือสมาชิกรออนุมัติ คำขอบทบาทที่สอง และรายงานเนื้อหา
  const pendingUserCount = pendingUsers.length + pendingDualRoles.length;
  const totalPendingActions = pendingUserCount + pendingReportCount;

  const urgentCounts: Partial<Record<AdminTab, number>> = { users: pendingUserCount, reports: pendingReportCount };
  const infoCounts: Partial<Record<AdminTab, number>> = { members: members.length };

  // เมนูเป็นปุ่มแคปซูล: อันที่เลือก = ไล่สีแบรนด์ + แสงเรือง (แบบเมนูข้างของ AppShell) · คำอธิบายเมนูอยู่ใน title ตอนชี้
  function renderNavButton(item: NavItem, compact = false) {
    const active = activeTab === item.id;
    const urgent = urgentCounts[item.id] ?? 0;
    const info = infoCounts[item.id];
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => goTo(item.id)}
        aria-current={active ? 'page' : undefined}
        title={item.description}
        className={cx(
          'cursor-pointer text-sm font-medium transition-[background-color,color,box-shadow] duration-200',
          compact
            ? 'inline-flex min-h-10 shrink-0 snap-start items-center gap-1.5 whitespace-nowrap rounded-full border px-4'
            : 'flex min-h-10 w-full items-center gap-3 rounded-full px-3.5 py-2 text-left',
          active
            ? cx('bg-brand text-on-primary shadow-glow-sm', compact && 'border-transparent')
            : cx('text-fg-muted hover:bg-surface-2 hover:text-fg', compact && 'border-line bg-surface'),
        )}
      >
        <item.icon className="h-4 w-4 shrink-0" aria-hidden />
        <span className={compact ? '' : 'min-w-0 flex-1 leading-snug'}>{item.label}</span>
        {urgent > 0 ? (
          <span
            className={cx(
              'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums',
              // บนแคปซูลไล่สี ป้ายแดงจะกลืน — ใช้ป้ายขาวตัวม่วงแทน
              active ? 'bg-on-primary text-primary' : 'bg-danger text-white',
            )}
          >
            {urgent}
          </span>
        ) : info !== undefined && hasLoadedStats && !compact ? (
          <span className="text-xs tabular-nums">{info}</span>
        ) : null}
      </button>
    );
  }

  return (
    <div ref={rootRef} className="animate-slide-up space-y-5 scroll-mt-4">
      <PageHeader
        title="จัดการระบบ"
        icon={Settings}
        tone="brand"
        actions={
          <button
            type="button"
            onClick={() => loadAdminData(true)}
            disabled={loading}
            className={buttonClass('secondary', 'md', 'shrink-0 cursor-pointer')}
          >
            <RefreshCw className={cx('h-4 w-4', loading && 'animate-spin')} aria-hidden />
            รีเฟรชข้อมูล
          </button>
        }
      />

      {/* เมนูมือถือ/แท็บเล็ต: แถบเลื่อนแนวนอน (เว้นขอบล่างให้แสงเรืองของปุ่มที่เลือกไม่โดนตัด) */}
      <nav className="-mx-3.5 flex snap-x gap-2 overflow-x-auto px-3.5 pb-3 pt-1 sm:-mx-6 sm:px-6 lg:hidden" aria-label="เมนูผู้ดูแลระบบ">
        {ALL_NAV_ITEMS.map((item) => renderNavButton(item, true))}
      </nav>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start">
        {/* เมนูจอใหญ่: การ์ดลอยด้านซ้าย แบ่งกลุ่ม ติดอยู่กับที่ตอนเลื่อน */}
        <nav className={cx(cardClass, 'hidden p-3 lg:sticky lg:top-4 lg:block')} aria-label="เมนูผู้ดูแลระบบ">
          {NAV_GROUPS.map((group, gi) => (
            <div key={group.title} className={gi > 0 ? 'mt-3 border-t border-line pt-3' : ''}>
              <p className="mb-1.5 px-3.5 text-xs font-medium text-fg-subtle">{group.title}</p>
              <div className="space-y-1">
                {group.items.map((item) => renderNavButton(item))}
              </div>
            </div>
          ))}
        </nav>

        <div className="min-w-0 space-y-5">
          {activeTab === 'home' && (
            <AdminHome
              loaded={hasLoadedStats}
              stats={stats}
              pendingUsers={pendingUsers}
              pendingDualRoleCount={pendingDualRoles.length}
              pendingReportCount={pendingReportCount}
              totalPendingActions={totalPendingActions}
              hofCampaign={hofCampaign}
              memberCount={members.length}
              onNavigate={goTo}
            />
          )}

          {activeTab === 'stats' && <AdminStats onNavigate={goTo} />}

          {activeTab === 'keywords' && <KeywordFilterManager />}

          {activeTab === 'reports' && <ContentReportQueue onCountChange={handleReportCount} />}

          {activeTab === 'members' && (
            <MemberList
              members={members}
              onDelete={handleDeleteMember}
              onChangeStudentStatus={handleChangeStudentStatus}
              onToggleGenerationLeader={handleToggleGenerationLeader}
              onRevokeDualRole={handleRevokeDualRole}
            />
          )}

          {activeTab === 'hof' && <HofCampaignManager />}

          {activeTab === 'stickers' && <StickerManager />}

          {activeTab === 'widgets' && <WallWidgetManager />}

          {activeTab === 'roster' && <RosterImport />}

          {activeTab === 'points' && <PointCampaigns />}

          {activeTab === 'audit' && <AuditLog />}

          {activeTab === 'users' && (
            <>
              <VerificationQueue
                users={pendingUsers}
                loaded={hasLoadedStats}
                actionLoadingId={actionLoadingId}
                onDecide={handleUserVerification}
              />
              <DualRoleQueue
                requests={pendingDualRoles}
                loaded={hasLoadedStats}
                actionLoadingId={dualRoleLoadingId}
                onDecide={handleDualRoleDecision}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── หน้าแรก ───────────────────────── */

function AdminHome({
  loaded,
  stats,
  pendingUsers,
  pendingDualRoleCount,
  pendingReportCount,
  totalPendingActions,
  hofCampaign,
  memberCount,
  onNavigate,
}: {
  loaded: boolean;
  stats: any;
  pendingUsers: any[];
  pendingDualRoleCount: number;
  pendingReportCount: number;
  totalPendingActions: number;
  hofCampaign: { id: number; status: 'open' | 'closed'; title: string } | null;
  memberCount: number;
  onNavigate: (tab: AdminTab) => void;
}) {
  const tiles: { label: string; value: number; icon: LucideIcon; tone: TileTone; tab?: AdminTab }[] = [
    { label: 'ศิษย์เก่าที่อนุมัติแล้ว', value: stats.totalAlumni, icon: GraduationCap, tone: 'emerald', tab: 'members' },
    { label: 'รุ่นทั้งหมด', value: stats.totalGenerations, icon: Star, tone: 'blue', tab: 'stats' },
    // นับเฉพาะผู้เข้าชิงของแคมเปญล่าสุด (ไม่ใช่ผู้ชนะ)
    { label: 'ผู้เข้าชิง HOF รอบนี้', value: stats.outstandingAlumni, icon: Sparkles, tone: 'amber', tab: 'hof' },
    { label: 'บัญชีสมาชิกทั้งหมด', value: memberCount, icon: Users, tone: 'brand', tab: 'members' },
  ];

  const applicantHint =
    pendingUsers.length > 0
      ? pendingUsers.slice(0, 3).map((u) => u.name).join(', ') + (pendingUsers.length > 3 ? ' และคนอื่นๆ' : '')
      : pendingDualRoleCount > 0
        ? ''
        : 'ไม่มีผู้สมัครค้าง';
  const tasks = [
    {
      tab: 'users' as const,
      icon: UserCheck,
      count: pendingUsers.length + pendingDualRoleCount,
      title: 'สมาชิกรออนุมัติ',
      hint: [applicantHint, pendingDualRoleCount > 0 ? `คำขอยืนยันบทบาทที่สอง ${pendingDualRoleCount} รายการ` : '']
        .filter(Boolean)
        .join(' · '),
    },
    {
      tab: 'reports' as const,
      icon: Flag,
      count: pendingReportCount,
      title: 'รายงานเนื้อหารอตรวจ',
      hint: pendingReportCount > 0 ? 'สมาชิกแจ้งว่ามีเนื้อหาไม่เหมาะสม' : 'ไม่มีรายงานค้าง',
    },
  ];

  const shortcuts: { tab: AdminTab; icon: LucideIcon; tone: TileTone; title: string; desc: string }[] = [
    { tab: 'hof', icon: Vote, tone: 'amber', title: 'HOF ศิษย์เก่าดีเด่น', desc: 'รอบโหวตและประกาศผล' },
    { tab: 'members', icon: Users, tone: 'blue', title: 'รายชื่อสมาชิก', desc: `${memberCount} บัญชีในระบบ` },
    { tab: 'stats', icon: BarChart3, tone: 'cyan', title: 'สถิติระบบ', desc: 'กราฟและตัวเลขภาพรวม' },
    { tab: 'widgets', icon: Sparkles, tone: 'pink', title: 'วิดเจ็ตหน้าวอลล์', desc: 'จัดกล่องข้อมูลข้างวอลล์' },
    { tab: 'keywords', icon: ShieldBan, tone: 'rose', title: 'กรองคำไม่เหมาะสม', desc: 'เพิ่ม/ลบคำต้องห้าม' },
    { tab: 'audit', icon: History, tone: 'brand', title: 'ประวัติการดำเนินการ', desc: 'ตรวจย้อนหลังว่าใครทำอะไร' },
  ];

  // ระหว่างโหลดยังไม่รู้ว่ามีงานค้างไหม — ใช้ไอคอนกลางๆ ไม่ขึ้นเครื่องหมายเรียบร้อยก่อนเวลา
  const summaryIcon = !loaded ? RefreshCw : totalPendingActions > 0 ? AlertTriangle : CheckCircle2;
  const summaryTone: TileTone = !loaded ? 'brand' : totalPendingActions > 0 ? 'amber' : 'emerald';

  return (
    <div className="space-y-5">
      {/* สรุปงานค้าง — ตอบคำถามแรกของแอดมิน "วันนี้ต้องทำอะไร" */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-3 p-4 sm:p-5">
          <IconTile icon={summaryIcon} tone={summaryTone} size="lg" />
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-fg">
              {!loaded ? 'กำลังตรวจงานค้าง…' : totalPendingActions > 0 ? `มีงานรอคุณ ${totalPendingActions} รายการ` : 'ไม่มีงานค้าง เรียบร้อยดี'}
            </h2>
            <p className="text-sm text-fg-muted">
              {totalPendingActions > 0 ? 'กดที่รายการเพื่อไปจัดการได้ทันที' : 'ผู้สมัครและรายงานเนื้อหาถูกจัดการครบแล้ว'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-line border-t border-line sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          {tasks.map((t) => (
            <button
              key={t.tab}
              onClick={() => onNavigate(t.tab)}
              className="group flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2 cursor-pointer sm:px-5"
            >
              <span
                className={cx(
                  'inline-flex h-10 min-w-10 items-center justify-center rounded-full px-2 text-base font-semibold tabular-nums',
                  t.count > 0 ? 'bg-danger text-white' : 'bg-surface-2 text-fg-muted',
                )}
              >
                {loaded ? t.count : '…'}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm font-medium text-fg">
                  <t.icon className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden /> {t.title}
                </span>
                <span className="mt-0.5 line-clamp-2 text-xs text-fg-muted">{t.hint}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-fg-muted group-hover:text-fg" aria-hidden />
            </button>
          ))}
        </div>
      </Card>

      {/* ตัวเลขหลัก — กดเพื่อไปเมนูที่เกี่ยวข้อง (รูปแบบเดียวกับวิดเจ็ตสถิติหน้าฟีด) */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {tiles.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => item.tab && onNavigate(item.tab)}
            // จัดกึ่งกลางแบบเดียวกับการ์ดสถิติหน้าวอลล์ (เจ้าของเว็บขอ 28 ธ.ค. 2569)
            className={cx(cardClass, cardInteractiveClass, 'flex cursor-pointer flex-col items-center p-4 text-center')}
          >
            <IconTile icon={item.icon} tone={item.tone} size="sm" />
            {loaded ? (
              <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                <span className="text-gradient">{item.value ?? 0}</span>
              </p>
            ) : (
              <div className="mt-3 h-6 w-16 animate-pulse rounded-full bg-line" />
            )}
            <p className="mt-1.5 text-sm leading-snug text-fg-muted">{item.label}</p>
          </button>
        ))}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* ทางลัด */}
        <Card className="p-4 sm:p-5">
          <SectionHeader as="h2" title="ทางลัด" icon={Zap} />
          <div className="mt-3 grid grid-cols-1 gap-1 sm:grid-cols-2 2xl:grid-cols-3">
            {shortcuts.map((s) => (
              <button
                key={s.tab}
                type="button"
                onClick={() => onNavigate(s.tab)}
                className="group flex items-center gap-3 rounded-control p-2 text-left transition-colors hover:bg-surface-2 cursor-pointer"
              >
                <IconTile icon={s.icon} tone={s.tone} size="md" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-fg">{s.title}</span>
                  <span className="block text-xs text-fg-muted">{s.desc}</span>
                </span>
              </button>
            ))}
          </div>
        </Card>

        {/* สถานะ HOF — ไม่ซ้อนกล่องในการ์ด */}
        <Card className="flex flex-col p-4 sm:p-5">
          <SectionHeader
            as="h2"
            title="HOF ศิษย์เก่าดีเด่น"
            icon={Trophy}
            tone="amber"
            action={
              hofCampaign && (
                <Badge tone={hofCampaign.status === 'open' ? 'success' : 'neutral'} className="shrink-0">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
                  {hofCampaign.status === 'open' ? 'เปิดโหวตอยู่' : 'ปิดโหวตแล้ว'}
                </Badge>
              )
            }
          />
          <div className="mt-4 flex flex-1 items-start gap-3">
            <Vote className="mt-0.5 h-5 w-5 shrink-0 text-fg-muted" aria-hidden />
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-semibold text-fg">{hofCampaign?.title ?? 'ยังไม่มีรอบโหวต'}</p>
              <p className="text-sm text-fg-muted">
                {loaded ? (
                  <>
                    ผู้เข้าชิง{' '}
                    <span className="text-lg font-bold tabular-nums">
                      <span className="text-gradient">{stats.outstandingAlumni ?? 0}</span>
                    </span>{' '}
                    คน
                  </>
                ) : (
                  'กำลังโหลด…'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('hof')}
            className={buttonClass('secondary', 'md', 'mt-4 cursor-pointer')}
          >
            จัดการรอบโหวต <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </Card>
      </div>
    </div>
  );
}

/* ───────────────────────── คิวอนุมัติสมาชิก ───────────────────────── */

// คอลัมน์ตารางคิวอนุมัติ — ใช้ร่วมกันระหว่างหัวคอลัมน์กับแต่ละแถวให้ตรงกัน
// วัดจากความกว้างการ์ด (container query @4xl = 56rem) ไม่ใช่ความกว้างจอ: จอ lg–xl มีเมนูสองชั้นจนการ์ดแคบกว่าตาราง
// (เดิมใช้ lg: ทำให้คอลัมน์ปุ่มอนุมัติ/ปฏิเสธล้นออกนอกการ์ดบนจอโน้ตบุ๊ก) — การ์ดแคบกว่านี้แต่ละแถวเรียงเป็นการ์ดแทน
const QUEUE_COLS = '@4xl:grid-cols-[minmax(11rem,1.3fr)_minmax(10rem,1fr)_minmax(7rem,1fr)_minmax(4.5rem,0.7fr)_11rem]';

function VerificationQueue({
  users,
  loaded,
  actionLoadingId,
  onDecide,
}: {
  users: any[];
  loaded: boolean;
  actionLoadingId: number | null;
  onDecide: (user: any, decision: 'approved' | 'rejected') => void;
}) {
  return (
    <Card className="@container overflow-hidden">
      <div className="space-y-1 p-4 sm:p-5">
        <SectionHeader
          as="h2"
          title="ผู้สมัครรอตรวจสอบ"
          icon={UserCheck}
          tone="blue"
          action={
            <Badge tone="primary" className="shrink-0 tabular-nums">
              {users.length} คน
            </Badge>
          }
        />
        <p className="pl-[42px] text-sm text-fg-muted">เรียงจากคนที่สมัครก่อน · ตรวจรหัสนักศึกษาและรุ่นให้ตรงก่อนอนุมัติ</p>
      </div>

      {!loaded ? (
        <div className="space-y-3 px-4 pb-4 sm:px-5 sm:pb-5">
          {[1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-control bg-line" />
          ))}
        </div>
      ) : users.length === 0 ? (
        // ว่าง = ข่าวดี: ไอคอนเรียบร้อย ไม่ต้องมีกล่องซ้อนในการ์ด
        <div className="flex flex-col items-center gap-2 border-t border-line px-6 py-12 text-center">
          <IconTile icon={CheckCircle2} tone="emerald" size="lg" />
          <p className="mt-1 text-sm font-medium text-fg">ไม่มีผู้สมัครรออนุมัติ</p>
          <p className="text-xs text-fg-muted">ผู้สมัครใหม่จะมาแสดงที่นี่โดยอัตโนมัติ</p>
        </div>
      ) : (
        <div className="border-t border-line">
          {/* หัวคอลัมน์ (การ์ดกว้าง) — การ์ดแคบแต่ละแถวเรียงเป็นการ์ดแทน */}
          <div className={`hidden ${QUEUE_COLS} gap-3 border-b border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg-muted sm:px-5 @4xl:grid`}>
            <span>ผู้สมัคร</span>
            <span>สถานะ · รายชื่อทางการ</span>
            <span>รหัส · รุ่น · จังหวัด</span>
            <span>สมัครเมื่อ</span>
            <span className="text-right">ตัดสินใจ</span>
          </div>
          <ul className="divide-y divide-line">
            {users.map((u) => {
              const status = u.studentStatus || u.student_status;
              const busy = actionLoadingId === u.id;
              // ป้ายรายชื่อทางการมีเสมอทุกแถว ให้ทุกแถวสูงเท่ากันและป้ายเรียงตรงกัน
              // อยู่ในรายชื่อ → ป้ายบอกผลเทียบชื่อ (roster-name.ts) · ไม่ตรง = แค่เตือน คนเปลี่ยนชื่อได้ แอดมินตัดสินเอง
              const rosterStatusLine = `สถานะในรายชื่อ: ${u.rosterStatusText ?? 'กำลังเรียน'}`;
              const officialLine = u.rosterName ? `ชื่อในรายชื่อทางการ: ${u.rosterName}\n` : '';
              const nameBadge: Record<string, { text: string; tone: BadgeTone; hint: string }> = {
                match: { text: 'ชื่อตรงรายชื่อ', tone: 'success', hint: '' },
                surname_diff: {
                  text: 'นามสกุลต่างจากรายชื่อ',
                  tone: 'warning',
                  hint: 'ชื่อตรงแต่นามสกุลต่าง — อาจเปลี่ยนนามสกุล (เช่น หลังแต่งงาน)\n',
                },
                first_diff: {
                  text: 'ชื่อต่างจากรายชื่อ',
                  tone: 'warning',
                  hint: 'นามสกุลตรงแต่ชื่อต่าง — อาจเปลี่ยนชื่อ\n',
                },
                mismatch: {
                  text: 'ชื่อไม่ตรงรายชื่อ',
                  tone: 'danger',
                  hint: 'ชื่อและนามสกุลไม่ตรงกับรหัสนี้ — ตรวจสอบก่อนอนุมัติ\n',
                },
              };
              const matched = u.inRoster && u.rosterNameMatch ? nameBadge[u.rosterNameMatch] : null;
              const roster: { text: string; tone: BadgeTone; title: string } = matched
                ? { text: matched.text, tone: matched.tone, title: `${matched.hint}${officialLine}${rosterStatusLine}` }
                : u.inRoster
                ? {
                    text: 'อยู่ในรายชื่อทางการ',
                    tone: 'success',
                    // รายชื่อนำเข้าก่อนเริ่มเก็บชื่อ (หรืออ่านชื่อจาก PDF ไม่ได้) → เทียบชื่อไม่ได้
                    title: `${rosterStatusLine}\nยังไม่มีชื่อในรายชื่อ — นำเข้า PDF ปีนี้ใหม่เพื่อเทียบชื่อ`,
                  }
                : u.rosterNotFound
                  ? {
                      text: 'ไม่พบในรายชื่อทางการ',
                      tone: 'danger',
                      title: 'ปีเข้าของรุ่นนี้นำเข้ารายชื่อแล้ว แต่ไม่พบรหัสนี้ — ตรวจให้แน่ใจว่าเป็นนักศึกษาสาขานี้จริง',
                    }
                  : {
                      text: 'ยังไม่มีรายชื่อปีนี้',
                      tone: 'neutral',
                      title: 'ยังไม่ได้นำเข้ารายชื่อทางการของปีเข้านี้ (เมนู "นำเข้ารายชื่อนักศึกษา")',
                    };
              const genProvince = [u.generation ?? 'ยังไม่ระบุรุ่น', u.province].filter(Boolean).join(' · ');
              return (
                <li
                  key={u.id}
                  className={`grid grid-cols-1 gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-surface-2 sm:px-5 @4xl:items-center ${QUEUE_COLS}`}
                >
                  {/* ผู้สมัคร: ชื่อ + อีเมล */}
                  <div className="flex min-w-0 items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={sizedSrc(u.avatarUrl, 40) || DEFAULT_AVATAR} width={40} height={40} loading="lazy" decoding="async"
                      alt=""
                      className="h-10 w-10 shrink-0 rounded-full bg-surface-2 object-cover"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-fg">{u.name}</p>
                      <p className="truncate text-xs text-fg-muted" title={u.email}>{u.email}</p>
                      {/* ชื่อไม่ตรงรายชื่อ → โชว์ชื่อทางการให้เห็นเลยโดยไม่ต้องชี้ (จอมือถือไม่มี tooltip) */}
                      {u.rosterName && u.rosterNameMatch && u.rosterNameMatch !== 'match' && (
                        <p className="text-xs font-medium text-warning-fg" title={u.rosterName}>
                          ทางการ: {u.rosterName}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* สถานะ + รายชื่อทางการ: ป้ายกว้างเท่ากัน ซ้อน 2 บรรทัด */}
                  <div className="flex flex-wrap gap-1 pl-[52px] @4xl:flex-col @4xl:flex-nowrap @4xl:pl-0">
                    <Badge className="whitespace-nowrap @4xl:w-40">
                      {status === 'alumni' ? 'ศิษย์เก่า' : 'นักศึกษาปัจจุบัน'}
                    </Badge>
                    <Badge tone={roster.tone} title={roster.title} className="whitespace-nowrap @4xl:w-40">
                      {/* ไอคอนคู่สี (ไม่สื่อด้วยสีอย่างเดียว) แทนสัญลักษณ์ติ๊ก/เตือนที่เคยพิมพ์ในข้อความ */}
                      {roster.tone === 'success' ? (
                        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden />
                      ) : roster.tone !== 'neutral' ? (
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
                      ) : null}
                      {roster.text}
                    </Badge>
                  </div>

                  {/* รหัส / รุ่น · จังหวัด */}
                  <div className="flex min-w-0 items-center gap-1.5 pl-[52px] text-sm @4xl:block @4xl:pl-0">
                    <GraduationCap className="h-3.5 w-3.5 shrink-0 text-fg-muted @4xl:hidden" aria-hidden />
                    <p className="font-medium tabular-nums text-fg">{u.studentId || u.student_id || 'ไม่ระบุรหัส'}</p>
                    <p className="truncate text-fg-muted @4xl:text-xs" title={genProvince}>
                      <span className="@4xl:hidden">· </span>
                      {genProvince}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 whitespace-nowrap pl-[52px] text-sm text-fg-muted @4xl:pl-0">
                    <CalendarDays className="h-3.5 w-3.5 shrink-0 @4xl:hidden" aria-hidden />
                    <span className="@4xl:hidden">สมัครเมื่อ</span> {formatThaiDate(u.createdAt || u.created_at)}
                  </div>

                  <div className="flex gap-1.5 pl-[52px] @4xl:justify-end @4xl:pl-0">
                    <button
                      disabled={busy}
                      onClick={() => onDecide(u, 'approved')}
                      className={buttonClass('primary', 'sm', 'whitespace-nowrap cursor-pointer')}
                    >
                      {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />} อนุมัติ
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => onDecide(u, 'rejected')}
                      className={buttonClass('danger', 'sm', 'whitespace-nowrap cursor-pointer')}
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
