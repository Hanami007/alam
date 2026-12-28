'use client';

import Link from 'next/link';
import { sizedSrc } from '@/lib/image-src';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Image as ImageIcon,
  MapPin,
  Search,
  Settings,
  Star,
  User,
  LogOut,
  LogIn,
  Shield,
  Award,
  CheckCheck,
  MessageSquare,
  MessageCircle,
  Sparkles,
  BookOpen,
  PartyPopper,
  Coins,
  Smartphone,
} from 'lucide-react';
import { InstallAppDialog } from '@/components/pwa/install-app-dialog';
import { promptInstall, useInstallState } from '@/components/pwa/install-prompt';
import { useState, useRef, useEffect, useCallback } from 'react';
import type { ReactNode } from 'react';
import { ResearchTracker } from './research-tracker';
import { AvatarRequiredGate } from '@/modules/profile/components/avatar-required-gate';
import { getShared } from '@/lib/api-client';
import {
  USER_POINTS_UPDATED_EVENT,
  NOTIFICATION_ADDED_EVENT,
  notifyPointsUpdated,
  notifyNewNotification,
  type AppNotification,
} from '@/lib/events';

// ไอคอน/สีของการแจ้งเตือนแยกตาม type จริงจาก DB (admin_pending, batchmate_pending, user_approved,
// system) รวมถึง type ที่ใช้เฉพาะฝั่ง client สำหรับ event จำลอง (birthday, poll, comment, general)
const NOTIF_ICON_MAP: Record<string, { icon: any; bg: string; color: string }> = {
  birthday: { icon: PartyPopper, bg: 'bg-pink-100', color: 'text-pink-600' },
  poll: { icon: Sparkles, bg: 'bg-purple-100', color: 'text-purple-600' },
  verify: { icon: CheckCheck, bg: 'bg-emerald-500/10', color: 'text-emerald-600' },
  user_approved: { icon: CheckCheck, bg: 'bg-emerald-500/10', color: 'text-emerald-600' },
  admin_pending: { icon: Shield, bg: 'bg-amber-100', color: 'text-amber-600' },
  batchmate_pending: { icon: User, bg: 'bg-indigo-100', color: 'text-indigo-600' },
  system: { icon: Bell, bg: 'bg-slate-100', color: 'text-slate-600' },
  comment: { icon: MessageSquare, bg: 'bg-sky-100', color: 'text-sky-600' },
  comment_reply: { icon: MessageSquare, bg: 'bg-indigo-100', color: 'text-indigo-600' },
  shop_star: { icon: Star, bg: 'bg-amber-100', color: 'text-amber-600' },
  shop_title: { icon: Award, bg: 'bg-purple-100', color: 'text-purple-600' },
  shop_sticker: { icon: PartyPopper, bg: 'bg-pink-100', color: 'text-pink-600' },
  general: { icon: MessageSquare, bg: 'bg-slate-100', color: 'text-slate-600' },
};
const DEFAULT_NOTIF_ICON = NOTIF_ICON_MAP.general;

