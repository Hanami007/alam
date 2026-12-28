'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { sizedSrc } from '@/lib/image-src';
import {
  Flag,
  CheckCircle2,
  ShieldCheck,
  ShieldBan,
  Star,
  Users,
  Vote,
  XCircle,
  RefreshCw,
  Sparkles,
  Megaphone,
  UserCheck,
  PartyPopper,
  AlertTriangle,
  ArrowRight,
  History,
  BarChart3,
  LayoutDashboard,
  CalendarDays,
  GraduationCap,
  ChevronRight,
  Smile,
  FileUp,
  Gift,
  type LucideIcon,
} from 'lucide-react';
import { AdminAnnouncementForm } from './admin-announcement-form';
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
import { staffBadge } from '@/lib/member-roles';

type AdminTab =
  | 'home'
  | 'stats'
  | 'announcement'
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
      { id: 'announcement', label: 'สร้างประกาศ', description: 'ประกาศทางการจากผู้ดูแลระบบลงวอลล์', icon: Megaphone },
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
  const activeItem = ALL_NAV_ITEMS.find((i) => i.id === activeTab) ?? ALL_NAV_ITEMS[0];

  function renderNavButton(item: NavItem, compact = false) {
    const active = activeTab === item.id;
    const urgent = urgentCounts[item.id] ?? 0;
    const info = infoCounts[item.id];
    return (
      <button
        key={item.id}
        onClick={() => goTo(item.id)}
        aria-current={active ? 'page' : undefined}
        className={
          compact
            ? `inline-flex shrink-0 snap-start items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                active ? 'bg-indigo-600 text-white shadow-md' : 'bg-white text-slate-600 border border-slate-200'
              }`
            : `group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-[13px] font-bold transition-all cursor-pointer ${
                active ? 'bg-indigo-600 text-white shadow-md shadow-indigo-200' : 'text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
              }`
        }
      >
        <item.icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : compact ? '' : 'text-slate-400 group-hover:text-indigo-500'}`} />
        <span className={compact ? '' : 'flex-1 truncate'}>{item.label}</span>
        {urgent > 0 ? (
          <span
            className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold ${
              active ? 'bg-white text-indigo-700' : 'bg-rose-500 text-white'
            }`}
          >
            {urgent}
          </span>
        ) : info !== undefined && hasLoadedStats && !compact ? (
          <span className={`text-[11px] font-semibold tabular-nums ${active ? 'text-indigo-100' : 'text-slate-400'}`}>{info}</span>
        ) : null}
      </button>
    );
  }

  return (
    <div ref={rootRef} className="animate-slide-up space-y-5 scroll-mt-4">
      {/* หัวหน้า: ชื่อเมนูปัจจุบัน + คำอธิบาย บอกให้รู้ว่าอยู่ตรงไหนโดยไม่ต้องมองเมนู */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-bold text-indigo-600">
            <ShieldCheck className="h-3.5 w-3.5" /> ผู้ดูแลระบบ
            <ChevronRight className="h-3 w-3 text-slate-300" />
            <span className="text-slate-500">{activeItem.label}</span>
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {activeTab === 'home' ? 'ศูนย์จัดการระบบ' : activeItem.label}
          </h1>
          <p className="mt-1 text-sm text-slate-500">{activeItem.description}</p>
        </div>
        <button
          onClick={() => loadAdminData(true)}
          disabled={loading}
          className="inline-flex shrink-0 items-center gap-2 self-start rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-xs transition-all hover:bg-slate-50 disabled:opacity-50 cursor-pointer sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 text-indigo-600 ${loading ? 'animate-spin' : ''}`} />
          รีเฟรชข้อมูล
        </button>
      </header>

      {/* เมนูมือถือ/แท็บเล็ต: แถบเลื่อนแนวนอน */}
      <nav className="-mx-3.5 flex snap-x gap-2 overflow-x-auto px-3.5 pb-1 sm:-mx-6 sm:px-6 lg:hidden" aria-label="เมนูผู้ดูแลระบบ">
        {ALL_NAV_ITEMS.map((item) => renderNavButton(item, true))}
      </nav>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start">
        {/* เมนูจอใหญ่: แถบด้านซ้าย แบ่งกลุ่ม ติดอยู่กับที่ตอนเลื่อน */}
        <nav
          className="hidden rounded-[28px] border border-slate-200/80 bg-white p-3 shadow-xs lg:sticky lg:top-4 lg:block"
          aria-label="เมนูผู้ดูแลระบบ"
        >
          {NAV_GROUPS.map((group, gi) => (
            <div key={group.title} className={gi > 0 ? 'mt-3 border-t border-slate-100 pt-3' : ''}>
              <p className="mb-1 px-3 text-[11px] font-extrabold text-slate-400">{group.title}</p>
              <div className="space-y-0.5">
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

          {activeTab === 'announcement' && (
<AdminAnnouncementForm onSuccess={() => loadAdminData()} />
          )}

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
  const tiles: { label: string; value: number; icon: LucideIcon; color: string; tab?: AdminTab }[] = [
    { label: 'ศิษย์เก่าที่อนุมัติแล้ว', value: stats.totalAlumni, icon: GraduationCap, color: 'text-indigo-600 bg-indigo-50', tab: 'members' },
    { label: 'รุ่นทั้งหมด', value: stats.totalGenerations, icon: Star, color: 'text-amber-600 bg-amber-50', tab: 'stats' },
    // นับเฉพาะผู้เข้าชิงของแคมเปญล่าสุด (ไม่ใช่ผู้ชนะ)
    { label: 'ผู้เข้าชิง HOF รอบนี้', value: stats.outstandingAlumni, icon: Sparkles, color: 'text-purple-600 bg-purple-50', tab: 'hof' },
    { label: 'บัญชีสมาชิกทั้งหมด', value: memberCount, icon: Users, color: 'text-sky-600 bg-sky-50', tab: 'members' },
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

  const shortcuts: { tab: AdminTab; icon: LucideIcon; title: string; desc: string }[] = [
    { tab: 'announcement', icon: Megaphone, title: 'สร้างประกาศ', desc: 'ส่งข่าวถึงสมาชิกทุกคน' },
    { tab: 'members', icon: Users, title: 'รายชื่อสมาชิก', desc: `${memberCount} บัญชีในระบบ` },
    { tab: 'stats', icon: BarChart3, title: 'สถิติระบบ', desc: 'กราฟและตัวเลขภาพรวม' },
    { tab: 'widgets', icon: Sparkles, title: 'วิดเจ็ตหน้าวอลล์', desc: 'จัดกล่องข้อมูลข้างวอลล์' },
    { tab: 'keywords', icon: ShieldBan, title: 'กรองคำไม่เหมาะสม', desc: 'เพิ่ม/ลบคำต้องห้าม' },
    { tab: 'audit', icon: History, title: 'ประวัติการดำเนินการ', desc: 'ตรวจย้อนหลังว่าใครทำอะไร' },
  ];

  return (
    <div className="space-y-5">
      {/* สรุปงานค้าง — ตอบคำถามแรกของแอดมิน "วันนี้ต้องทำอะไร" */}
      <section
        className={`rounded-[28px] border p-5 sm:p-6 ${
          !loaded
            ? 'border-slate-200/80 bg-white'
            : totalPendingActions > 0
              ? 'border-amber-200 bg-gradient-to-br from-amber-50 via-orange-50 to-white'
              : 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-white'
        }`}
      >
        <div className="flex items-center gap-3.5">
          <div
            className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              totalPendingActions > 0 ? 'bg-amber-100 text-amber-600' : 'bg-emerald-100 text-emerald-600'
            }`}
          >
            {totalPendingActions > 0 ? <AlertTriangle className="h-6 w-6" /> : <PartyPopper className="h-6 w-6" />}
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              {!loaded ? 'กำลังตรวจงานค้าง…' : totalPendingActions > 0 ? `มีงานรอคุณ ${totalPendingActions} รายการ` : 'ไม่มีงานค้าง เรียบร้อยดี'}
            </h2>
            <p className="text-xs text-slate-500">
              {totalPendingActions > 0 ? 'กดที่รายการเพื่อไปจัดการได้ทันที' : 'ผู้สมัครและรายงานเนื้อหาถูกจัดการครบแล้ว'}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {tasks.map((t) => (
            <button
              key={t.tab}
              onClick={() => onNavigate(t.tab)}
              className="group flex items-center gap-3 rounded-2xl border border-white bg-white/80 p-3.5 text-left shadow-xs transition-all hover:border-indigo-200 hover:bg-white cursor-pointer"
            >
              <span
                className={`inline-flex h-10 min-w-10 items-center justify-center rounded-xl px-2 text-base font-extrabold tabular-nums ${
                  t.count > 0 ? 'bg-rose-500 text-white' : 'bg-slate-100 text-slate-400'
                }`}
              >
                {loaded ? t.count : '…'}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
                  <t.icon className="h-4 w-4 text-slate-400" /> {t.title}
                </span>
                <span className="mt-0.5 block truncate text-xs text-slate-500">{t.hint}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-500" />
            </button>
          ))}
        </div>
      </section>

      {/* ตัวเลขหลัก — กดเพื่อไปเมนูที่เกี่ยวข้อง */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {tiles.map((item) => (
          <button
            key={item.label}
            onClick={() => item.tab && onNavigate(item.tab)}
            className="rounded-3xl border border-slate-200/80 bg-white p-4 text-left shadow-xs transition-all hover:border-indigo-200 hover:shadow-md active:scale-[0.98] cursor-pointer sm:p-5"
          >
            <div className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl ${item.color}`}>
              <item.icon className="h-5 w-5" />
            </div>
            <p className="mt-3 text-[11px] font-semibold leading-snug text-slate-500 sm:text-xs">{item.label}</p>
            {loaded ? (
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-slate-900 sm:text-3xl">{item.value ?? 0}</p>
            ) : (
              <div className="mt-2 h-7 w-16 animate-pulse rounded-lg bg-slate-100" />
            )}
          </button>
        ))}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* ทางลัด */}
        <section className="rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <h2 className="text-sm font-extrabold text-slate-800">ทางลัด</h2>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
            {shortcuts.map((s) => (
              <button
                key={s.tab}
                onClick={() => onNavigate(s.tab)}
                className="group flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/60 p-3 text-left transition-all hover:border-indigo-200 hover:bg-indigo-50/50 cursor-pointer"
              >
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-xs">
                  <s.icon className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-bold text-slate-800">{s.title}</span>
                  <span className="block truncate text-[11px] text-slate-500">{s.desc}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* สถานะ HOF */}
        <section className="flex flex-col rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-800">HOF ศิษย์เก่าดีเด่น</h2>
            {hofCampaign && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  hofCampaign.status === 'open' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${hofCampaign.status === 'open' ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                {hofCampaign.status === 'open' ? 'เปิดโหวตอยู่' : 'ปิดโหวตแล้ว'}
              </span>
            )}
          </div>
          <div className="mt-3 flex flex-1 items-center gap-3.5 rounded-2xl bg-gradient-to-br from-amber-50 to-purple-50 p-4">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-amber-500 shadow-xs">
              <Vote className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-800">{hofCampaign?.title ?? 'ยังไม่มีรอบโหวต'}</p>
              <p className="text-xs text-slate-500">
                {loaded ? `ผู้เข้าชิง ${stats.outstandingAlumni ?? 0} คน` : 'กำลังโหลด…'}
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('hof')}
            className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-slate-800 cursor-pointer"
          >
            จัดการรอบโหวต <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      </div>
    </div>
  );
}