function formatRelativeTimeTH(dateStr: string): string {
  const then = new Date(dateStr).getTime();
  if (Number.isNaN(then)) return '';
  const diffMin = Math.floor((Date.now() - then) / 60000);
  if (diffMin < 1) return 'เมื่อสักครู่';
  if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} ชั่วโมงที่แล้ว`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return 'เมื่อวานนี้';
  if (diffDay < 7) return `${diffDay} วันที่แล้ว`;
  return new Date(dateStr).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** แปลงแถวจากตาราง notifications (DB จริง) ให้เป็นรูปแบบที่ UI ใช้แสดงผล */
function mapDbNotification(n: any): AppNotification {
  return {
    id: `db_${n.id}`,
    dbId: n.id,
    type: n.type,
    title: n.title,
    description: n.message,
    time: formatRelativeTimeTH(n.created_at),
    unread: !n.is_read,
    link: n.link || undefined,
  };
}

const MAIN_NAV = [
  { href: '/feed', label: 'วอลล์/ฟีด', icon: Sparkles },
  { href: '/hall-of-fame', label: 'ศิษย์เก่าดีเด่น', icon: Star },
  { href: '/map', label: 'แผนที่ศิษย์เก่า', icon: MapPin },
  { href: '/gallery', label: 'คลังภาพเก่า', icon: ImageIcon },
  { href: '/search', label: 'หนังสือรุ่น', icon: BookOpen },
  { href: '/shop', label: 'ละลายแต้ม', icon: Coins },
];

interface NavItem {
  href: string;
  label: string;
  icon: any;
  adminOnly?: boolean;
  /** แอดมินหรือหัวหน้ารุ่น */
  leaderOnly?: boolean;
}

const ACCOUNT_NAV: NavItem[] = [
  { href: '/profile', label: 'โปรไฟล์', icon: User },
  { href: '/member/approvals', label: 'จัดการรุ่น', icon: Shield, leaderOnly: true },
  { href: '/admin', label: 'จัดการระบบ', icon: Settings, adminOnly: true },
];

// มือถือ (< lg): แถบล่าง 7 เมนูตามเดิม (เจ้าของโปรเจกต์เลือกให้คงไว้)
// เมนูจัดการ/ออกจากระบบอยู่ท้ายหน้าโปรไฟล์ของตัวเองแทน (แถบเมนูข้างเปิดบนมือถือไม่ได้)
const MOBILE_TAB_NAV = [
  { href: '/feed', label: 'วอลล์', icon: Sparkles },
  { href: '/search', label: 'หนังสือรุ่น', icon: BookOpen },
  { href: '/shop', label: 'ละลายแต้ม', icon: Coins },
  { href: '/hall-of-fame', label: 'ดีเด่น', icon: Star },
  { href: '/map', label: 'แผนที่', icon: MapPin },
  { href: '/gallery', label: 'ภาพเก่า', icon: ImageIcon },
  { href: '/profile', label: 'โปรไฟล์', icon: User },
];

/** หน้าปัจจุบันอยู่ใต้เมนูนี้ไหม (เช่น /hall-of-fame/results ยังนับเป็นเมนู "ดีเด่น") */
function isActivePath(pathname: string, href: string) {
  // /profile/[id] คือโปรไฟล์ของคนอื่น — ไม่ไฮไลต์แท็บ "โปรไฟล์" (ของฉัน)
  if (href === '/profile') return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavSection({
  title,
  items,
  pathname,
  collapsed,
}: {
  title: string;
  items: NavItem[];
  pathname: string | null;
  collapsed: boolean;
}) {
  const activeIndex = items.findIndex((item) => item.href === pathname);

  return (
    <div>
      {!collapsed && (
        <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">{title}</p>
      )}
      <div className="relative flex flex-col gap-1">
        {/* Active Tab Sliding Background Pill Animation */}
        {activeIndex !== -1 && (
          <div
            className="absolute left-0 right-0 h-10 rounded-xl gradient-primary shadow-blue-glow transition-transform duration-300 cubic-bezier(0.34,1.56,0.64,1) -z-0 pointer-events-none"
            style={{
              transform: `translateY(${activeIndex * 44}px)`,
            }}
          />
        )}

        {items.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={`group relative z-10 flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
                isActive
                  ? 'text-white'
                  : 'text-muted-foreground hover:bg-primary-light/60 hover:text-primary'
              } ${collapsed ? 'justify-center px-0' : ''}`}
            >
              <Icon className={`h-[18px] w-[18px] shrink-0 transition-transform ${isActive ? 'scale-110' : 'group-hover:scale-110'}`} />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  // ข้อความแจ้งเมื่อบันทึก "อ่านแล้ว" ไม่สำเร็จ (หน้าจอเปลี่ยนไปก่อนแล้ว จึงต้องคืนค่าเดิมและบอกผู้ใช้)
  const [notifError, setNotifError] = useState<string | null>(null);
  const notifErrorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showNotifError = useCallback((message: string) => {
    setNotifError(message);
    if (notifErrorTimer.current) clearTimeout(notifErrorTimer.current);
    notifErrorTimer.current = setTimeout(() => setNotifError(null), 3500);
  }, []);
  const [avatarOpen, setAvatarOpen] = useState(false);
  // คู่มือ "เพิ่มไปยังหน้าจอโฮม" (PWA)
  const [installOpen, setInstallOpen] = useState(false);
  const { installed: appInstalled } = useInstallState();
  // กดครั้งเดียว: เบราว์เซอร์ที่สั่งติดตั้งจากเว็บได้ (Android Chrome, Edge ฯลฯ) เด้งหน้าต่างติดตั้งของเบราว์เซอร์เลย
  // ที่เหลือ (iPhone, LINE, Firefox) เปิดคู่มือ — ต้องเรียกตรงจาก onClick เพราะเบราว์เซอร์ต้องการ user gesture
  async function openInstall() {
    if ((await promptInstall()) === 'unavailable') setInstallOpen(true);
  }
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  // แสดงเฉพาะรายการที่ยังไม่อ่าน — พออ่านแล้ว (คลิก/กดอ่านทั้งหมด) จะถือว่า "ล้าง" ออกจาก
  // กระดิ่งไปเลยโดยอัตโนมัติ ส่วนแถวจริงใน DB ยังเก็บไว้ (is_read=true) ไม่ได้ลบทิ้ง
  const visibleNotifications = notifications.filter((n) => n.unread);

  const notifPopoverRef = useRef<HTMLDivElement>(null);
  const notifBtnMobileRef = useRef<HTMLDivElement>(null);
  const notifBtnDesktopRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<HTMLDivElement>(null);

  const unreadNotifCount = visibleNotifications.length;
  const isAdmin = currentUser?.role === 'admin';
  const isGenerationLeader = Boolean(currentUser?.is_generation_leader);
  const navAccountItems = ACCOUNT_NAV.filter(
    (item) => (!item.adminOnly || isAdmin) && (!item.leaderOnly || isAdmin || isGenerationLeader)
  );

  const fetchUserProfile = useCallback(() => {
    // getShared: ถ้าหน้าที่เปิดอยู่ขอ /api/user/profile พร้อมกัน (หน้าโปรไฟล์) ใช้ผลเดียวกัน ไม่ยิงซ้ำ
    getShared('/api/user/profile')
      .then((res) => {
        if (!res.ok) {
          setCurrentUser(null);
          if (res.status === 401) {
            // Session ไม่ valid (หมดอายุ/ถูกลบไปแล้ว) ระหว่างที่ค้างอยู่บนหน้านี้ —
            // เตะออกไปหน้า login ทันที ไม่ปล่อยให้นั่งดูเนื้อหาที่โหลดค้างไว้ต่อ
            router.replace(`/login?callbackUrl=${encodeURIComponent(pathname)}`);
          }
          return null;
        }
        return res.data;
      })
      .then((u) => {
        if (u && !u.error) {
          const points = u.totalPoints ?? u.total_points ?? 0;
          // เลเวลคิดจากแต้มสะสมตลอดกาล (ใช้แต้มในเมนูละลายแต้มแล้วเลเวลไม่ลด)
          const level = Math.floor((u.lifetimePoints ?? u.lifetime_points ?? points) / 20) + 1;
          setCurrentUser({
            id: u.id,
            name: u.name,
            generation: u.generation || '',
            points: points,
            level: level,
            avatar_url: u.avatarUrl || u.avatar_url,
            role: u.role || 'alumni',
            is_available_for_mentorship: Boolean(u.isAvailableForMentorship ?? u.is_available_for_mentorship),
            is_generation_leader: Boolean(u.leaderGeneration),
          });
        } else {
          setCurrentUser(null);
        }
      })
      .catch(() => {
        setCurrentUser(null);
      })
      .finally(() => {
        setAuthLoading(false);
      });
  }, [router, pathname]);

  useEffect(() => {
    // Fetch logged in user profile data from DB on mount
    fetchUserProfile();

    // Listen to global points updated events (optimistic + fresh sync)
    function handlePointsUpdated(e: Event) {
      const customEvent = e as CustomEvent<{ pointsAdded?: number; totalPoints?: number }>;
      const added = customEvent.detail?.pointsAdded ?? 1;

      setCurrentUser((prev: any) => {
        const newPoints = (prev.points ?? 0) + added;
        // เลเวลคิดจากแต้มสะสม (ดึงค่าจริงจาก DB ด้านล่าง) — ระหว่างรอ ห้ามให้เลเวลลดตอนใช้แต้ม
        return {
          ...prev,
          points: newPoints,
          level: added > 0 ? Math.max(prev.level ?? 1, Math.floor(newPoints / 20) + 1) : prev.level,
        };
      });

      // Also sync fresh from DB
      fetchUserProfile();
    }

    // Listen to new notification events (e.g. Birthday wish)
    function handleNewNotification(e: Event) {
      const customEvent = e as CustomEvent<AppNotification>;
      if (customEvent.detail) {
        setNotifications((prev) => [customEvent.detail, ...prev.filter((n) => n.id !== customEvent.detail.id)]);
      }
    }

    window.addEventListener(USER_POINTS_UPDATED_EVENT, handlePointsUpdated);
    window.addEventListener(NOTIFICATION_ADDED_EVENT, handleNewNotification);
    return () => {
      window.removeEventListener(USER_POINTS_UPDATED_EVENT, handlePointsUpdated);
      window.removeEventListener(NOTIFICATION_ADDED_EVENT, handleNewNotification);
    };
  }, [fetchUserProfile]);

  // ดึงการแจ้งเตือนจริงจาก DB (ตาราง notifications) เมื่อล็อกอินแล้ว และ poll ซ้ำทุก 30 วิ
  // เพื่อให้เห็นของใหม่โดยไม่ต้องรีเฟรชหน้าเอง — merge กับรายการที่มาจาก event จำลองในเบราว์เซอร์
  // (เช่น toast ยืนยันส่งคำอวยพรวันเกิด) ซึ่งไม่มี dbId ไว้ด้วยกัน ไม่ทับกัน
  useEffect(() => {
    if (!currentUser?.id) {
      setNotifications((prev) => prev.filter((n) => !n.dbId));
      return;
    }

    let cancelled = false;

    async function fetchNotifications() {
      try {
        const res = await fetch('/api/notifications');
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !Array.isArray(data.notifications)) return;
        const dbMapped = data.notifications.map(mapDbNotification);
        setNotifications((prev) => {
          const localOnly = prev.filter((n) => !n.dbId);
          return [...dbMapped, ...localOnly];
        });
      } catch {
        // ดึงแจ้งเตือนไม่สำเร็จรอบนี้ — เงียบไว้ก่อน ไม่กระทบการใช้งานหลัก รอ poll รอบถัดไป
      }
    }

    fetchNotifications();
    const interval = setInterval(fetchNotifications, 30000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [currentUser?.id]);

  function handleMarkAllAsRead() {
    const hadRealUnread = notifications.some((n) => n.unread && n.dbId);
    const unreadIds = new Set(notifications.filter((n) => n.unread).map((n) => n.id));
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    if (hadRealUnread) {
      fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true }),
      })
        .then((res) => {
          if (!res.ok) throw new Error();
        })
        .catch(() => {
          // บันทึกไม่สำเร็จ → คืนสถานะยังไม่อ่านให้รายการเดิม
          setNotifications((prev) => prev.map((n) => (unreadIds.has(n.id) ? { ...n, unread: true } : n)));
          showNotifError('ทำเครื่องหมายว่าอ่านแล้วไม่สำเร็จ ลองใหม่อีกครั้ง');
        });
    }
  }

  function handleMarkAsRead(id: string) {
    const target = notifications.find((n) => n.id === id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, unread: false } : n))
    );
    // แจ้งเตือนจริงจาก DB เท่านั้นที่ต้องยิง API บันทึกสถานะอ่านแล้ว — รายการจำลองในเบราว์เซอร์
    // (ไม่มี dbId) แค่เปลี่ยน state ฝั่ง client พอ
    if (target?.dbId) {
      const wasUnread = target.unread;
      fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notifId: target.dbId }),
      })
        .then((res) => {
          if (!res.ok) throw new Error();
        })
        .catch(() => {
          if (!wasUnread) return;
          setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, unread: true } : n)));
          showNotifError('บันทึกว่าอ่านแล้วไม่สำเร็จ');
        });
    }
    if (target?.link) {
      setNotifOpen(false);
      router.push(target.link);
    }
  }

  async function handleLogout() {
    try {
      const res = await fetch('/api/auth/logout', { method: 'POST' });
      const data = await res.json().catch(() => null);
      // อาจารย์ (MJU SSO): ออกจาก SSO ของมหาวิทยาลัยด้วย แล้ว SSO จะส่งกลับมาที่ /login เอง
      if (typeof data?.redirectTo === 'string' && data.redirectTo.startsWith('https://sso.mju.ac.th/')) {
        window.location.href = data.redirectTo;
        return;
      }
      router.push('/login');
      router.refresh();
    } catch {
      router.push('/login');
    }
  }

  // Close dropdowns when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      const isInsideNotif =
        (notifPopoverRef.current && notifPopoverRef.current.contains(target)) ||
        (notifBtnMobileRef.current && notifBtnMobileRef.current.contains(target)) ||
        (notifBtnDesktopRef.current && notifBtnDesktopRef.current.contains(target));

      if (!isInsideNotif) {
        setNotifOpen(false);
      }
      if (avatarRef.current && !avatarRef.current.contains(target)) {
        setAvatarOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const sidebarWidth = collapsed ? 'lg:w-[72px]' : 'lg:w-[250px]';
  const contentOffset = collapsed ? 'lg:pl-[88px]' : 'lg:pl-[266px]';

  return (
    <div className="relative min-h-screen bg-background">
      {/* บันทึก "เข้าใช้ระบบ" เพื่อการวิจัย + ประกาศการใช้ข้อมูล (ครั้งเดียวจนกว่าจะกดรับทราบ) */}
      <ResearchTracker />
      {/* บังคับอัปโหลดรูปตัวเอง — บัญชีที่ยังไม่มีรูปที่อัปโหลดเองใช้งานต่อไม่ได้จนกว่าจะอัปโหลด (src/lib/avatar-policy.ts) */}
      {currentUser && <AvatarRequiredGate avatarUrl={currentUser.avatar_url} onLogout={handleLogout} />}
      {installOpen && <InstallAppDialog onClose={() => setInstallOpen(false)} />}
      {notifError && (
        <div
          role="alert"
          className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-2xl border border-rose-100 bg-white px-4 py-2.5 text-sm font-semibold text-rose-600 shadow-lg"
        >
          {notifError}
        </div>
      )}
      {/* Decorative background gradients */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="decor-blob-primary fixed right-10 top-20 h-80 w-80 opacity-40" />
        <div className="decor-blob-secondary fixed -bottom-10 left-10 h-72 w-72 opacity-30" />
        <div className="decor-dot-pattern absolute inset-0 opacity-[0.35]" />
      </div>

      {/* ─── Mobile Sticky Top Bar (Hidden on desktop) ─── */}
      <header className="sticky top-0 z-30 flex items-center justify-between px-4 py-2.5 bg-card/90 backdrop-blur-xl border-b border-border/70 lg:hidden shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl gradient-primary text-white shadow-blue-glow">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <span className="text-base font-black text-gradient-primary">CSMJUConnect</span>
          </div>
        </div>

        {/* ขวาสุด: กระดิ่งแจ้งเตือนอย่างเดียว (เอาป้ายแต้มและปุ่ม ☰ ออกตามที่เจ้าของโปรเจกต์ต้องการ)
            เมนูจัดการ/ออกจากระบบบนมือถืออยู่ท้ายหน้าโปรไฟล์ของตัวเองแทน */}
        <div className="flex items-center gap-2" ref={notifBtnMobileRef}>
          {/* Notification Button (Mobile embedded) */}
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label={`การแจ้งเตือน${unreadNotifCount > 0 ? ` (${unreadNotifCount} รายการใหม่)` : ''}`}
            aria-expanded={notifOpen}
            className={`relative flex h-10 w-10 items-center justify-center rounded-full border border-border/80 bg-card text-muted-foreground transition-all active:scale-95 ${
              notifOpen ? 'bg-card text-primary ring-2 ring-primary/20' : ''
            }`}
          >
            <Bell className="h-4.5 w-4.5" aria-hidden />
            {unreadNotifCount > 0 && (
              <span
                aria-hidden
                className="gradient-primary absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold text-white shadow-xs animate-pulse"
              >
                {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
              </span>
            )}
          </button>

          {/* ยังไม่ล็อกอินเท่านั้นที่มีปุ่มเข้าสู่ระบบ (ระหว่างเช็กสถานะไม่โชว์ — กันปุ่มแวบขึ้นทั้งที่ล็อกอินอยู่) */}
          {!authLoading && !currentUser && (
            <Link
              href="/login"
              className="flex h-9 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-bold text-white active:scale-95 shadow-xs"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>เข้าสู่ระบบ</span>
            </Link>
          )}
        </div>
      </header>

      {/* Desktop Top-Right Floating Notification Button (Desktop only) */}
      <div className="hidden lg:block fixed top-4 right-6 z-40" ref={notifBtnDesktopRef}>
        <button
          onClick={() => {
            setNotifOpen((v) => !v);
            setAvatarOpen(false);
          }}
          className={`relative flex h-11 w-11 items-center justify-center rounded-full border border-border/80 bg-card/90 backdrop-blur-xl shadow-hero text-muted-foreground transition-all hover:bg-card hover:text-primary hover:scale-105 active:scale-95 ${
            notifOpen ? 'bg-card text-primary ring-2 ring-primary/20' : ''
          }`}
          title={`การแจ้งเตือน ${unreadNotifCount > 0 ? `(${unreadNotifCount} ใหม่)` : ''}`}
        >
          <Bell className="h-5 w-5" />
          {unreadNotifCount > 0 && (
            <span className="gradient-primary absolute -right-0.5 -top-0.5 flex h-4.5 w-4.5 items-center justify-center rounded-full text-[10px] font-bold text-white shadow-xs animate-pulse">
              {unreadNotifCount}
            </span>
          )}
        </button>
      </div>

      {/* Notification Dropdown Popover */}
      {notifOpen && (
        <div
          ref={notifPopoverRef}
          onClick={(e) => e.stopPropagation()}
          className="animate-popover-down fixed left-3 right-3 sm:left-auto sm:right-6 top-14 sm:top-16 z-50 sm:w-96 overflow-hidden rounded-2xl border border-border bg-card shadow-hero"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3 bg-card">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-foreground">การแจ้งเตือน</span>
              {unreadNotifCount > 0 && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">
                  {unreadNotifCount} ใหม่
                </span>
              )}
            </div>
            {unreadNotifCount > 0 && (
              <button
                onClick={handleMarkAllAsRead}
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                title="ทำเครื่องหมายว่าอ่านแล้วทั้งหมด แล้วล้างออกจากรายการนี้"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                ล้างทั้งหมด
              </button>
            )}
          </div>

          <div className="max-h-[340px] overflow-y-auto divide-y divide-border/60 text-xs">
            {visibleNotifications.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">
                <Bell className="mx-auto h-8 w-8 text-slate-300 mb-2" />
                <p>ยังไม่มีการแจ้งเตือน</p>
              </div>
            ) : (
              visibleNotifications.map((item) => {
                const isBirthday = item.type === 'birthday';
                const iconInfo = NOTIF_ICON_MAP[item.type] || DEFAULT_NOTIF_ICON;
                const NotifIcon = iconInfo.icon;

                return (
                  <div
                    key={item.id}
                    onClick={() => handleMarkAsRead(item.id)}
                    className={`flex items-start gap-3 p-3.5 transition-colors cursor-pointer ${
                      item.unread
                        ? isBirthday
                          ? 'bg-pink-50/70 hover:bg-pink-100/60'
                          : 'bg-primary-light/40 hover:bg-primary-light/70'
                        : 'hover:bg-muted/40'
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl mt-0.5 shadow-2xs ${iconInfo.bg} ${iconInfo.color}`}
                    >
                      <NotifIcon className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-xs ${item.unread ? 'font-bold text-foreground' : 'font-medium text-slate-700'}`}>
                        {item.title}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{item.description}</p>

                      <span className="text-[11px] text-muted-foreground/80 mt-1 inline-block font-medium">
                        {item.time}
                      </span>
                    </div>
                    {item.unread && (
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full mt-1.5 ${
                          isBirthday ? 'bg-pink-500' : 'bg-primary'
                        }`}
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-border bg-slate-50/50 p-2.5 text-center">
            <button
              onClick={() => setNotifOpen(false)}
              className="text-xs font-medium text-muted-foreground hover:text-primary transition-colors cursor-pointer"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </div>
      )}

      {/* Floating Glassmorphism Sidebar — เดสก์ท็อปเท่านั้น; มือถือใช้แถบล่าง + แผ่นเมนู "เพิ่มเติม" แทน
          (ซ่อนด้วย hidden ไม่ใช่เลื่อนออกนอกจอ จึงไม่โดนโฟกัสด้วยแป้นพิมพ์/โปรแกรมอ่านหน้าจอตอนมองไม่เห็น) */}
      <aside
        className={`group/sidebar fixed top-3 bottom-3 left-3 z-40 hidden lg:flex flex-col rounded-3xl border border-border/80 bg-card/85 backdrop-blur-xl shadow-hero transition-all duration-300 ${sidebarWidth} ${
          collapsed ? 'px-2 py-4' : 'p-4'
        }`}
      >
        {/* Brand Header */}
        <div className={`mb-6 flex items-center justify-between ${collapsed ? 'px-0 justify-center' : 'px-1'}`}>
          <div className={`flex items-center gap-2.5 ${collapsed ? 'justify-center' : ''}`}>
            <div className="flex h-10 w-10 shrink-0 aspect-square items-center justify-center rounded-2xl gradient-primary text-white shadow-blue-glow">
              <GraduationCap className="h-5 w-5" />
            </div>
            {!collapsed && <span className="text-base font-bold text-gradient-primary">CSMJUConnect</span>}
          </div>
        </div>

        {/* Sidebar Nav Sections */}
        <nav className="flex flex-1 flex-col gap-5 overflow-y-auto pr-0.5">
          <NavSection title="เมนูหลัก" items={MAIN_NAV} pathname={pathname} collapsed={collapsed} />
          <NavSection title="บัญชีของฉัน" items={navAccountItems} pathname={pathname} collapsed={collapsed} />
        </nav>

        {/* User Card with Inline Accordion Expansion */}
        <div className="relative mt-auto pt-3" ref={avatarRef}>
          {authLoading ? (
            <div className={`rounded-2xl bg-slate-100/70 border border-slate-200 animate-pulse ${collapsed ? 'h-12 w-12 mx-auto' : 'h-14 w-full'}`} />
          ) : currentUser ? (
            <>
              {/* Collapsed view floating popup */}
              {avatarOpen && collapsed && (
                <div className="animate-popover-down fixed left-[84px] bottom-4 z-50 overflow-hidden rounded-2xl border border-border bg-card shadow-hero w-64">
                  <div className="gradient-primary p-4 text-white">
                    <div className="flex items-center gap-3">
                      {currentUser.avatar_url ? (
                        <img
                          src={sizedSrc(currentUser.avatar_url, 40)} width={40} height={40}
                          alt={currentUser.name}
                          className="h-10 w-10 shrink-0 aspect-square rounded-full object-cover ring-2 ring-white/40"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 aspect-square items-center justify-center rounded-full bg-white/20 font-bold text-white text-xs backdrop-blur-xs">
                          {currentUser.name?.substring(0, 2) || 'CS'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-bold truncate">{currentUser.name}</p>
                        <p className="text-xs text-white/80">{currentUser.generation}</p>
                        {currentUser.is_available_for_mentorship && (
                          <span className="inline-flex items-center gap-1 mt-1 rounded-md bg-emerald-400/30 px-2 py-0.5 text-[10px] sm:text-xs font-extrabold text-emerald-100 border border-emerald-300/40">
                            <MessageCircle className="h-3.5 w-3.5" aria-hidden /> ยินดีให้คำแนะนำ
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between rounded-xl bg-white/15 px-3 py-1.5 text-xs backdrop-blur-xs">
                      <span className="font-medium">แต้มสะสม</span>
                      <span className="font-bold">{currentUser.points} แต้ม (Lv.{currentUser.level})</span>
                    </div>
                  </div>

                  <div className="p-1.5 divide-y divide-border/50 text-xs">
                    <div className="py-1 space-y-1">
                      <div className="flex items-center justify-between rounded-xl px-3 py-2 bg-emerald-50 border border-emerald-200/80 text-emerald-950">
                        <span className="flex items-center gap-2 text-xs font-bold">
                          <MessageCircle className="h-4 w-4 text-emerald-600" />
                          ยินดีให้คำแนะนำ
                        </span>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            const next = !currentUser.is_available_for_mentorship;
                            setCurrentUser((prev: any) => ({ ...prev, is_available_for_mentorship: next }));
                            await fetch('/api/user/profile', {
                              method: 'PUT',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ isAvailableForMentorship: next, userId: currentUser.id }),
                            }).catch(() => {});
                          }}
                          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                            currentUser.is_available_for_mentorship ? 'bg-emerald-500' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                              currentUser.is_available_for_mentorship ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <Link
                        href="/profile"
                        onClick={() => setAvatarOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-foreground transition-colors hover:bg-primary-light hover:text-primary font-medium"
                      >
                        <User className="h-4 w-4 text-primary" />
                        โปรไฟล์ของฉัน
                      </Link>
                      <Link
                        href="/hall-of-fame"
                        onClick={() => setAvatarOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-foreground transition-colors hover:bg-primary-light hover:text-primary font-medium"
                      >
                        <Award className="h-4 w-4 text-amber-500" />
                        แต้ม & รางวัลศิษย์เก่า
                      </Link>
                      {isAdmin && (
                        <Link
                          href="/admin"
                          onClick={() => setAvatarOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-foreground transition-colors hover:bg-primary-light hover:text-primary font-medium"
                        >
                          <Shield className="h-4 w-4 text-indigo-500" />
                          จัดการระบบ Admin
                        </Link>
                      )}
                      {!appInstalled && (
                        <button
                          type="button"
                          onClick={() => {
                            setAvatarOpen(false);
                            void openInstall();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-foreground transition-colors hover:bg-primary-light hover:text-primary font-medium cursor-pointer"
                        >
                          <Smartphone className="h-4 w-4 text-primary" />
                          เพิ่มไปยังหน้าจอโฮม
                        </button>
                      )}
                    </div>

                    <div className="pt-1">
                      <button
                        onClick={() => {
                          setAvatarOpen(false);
                          handleLogout();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-rose-600 transition-colors hover:bg-rose-50 font-medium cursor-pointer"
                      >
                        <LogOut className="h-4 w-4" />
                        ออกจากระบบ
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Integrated User Card with Smooth Slide-Up Inline Expansion */}
              <div className={`gradient-primary overflow-hidden rounded-2xl text-white shadow-blue-glow transition-all duration-300 ${collapsed ? 'p-2' : 'p-3'}`}>
                <button
                  onClick={() => {
                    setAvatarOpen((v) => !v);
                    setNotifOpen(false);
                  }}
                  className="w-full text-left flex items-center gap-2.5 cursor-pointer justify-center"
                  title={collapsed ? `${currentUser.name} (${currentUser.points} แต้ม)` : undefined}
                >
                  {collapsed ? (
                    <div className="flex flex-col items-center gap-1 mx-auto shrink-0">
                      {currentUser.avatar_url ? (
                        <img
                          src={sizedSrc(currentUser.avatar_url, 40)} width={40} height={40}
                          alt={currentUser.name}
                          className="h-9 w-9 shrink-0 aspect-square rounded-full object-cover ring-1 ring-white/40"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 aspect-square items-center justify-center rounded-full bg-white/25 text-xs font-bold shadow-xs">
                          {currentUser.name?.substring(0, 2) || 'CS'}
                        </div>
                      )}
                      <p className="text-[10px] font-extrabold shrink-0 text-center leading-none mt-0.5">{currentUser.points}p</p>
                    </div>
                  ) : (
                    <>
                      <div className="relative shrink-0">
                        {currentUser.avatar_url ? (
                          <img
                            src={sizedSrc(currentUser.avatar_url, 40)} width={40} height={40}
                            alt={currentUser.name}
                            className="h-9 w-9 shrink-0 aspect-square rounded-full object-cover ring-2 ring-white/40"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 aspect-square items-center justify-center rounded-full bg-white/20 text-xs font-bold shadow-xs ring-2 ring-white/40 backdrop-blur-xs">
                            {currentUser.name?.substring(0, 2) || 'CS'}
                          </div>
                        )}
                        <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-white" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <p className="text-xs sm:text-sm font-bold truncate">{currentUser.name}</p>
                          <span className="rounded-full bg-white/25 px-1.5 py-0.5 text-[10px] sm:text-xs font-bold shrink-0">
                            Lv.{currentUser.level}
                          </span>
                        </div>
                        <p className="text-xs text-white/80 truncate">{currentUser.generation} • {currentUser.points} แต้ม</p>
                        {currentUser.is_available_for_mentorship && (
                          <span className="inline-flex items-center gap-1 mt-0.5 rounded-md bg-emerald-400/30 px-1.5 py-0.5 text-[10px] sm:text-xs font-extrabold text-emerald-100 border border-emerald-300/40">
                            <MessageCircle className="h-3.5 w-3.5" aria-hidden /> ยินดีให้คำแนะนำ
                          </span>
                        )}
                      </div>
                      <ChevronRight className={`h-4 w-4 text-white/80 shrink-0 transition-transform duration-300 ${avatarOpen ? '-rotate-90' : ''}`} />
                    </>
                  )}
                </button>

                {/* Inline Slide-Up Options inside the SAME Card */}
                {avatarOpen && !collapsed && (
                  <div className="mt-3 pt-3 border-t border-white/20 text-xs space-y-1.5 animate-popover-down">
                    {/* Quick Toggle for Mentorship */}
                    <div className="flex items-center justify-between rounded-xl px-2.5 py-2 bg-white/15 backdrop-blur-xs text-white my-1">
                      <span className="flex items-center gap-2 text-xs font-bold">
                        <MessageCircle className="h-4 w-4 text-emerald-300" />
                        ยินดีให้คำแนะนำรุ่นน้อง
                      </span>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const next = !currentUser.is_available_for_mentorship;
                          setCurrentUser((prev: any) => ({ ...prev, is_available_for_mentorship: next }));
                          await fetch('/api/user/profile', {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ isAvailableForMentorship: next, userId: currentUser.id }),
                          }).catch(() => {});
                        }}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                          currentUser.is_available_for_mentorship ? 'bg-emerald-400' : 'bg-white/30'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                            currentUser.is_available_for_mentorship ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    <Link
                      href="/profile"
                      onClick={() => setAvatarOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-white hover:bg-white/20 transition-colors font-medium"
                    >
                      <User className="h-4 w-4 text-white" />
                      โปรไฟล์ของฉัน
                    </Link>
                    <Link
                      href="/hall-of-fame"
                      onClick={() => setAvatarOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-white hover:bg-white/20 transition-colors font-medium"
                    >
                      <Award className="h-4 w-4 text-amber-300" />
                      แต้ม & รางวัลศิษย์เก่า
                    </Link>
                    {isAdmin && (
                      <Link
                        href="/admin"
                        onClick={() => setAvatarOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-white hover:bg-white/20 transition-colors font-medium"
                      >
                        <Shield className="h-4 w-4 text-indigo-200" />
                        จัดการระบบ Admin
                      </Link>
                    )}
                    {!appInstalled && (
                      <button
                        type="button"
                        onClick={() => {
                          setAvatarOpen(false);
                          void openInstall();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-white hover:bg-white/20 transition-colors font-medium cursor-pointer"
                      >
                        <Smartphone className="h-4 w-4 text-indigo-200" />
                        เพิ่มไปยังหน้าจอโฮม
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setAvatarOpen(false);
                        handleLogout();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-rose-200 hover:bg-rose-500/30 transition-colors font-medium cursor-pointer"
                    >
                      <LogOut className="h-4 w-4" />
                      ออกจากระบบ
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <Link
              href="/login"
              className={`flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white p-3 font-semibold text-xs justify-center hover:opacity-95 transition-all shadow-blue-glow ${
                collapsed ? 'px-2' : 'px-4'
              }`}
            >
              <LogIn className="h-4 w-4 shrink-0" />
              {!collapsed && <span>เข้าสู่ระบบ</span>}
            </Link>
          )}
        </div>

        {/* Floating Side-Badge Toggle Button (Desktop only) */}
        <button
          onClick={() => setCollapsed((v) => !v)}
          title={collapsed ? 'ขยายเมนู' : 'ย่อเมนู'}
          aria-label={collapsed ? 'ขยายเมนู' : 'ย่อเมนู'}
          className={`absolute ${
            collapsed
              ? '-right-7 opacity-0 pointer-events-none group-hover/sidebar:opacity-100 group-hover/sidebar:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto'
              : '-right-4'
          } top-5 z-50 hidden h-8 w-8 items-center justify-center rounded-full border border-indigo-100 bg-white text-indigo-500 shadow-[0_4px_14px_-2px_rgba(99,102,241,0.25)] ring-4 ring-background transition-[color,background-color,border-color,opacity] duration-200 hover:border-transparent hover:bg-gradient-to-br hover:from-indigo-500 hover:to-purple-500 hover:text-white focus-visible:outline-none focus-visible:ring-indigo-200 lg:flex`}
        >
          <ChevronLeft
            className={`h-4 w-4 transition-transform duration-300 ${collapsed ? 'rotate-180' : ''}`}
            strokeWidth={2.5}
          />
        </button>
      </aside>

      {/* Main Content Area */}
      <div
        data-sidebar={collapsed ? 'collapsed' : 'expanded'}
        className={`group/shell flex min-h-screen flex-col transition-[padding] duration-200 ${contentOffset}`}
      >
        <main className="flex-1 px-3.5 py-4 sm:px-6 lg:px-8 pb-24 lg:pb-8">
          {/* จำกัดความกว้างและจัดกลางจอ — เปิด/ปิดเมนูข้าง ระยะขอบซ้ายขวายังสมดุล ไม่ยืดไปข้างเดียว */}
          <div className="mx-auto w-full max-w-[1480px]">
            {children}

            {/* มือถือ: ท้ายหน้าโปรไฟล์ของตัวเอง = เมนูจัดการ (แอดมิน/หัวหน้ารุ่น) + ออกจากระบบ
                (header มือถือมีแค่โลโก้กับกระดิ่ง และแถบเมนูข้างแบบเดสก์ท็อปเปิดบนมือถือไม่ได้) */}
            {pathname === '/profile' && currentUser && (
              <section aria-label="บัญชี" className="mt-6 space-y-2 lg:hidden">
                <p className="px-1 text-xs font-semibold text-muted-foreground">บัญชี</p>
                {navAccountItems
                  .filter((item) => item.href !== '/profile')
                  .map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="flex min-h-12 items-center gap-3 rounded-2xl border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:bg-slate-50"
                      >
                        <Icon className="h-5 w-5 text-indigo-500" aria-hidden />
                        <span className="flex-1">{item.label}</span>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                      </Link>
                    );
                  })}
                {!appInstalled && (
                  <button
                    type="button"
                    onClick={() => void openInstall()}
                    className="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:bg-slate-50 cursor-pointer"
                  >
                    <Smartphone className="h-5 w-5 text-indigo-500" aria-hidden />
                    <span className="flex-1 text-left">เพิ่มไปยังหน้าจอโฮม</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 text-sm font-bold text-rose-600 active:scale-[0.99] cursor-pointer"
                >
                  <LogOut className="h-4.5 w-4.5" aria-hidden />
                  ออกจากระบบ
                </button>
              </section>
            )}
          </div>
        </main>
      </div>

      {/* ─── Modern Glassmorphic Mobile Bottom Navigation Bar (< lg) — 7 เมนู หน้าตาเหมือนเดิม ─── */}
      <nav
        aria-label="เมนูหลัก"
        className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t border-border/70 bg-card/90 backdrop-blur-xl px-1.5 py-1.5 shadow-hero lg:hidden"
      >
        {MOBILE_TAB_NAV.map((item) => {
          const isActive = isActivePath(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 px-1 transition-all active:scale-90 ${
                isActive ? 'text-primary font-bold' : 'text-slate-500 hover:text-slate-800 font-medium'
              }`}
            >
              <div className={`p-1.5 rounded-xl transition-all ${isActive ? 'bg-primary/10 text-primary shadow-2xs' : ''}`}>
                <Icon className="h-4.5 w-4.5" aria-hidden />
              </div>
              <span className="text-[10px] tracking-tight">{item.label}</span>
            </Link>
          );
        })}
      </nav>

    </div>
  );
}