/* ───────────────────────── คิวอนุมัติสมาชิก ───────────────────────── */

// คอลัมน์ตารางคิวอนุมัติ (จอกว้าง) — ใช้ร่วมกันระหว่างหัวคอลัมน์กับแต่ละแถวให้ตรงกัน
const QUEUE_COLS = 'lg:grid-cols-[minmax(11rem,1.3fr)_minmax(8.75rem,1fr)_minmax(7rem,1fr)_minmax(4.5rem,0.7fr)_9.25rem]';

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
    <section className="space-y-4 rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">ผู้สมัครรอตรวจสอบ</h2>
          <p className="text-xs text-slate-500">เรียงจากคนที่สมัครก่อน · ตรวจรหัสนักศึกษาและรุ่นให้ตรงก่อนอนุมัติ</p>
        </div>
        <span className="shrink-0 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-600">
          {users.length} คน
        </span>
      </div>

      {!loaded ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : users.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-slate-50 px-6 py-12 text-center">
          <PartyPopper className="h-8 w-8 text-emerald-500" />
          <p className="text-sm font-bold text-slate-700">ไม่มีผู้สมัครรออนุมัติ</p>
          <p className="text-xs text-slate-400">ผู้สมัครใหม่จะมาแสดงที่นี่โดยอัตโนมัติ</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200">
          {/* หัวคอลัมน์ (จอกว้าง) — จอแคบแต่ละแถวเรียงเป็นการ์ดแทน */}
          <div className={`hidden ${QUEUE_COLS} gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2 text-[11px] font-bold text-slate-500 lg:grid`}>
            <span>ผู้สมัคร</span>
            <span>สถานะ · รายชื่อทางการ</span>
            <span>รหัส · รุ่น · จังหวัด</span>
            <span>สมัครเมื่อ</span>
            <span className="text-right">ตัดสินใจ</span>
          </div>
          <ul className="divide-y divide-slate-100">
            {users.map((u) => {
              const status = u.studentStatus || u.student_status;
              const busy = actionLoadingId === u.id;
              // ป้ายรายชื่อทางการมีเสมอทุกแถว ให้ทุกแถวสูงเท่ากันและป้ายเรียงตรงกัน
              // อยู่ในรายชื่อ → ป้ายบอกผลเทียบชื่อ (roster-name.ts) · ไม่ตรง = แค่เตือน คนเปลี่ยนชื่อได้ แอดมินตัดสินเอง
              const rosterStatusLine = `สถานะในรายชื่อ: ${u.rosterStatusText ?? 'กำลังเรียน'}`;
              const officialLine = u.rosterName ? `ชื่อในรายชื่อทางการ: ${u.rosterName}\n` : '';
              const nameBadge: Record<string, { text: string; cls: string; hint: string }> = {
                match: { text: '✓ ชื่อตรงรายชื่อ', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700', hint: '' },
                surname_diff: {
                  text: '⚠ นามสกุลต่างจากรายชื่อ',
                  cls: 'border-amber-200 bg-amber-50 text-amber-800',
                  hint: 'ชื่อตรงแต่นามสกุลต่าง — อาจเปลี่ยนนามสกุล (เช่น หลังแต่งงาน)\n',
                },
                first_diff: {
                  text: '⚠ ชื่อต่างจากรายชื่อ',
                  cls: 'border-amber-200 bg-amber-50 text-amber-800',
                  hint: 'นามสกุลตรงแต่ชื่อต่าง — อาจเปลี่ยนชื่อ\n',
                },
                mismatch: {
                  text: '⚠ ชื่อไม่ตรงรายชื่อ',
                  cls: 'border-orange-300 bg-orange-50 text-orange-700',
                  hint: 'ชื่อและนามสกุลไม่ตรงกับรหัสนี้ — ตรวจสอบก่อนอนุมัติ\n',
                },
              };
              const matched = u.inRoster && u.rosterNameMatch ? nameBadge[u.rosterNameMatch] : null;
              const roster = matched
                ? { text: matched.text, cls: matched.cls, title: `${matched.hint}${officialLine}${rosterStatusLine}` }
                : u.inRoster
                ? {
                    text: '✓ อยู่ในรายชื่อทางการ',
                    cls: 'border-emerald-200 bg-emerald-50 text-emerald-700',
                    // รายชื่อนำเข้าก่อนเริ่มเก็บชื่อ (หรืออ่านชื่อจาก PDF ไม่ได้) → เทียบชื่อไม่ได้
                    title: `${rosterStatusLine}\nยังไม่มีชื่อในรายชื่อ — นำเข้า PDF ปีนี้ใหม่เพื่อเทียบชื่อ`,
                  }
                : u.rosterNotFound
                  ? {
                      text: '⚠ ไม่พบในรายชื่อทางการ',
                      cls: 'border-rose-200 bg-rose-50 text-rose-700',
                      title: 'ปีเข้าของรุ่นนี้นำเข้ารายชื่อแล้ว แต่ไม่พบรหัสนี้ — ตรวจให้แน่ใจว่าเป็นนักศึกษาสาขานี้จริง',
                    }
                  : {
                      text: '– ยังไม่มีรายชื่อปีนี้',
                      cls: 'border-slate-200 bg-white text-slate-400',
                      title: 'ยังไม่ได้นำเข้ารายชื่อทางการของปีเข้านี้ (เมนู "นำเข้ารายชื่อนักศึกษา")',
                    };
              const genProvince = [u.generation ?? 'ยังไม่ระบุรุ่น', u.province].filter(Boolean).join(' · ');
              return (
                <li
                  key={u.id}
                  className={`grid grid-cols-1 gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-slate-50/80 lg:items-center ${QUEUE_COLS}`}
                >
                  {/* ผู้สมัคร: ชื่อ + อีเมล */}
                  <div className="flex min-w-0 items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={sizedSrc(u.avatarUrl, 40) || DEFAULT_AVATAR} width={40} height={40} loading="lazy" decoding="async"
                      alt=""
                      className="h-10 w-10 shrink-0 rounded-xl border border-white object-cover shadow-xs"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">{u.name}</p>
                      <p className="truncate text-[11px] text-slate-400" title={u.email}>{u.email}</p>
                      {/* ชื่อไม่ตรงรายชื่อ → โชว์ชื่อทางการให้เห็นเลยโดยไม่ต้องชี้ (จอมือถือไม่มี tooltip) */}
                      {u.rosterName && u.rosterNameMatch && u.rosterNameMatch !== 'match' && (
                        <p className="truncate text-[11px] font-semibold text-amber-700" title={u.rosterName}>
                          ทางการ: {u.rosterName}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* สถานะ + รายชื่อทางการ: ป้ายกว้างเท่ากัน ซ้อน 2 บรรทัด */}
                  <div className="flex flex-wrap gap-1 pl-[52px] lg:flex-col lg:flex-nowrap lg:pl-0">
                    <span
                      className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold lg:w-[8.75rem] ${
                        status === 'alumni'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-teal-200 bg-teal-50 text-teal-800'
                      }`}
                    >
                      {status === 'alumni' ? 'ศิษย์เก่า' : 'นักศึกษาปัจจุบัน'}
                    </span>
                    <span title={roster.title} className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold lg:w-[8.75rem] ${roster.cls}`}>
                      {roster.text}
                    </span>
                  </div>

                  {/* รหัส / รุ่น · จังหวัด */}
                  <div className="flex min-w-0 items-center gap-1.5 pl-[52px] text-xs lg:block lg:pl-0">
                    <GraduationCap className="h-3.5 w-3.5 shrink-0 text-slate-400 lg:hidden" />
                    <p className="font-semibold tabular-nums text-slate-800">{u.studentId || u.student_id || 'ไม่ระบุรหัส'}</p>
                    <p className="truncate text-slate-500 lg:text-[11px] lg:text-slate-400" title={genProvince}>
                      <span className="lg:hidden">· </span>
                      {genProvince}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 whitespace-nowrap pl-[52px] text-xs text-slate-500 lg:pl-0">
                    <CalendarDays className="h-3.5 w-3.5 shrink-0 text-slate-400 lg:hidden" />
                    <span className="lg:hidden">สมัครเมื่อ</span> {formatThaiDate(u.createdAt || u.created_at)}
                  </div>

                  <div className="flex gap-1.5 pl-[52px] lg:justify-end lg:pl-0">
                    <button
                      disabled={busy}
                      onClick={() => onDecide(u, 'approved')}
                      className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-xs transition-all hover:bg-emerald-700 active:scale-95 disabled:opacity-50 cursor-pointer"
                    >
                      {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} อนุมัติ
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => onDecide(u, 'rejected')}
                      className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-bold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" /> ปฏิเสธ
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
