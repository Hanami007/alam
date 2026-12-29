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
  Menu,
  MapPin,
  Search,
  Settings,
  Star,
  User,
  X,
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
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { IconTile, type TileTone } from '@/components/ui/primitives';
import { AvatarRequiredGate } from '@/modules/profile/components/avatar-required-gate';
import { getShared } from '@/lib/api-client';
import {
  USER_POINTS_UPDATED_EVENT,
  NOTIFICATION_ADDED_EVENT,
  notifyPointsUpdated,
  notifyNewNotification,
  type AppNotification,
} from '@/lib/events';

// ไอคอน/สีของการแจ้งเตือนแยกตาม type จริงจาก DB (ms_notification_types) รวมถึง type ที่ใช้เฉพาะฝั่ง client
// แต่ละหมวดมีสีกล่องไอคอนประจำตัว (มองปราดเดียวรู้ว่าเรื่องอะไร) — ข้อความหัวเรื่องยังบอกเรื่องเสมอ ไม่พึ่งสีอย่างเดียว
const NOTIF_ICON_MAP: Record<string, { icon: any; tone: TileTone }> = {
  birthday: { icon: PartyPopper, tone: 'pink' },
  birthday_wish: { icon: PartyPopper, tone: 'pink' },
  poll: { icon: Sparkles, tone: 'brand' },
  verify: { icon: CheckCheck, tone: 'emerald' },
  user_approved: { icon: CheckCheck, tone: 'emerald' },
  admin_pending: { icon: Shield, tone: 'amber' },
  batchmate_pending: { icon: User, tone: 'amber' },
  batchmate_post: { icon: MessageSquare, tone: 'blue' },
  system: { icon: Bell, tone: 'cyan' },
  comment: { icon: MessageSquare, tone: 'blue' },
  comment_reply: { icon: MessageSquare, tone: 'blue' },
  photo_tag: { icon: ImageIcon, tone: 'cyan' },
  photo_tag_accepted: { icon: ImageIcon, tone: 'emerald' },
  weekly_top_post: { icon: Award, tone: 'amber' },
  shop_star: { icon: Star, tone: 'amber' },
  shop_title: { icon: Award, tone: 'pink' },
  shop_sticker: { icon: PartyPopper, tone: 'pink' },
  general: { icon: MessageSquare, tone: 'brand' },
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
  onNavigate,
}: {
  title: string;
  items: NavItem[];
  pathname: string | null;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const activeIndex = items.findIndex((item) => item.href === pathname);

  return (
    <div>
      {!collapsed && <p className="mb-1.5 px-3 text-xs font-medium text-fg-subtle">{title}</p>}
      <div className="relative flex flex-col gap-1">
        {/* แถบไล่สีของเมนูที่เลือก — เลื่อนไปหาเมนูใหม่ตอนเปลี่ยนหน้า (สูง 40px + ช่องไฟ 4px = 44px ต่อแถว) */}
        {activeIndex !== -1 && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-10 rounded-xl bg-brand shadow-glow-sm transition-transform duration-300 ease-[cubic-bezier(0.34,1.4,0.64,1)]"
            style={{ transform: `translateY(${activeIndex * 44}px)` }}
          />
        )}
        {items.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={isActive ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              className={`group relative z-10 flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors ${
                isActive
                  ? 'font-semibold text-on-primary'
                  : 'font-medium text-fg-muted hover:bg-primary-soft hover:text-primary-soft-fg'
              } ${collapsed ? 'justify-center px-0' : ''}`}
            >
              <Icon
                className={`h-[18px] w-[18px] shrink-0 transition-transform duration-200 ${isActive ? '' : 'group-hover:scale-110'}`}
                aria-hidden
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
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
  const [mobileOpen, setMobileOpen] = useState(false);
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
        // ยังโหลดโปรไฟล์ไม่เสร็จ (หรือไม่ได้ล็อกอิน) แต่มีหน้าส่งแต้มมาก่อน เช่น แต้มเข้าใช้รายวันตอนเปิดหน้า
        // → ข้ามการบวกชั่วคราว รอค่าจริงจาก fetchUserProfile ด้านล่าง (เดิมอ่าน prev.points ตอน prev เป็น null แล้วพัง)
        if (!prev) return prev;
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
    // Esc ปิดแจ้งเตือน / เมนูผู้ใช้ / ลิ้นชักเมนูมือถือ (เดิมปิดได้แค่แตะข้างนอก)
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setNotifOpen(false);
      setAvatarOpen(false);
      setMobileOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  // มือถือเปิดเมนูข้างเต็มเสมอ (สถานะย่อใช้กับจอกว้างเท่านั้น)
  const navCollapsed = collapsed && !mobileOpen;
  // แถบเมนูลอยห่างขอบ 12px: ระยะเนื้อหา = 12 + ความกว้างแถบ + 12
  const contentOffset = collapsed ? 'lg:pl-[100px]' : 'lg:pl-[280px]';
  const closeMobileNav = () => setMobileOpen(false);

  async function toggleMentorship(e: React.MouseEvent) {
    e.stopPropagation();
    const next = !currentUser.is_available_for_mentorship;
    setCurrentUser((prev: any) => ({ ...prev, is_available_for_mentorship: next }));
    await fetch('/api/user/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isAvailableForMentorship: next, userId: currentUser.id }),
    }).catch(() => {});
  }

  const avatarNode = (size: string, extra = '') =>
    currentUser?.avatar_url ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={sizedSrc(currentUser.avatar_url, 40)} width={40} height={40} alt="" className={`${size} shrink-0 aspect-square rounded-full object-cover ${extra}`} />
    ) : (
      <div className={`${size} flex shrink-0 aspect-square items-center justify-center rounded-full bg-surface-2 text-xs font-medium text-fg-muted ${extra}`}>
        {currentUser?.name?.substring(0, 2) || 'CS'}
      </div>
    );

  // โลโก้: กล่องไล่สี + ชื่อ "CSMJU" ตามด้วย "Connect" ตัวไล่สี (แบบโลโก้เว็บอ้างอิง)
  // nameSize: แถบบนมือถือจอแคบ (320px) ใช้ตัวเล็กลง ไม่งั้นชื่อเว็บชนกระดิ่งแจ้งเตือน
  const brandMark = (tile: string, showName: boolean, nameSize = 'text-lg') => (
    <>
      <span className={`flex shrink-0 items-center justify-center bg-brand text-on-primary shadow-glow-sm ${tile}`}>
        <GraduationCap className="h-5 w-5" aria-hidden />
      </span>
      {showName && (
        <span className={`whitespace-nowrap font-bold tracking-tight text-fg ${nameSize}`}>
          CSMJU<span className="text-gradient">Connect</span>
        </span>
      )}
    </>
  );

  // เมนูของผู้ใช้ — ใช้ทั้งแบบกางในแถบข้าง และแบบลอยตอนย่อแถบ
  const userMenu = currentUser && (
    <div className="space-y-1 text-sm">
      <div className="flex items-center justify-between gap-3 rounded-control px-3 py-2">
        <span id="mentorship-label" className="flex items-center gap-2 text-fg">
          <MessageCircle className="h-4 w-4 text-fg-muted" aria-hidden />
          ยินดีให้คำแนะนำรุ่นน้อง
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(currentUser.is_available_for_mentorship)}
          aria-labelledby="mentorship-label"
          onClick={toggleMentorship}
          className={`relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors before:absolute before:-inset-2.5 before:content-[''] ${
            currentUser.is_available_for_mentorship ? 'border-primary bg-primary' : 'border-control bg-surface-2'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full shadow-card transition-transform ${
              currentUser.is_available_for_mentorship ? 'translate-x-5 bg-on-primary' : 'translate-x-1 bg-fg-muted'
            }`}
          />
        </button>
      </div>

      <Link href="/profile" onClick={() => { setAvatarOpen(false); closeMobileNav(); }} className="flex items-center gap-2.5 rounded-control px-3 py-2 text-fg transition-colors hover:bg-surface-2">
        <User className="h-4 w-4 text-fg-muted" aria-hidden />
        โปรไฟล์ของฉัน
      </Link>
      <Link href="/hall-of-fame" onClick={() => { setAvatarOpen(false); closeMobileNav(); }} className="flex items-center gap-2.5 rounded-control px-3 py-2 text-fg transition-colors hover:bg-surface-2">
        <Award className="h-4 w-4 text-fg-muted" aria-hidden />
        แต้ม & รางวัลศิษย์เก่า
      </Link>
      {isAdmin && (
        <Link href="/admin" onClick={() => { setAvatarOpen(false); closeMobileNav(); }} className="flex items-center gap-2.5 rounded-control px-3 py-2 text-fg transition-colors hover:bg-surface-2">
          <Shield className="h-4 w-4 text-fg-muted" aria-hidden />
          จัดการระบบ Admin
        </Link>
      )}
      {/* เพิ่มไปยังหน้าจอโฮม (PWA) — ติดตั้งแล้วไม่ต้องโชว์ */}
      {!appInstalled && (
        <button
          type="button"
          onClick={() => {
            setAvatarOpen(false);
            closeMobileNav();
            void openInstall();
          }}
          className="flex w-full items-center gap-2.5 rounded-control px-3 py-2 text-fg transition-colors hover:bg-surface-2"
        >
          <Smartphone className="h-4 w-4 text-fg-muted" aria-hidden />
          เพิ่มไปยังหน้าจอโฮม
        </button>
      )}

      <div className="px-3 pb-1 pt-2">
        <p className="mb-1.5 text-xs font-medium text-fg-muted">ธีม</p>
        <ThemeToggle />
      </div>

      <div className="border-t border-line pt-1">
        <button
          onClick={() => {
            setAvatarOpen(false);
            handleLogout();
          }}
          className="flex w-full items-center gap-2.5 rounded-control px-3 py-2 text-danger-fg transition-colors hover:bg-danger-soft"
        >
          <LogOut className="h-4 w-4" aria-hidden />
          ออกจากระบบ
        </button>
      </div>
    </div>
  );

  // เมนูของหน้าปัจจุบัน (รวมหน้าย่อย เช่น /profile/12, /hall-of-fame/results) — ใช้แสดงชื่อหน้าบนแถบบนมือถือ
  const currentNav = [...MAIN_NAV, ...ACCOUNT_NAV].find(
    (item) => pathname === item.href || Boolean(pathname?.startsWith(`${item.href}/`)),
  );
  const showPageTitle = Boolean(currentNav) && pathname !== '/feed';

  const BOTTOM_NAV = [
    { href: '/feed', label: 'วอลล์', icon: Sparkles },
    { href: '/search', label: 'หนังสือรุ่น', icon: BookOpen },
    { href: '/shop', label: 'ละลายแต้ม', icon: Coins },
    { href: '/hall-of-fame', label: 'ดีเด่น', icon: Star },
  ];
  const inBottomNav = BOTTOM_NAV.some((item) => isActivePath(pathname, item.href));

  return (
    // ไม่ใส่พื้นทึบที่กล่องนี้ — ให้แสงออโรร่าของ body (globals.css) ส่องผ่านได้
    <div className="relative min-h-screen">
      {/* บันทึก "เข้าใช้ระบบ" เพื่อการวิจัย + ประกาศการใช้ข้อมูล (ครั้งเดียวจนกว่าจะกดรับทราบ) */}
      <ResearchTracker />
      {/* บังคับอัปโหลดรูปตัวเอง — บัญชีที่ยังไม่มีรูปที่อัปโหลดเองใช้งานต่อไม่ได้จนกว่าจะอัปโหลด (src/lib/avatar-policy.ts) */}
      {currentUser && <AvatarRequiredGate avatarUrl={currentUser.avatar_url} onLogout={handleLogout} />}
      {installOpen && <InstallAppDialog onClose={() => setInstallOpen(false)} />}
      {/* บันทึก "อ่านแล้ว" ไม่สำเร็จ — ล่างกลางจอแบบ toast อื่น (เหนือแถบเมนูล่างบนมือถือ) */}
      {notifError && (
        <div
          role="alert"
          className="fixed inset-x-3 bottom-24 z-[60] mx-auto max-w-sm rounded-card border border-line bg-surface px-4 py-3 text-sm font-medium text-danger-fg shadow-pop animate-slide-up lg:bottom-6"
        >
          {notifError}
        </div>
      )}

      {/* ─── แถบบนมือถือ (สูง 56px + เส้นขอบ 1px — หน้าฟีดใช้ top-[57px] อ้างอิงความสูงนี้) ─── */}
      <header className="glass sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line px-2 lg:hidden">
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="เปิดเมนู"
            aria-expanded={mobileOpen}
            className="flex h-10 w-10 items-center justify-center rounded-full text-fg-muted hover:bg-surface-2 hover:text-fg"
          >
            <Menu className="h-5 w-5" aria-hidden />
          </button>
          <Link href="/feed" className="flex min-w-0 items-center gap-1.5 min-[360px]:gap-2" aria-label={showPageTitle ? 'CSMJUConnect หน้าแรก' : undefined}>
            {brandMark('h-8 w-8 rounded-[10px] [&>svg]:h-[18px] [&>svg]:w-[18px]', !showPageTitle, 'text-base min-[360px]:text-lg')}
          </Link>
          {/* หน้าอื่นนอกจากฟีด: แถบบนบอกชื่อหน้าแทนชื่อเว็บ (มือถือไม่มีเมนูข้างให้เห็นว่าอยู่หน้าไหน — ชื่อหน้าในเนื้อหาถูกเอาออกแล้ว) */}
          {showPageTitle && (
            <span className="ml-1 truncate text-lg font-bold text-fg" aria-hidden>
              {currentNav!.label}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 pr-1" ref={notifBtnMobileRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label={`การแจ้งเตือน${unreadNotifCount > 0 ? ` ${unreadNotifCount} รายการใหม่` : ''}`}
            aria-expanded={notifOpen}
            className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
              notifOpen ? 'bg-surface-2 text-fg' : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
            }`}
          >
            <Bell className="h-5 w-5" aria-hidden />
            {unreadNotifCount > 0 && (
              <span aria-hidden className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-xs font-medium leading-none text-white tabular-nums">
                {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
              </span>
            )}
          </button>

          {/* ระหว่างเช็กการเข้าสู่ระบบ: ช่องว่างขนาดเท่าป้ายแต้ม — เดิมโชว์ "เข้าสู่ระบบ" แวบหนึ่งทั้งที่ล็อกอินอยู่ */}
          {authLoading && !currentUser ? (
            <span className="block h-9 w-12 animate-pulse rounded-full bg-line min-[360px]:w-16" aria-hidden />
          ) : currentUser ? (
            <Link
              href="/profile"
              className="flex min-h-9 items-center gap-1 rounded-full bg-primary-soft px-2.5 text-sm font-semibold text-primary-soft-fg tabular-nums min-[360px]:px-3"
              aria-label={`แต้มของฉัน ${currentUser.points ?? 0} แต้ม`}
            >
              {/* จอ < 360px ซ่อนไอคอนเหรียญ ให้ชื่อเว็บไม่ชิดป้ายแจ้งเตือน (ยังมีชื่อปุ่ม "แต้มของฉัน" สำหรับโปรแกรมอ่านจอ) */}
              <Coins className="hidden h-4 w-4 min-[360px]:block" aria-hidden />
              <span>{currentUser.points ?? 0}</span>
            </Link>
          ) : (
            <Link href="/login" className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-brand px-3.5 text-sm font-semibold text-on-primary shadow-glow-sm">
              <LogIn className="h-4 w-4" aria-hidden />
              <span>เข้าสู่ระบบ</span>
            </Link>
          )}
        </div>
      </header>

      {/* รายการแจ้งเตือน */}
      {notifOpen && (
        <div
          ref={notifPopoverRef}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label="การแจ้งเตือน"
          className={`animate-popover-down fixed left-3 right-3 top-16 z-50 overflow-hidden rounded-2xl border border-line bg-surface shadow-pop sm:left-auto sm:right-6 sm:w-96 lg:right-auto lg:top-3 ${
            collapsed ? 'lg:left-[100px]' : 'lg:left-[280px]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold text-fg">การแจ้งเตือน</span>
              {unreadNotifCount > 0 && (
                <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-semibold text-on-primary tabular-nums">
                  {unreadNotifCount} ใหม่
                </span>
              )}
            </div>
            {unreadNotifCount > 0 && (
              <button
                onClick={handleMarkAllAsRead}
                className="flex items-center gap-1 text-sm font-medium text-link hover:underline"
                title="ทำเครื่องหมายว่าอ่านแล้วทั้งหมด แล้วล้างออกจากรายการนี้"
              >
                <CheckCheck className="h-4 w-4" aria-hidden />
                ล้างทั้งหมด
              </button>
            )}
          </div>

          <div className="max-h-[min(360px,calc(100dvh-14rem))] divide-y divide-line overflow-y-auto overscroll-contain">
            {visibleNotifications.length === 0 ? (
              <div className="p-8 text-center text-sm text-fg-muted">
                <Bell className="mx-auto mb-2 h-8 w-8" aria-hidden />
                <p>ยังไม่มีการแจ้งเตือน</p>
              </div>
            ) : (
              visibleNotifications.map((item) => {
                const iconInfo = NOTIF_ICON_MAP[item.type] || DEFAULT_NOTIF_ICON;

                return (
                  <div
                    key={item.id}
                    onClick={() => handleMarkAsRead(item.id)}
                    className="flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors hover:bg-surface-2"
                  >
                    <IconTile icon={iconInfo.icon} tone={iconInfo.tone} size="sm" className="mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm text-fg ${item.unread ? 'font-medium' : ''}`}>{item.title}</p>
                      <p className="mt-0.5 text-sm leading-relaxed text-fg-muted">{item.description}</p>
                      <span className="mt-1 inline-block text-xs text-fg-muted">{item.time}</span>
                    </div>
                    {item.unread && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="ยังไม่อ่าน" />}
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-line p-2 text-center">
            <button
              onClick={() => setNotifOpen(false)}
              className="min-h-9 rounded-control px-3 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </div>
      )}

      {/* ฉากหลังตอนเปิดเมนูบนมือถือ */}
      {mobileOpen && <div className="fixed inset-0 z-40 bg-overlay lg:hidden" onClick={closeMobileNav} aria-hidden />}

      {/* ─── แถบเมนูข้าง: การ์ดกระจกลอยห่างขอบจอ 12px (แบบเดิม) · มือถือเป็นลิ้นชักลอยเลื่อนออกมา ─── */}
      <aside
        className={`glass group/sidebar fixed bottom-3 left-3 top-3 z-50 flex w-[272px] flex-col rounded-3xl border border-line shadow-pop transition-[translate,width,visibility] duration-300 lg:z-40 lg:shadow-card ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[256px]'
        } ${navCollapsed ? 'px-2 py-4' : 'p-4'} ${
          // ลอยห่างขอบ 12px + มีเงา — เลื่อนออกแค่ 100% จะยังโผล่ขอบที่ซ้ายจอบนมือถือ
          // ปิดอยู่บนมือถือ = invisible ด้วย: แป้นพิมพ์/โปรแกรมอ่านหน้าจอไม่เข้าไปในเมนูที่มองไม่เห็น (transition visibility → ยังเห็นตอนเลื่อนออก)
          mobileOpen ? 'translate-x-0' : '-translate-x-[calc(100%+2rem)] max-lg:invisible lg:translate-x-0'
        }`}
        aria-label="เมนูหลัก"
      >
        {/* Brand Header */}
        {/* จอกว้าง: กระดิ่งอยู่ในแถบเมนู (ข้างโลโก้ / ใต้โลโก้ตอนย่อ) — เดิมลอยมุมขวาบนแล้วบังการ์ดแรกของทุกหน้าเมื่อไม่มีหัวหน้า */}
        <div className={`mb-6 flex items-center ${navCollapsed ? 'flex-col gap-3' : 'justify-between gap-1'}`}>
          {/* ชื่อ CSMJUConnect ต้องเต็มคำ (ผู้ใช้ทักว่าคำขาด) — โลโก้ 36px + กระดิ่ง 36px เหลือที่ให้ชื่อพอดีในแถบกว้าง 256px */}
          <Link href="/feed" onClick={closeMobileNav} className="flex min-w-0 items-center gap-2">
            {brandMark(navCollapsed ? 'h-10 w-10 rounded-2xl' : 'h-9 w-9 rounded-xl', !navCollapsed)}
          </Link>
          <div className="hidden shrink-0 lg:block" ref={notifBtnDesktopRef}>
            <button
              onClick={() => {
                setNotifOpen((v) => !v);
                setAvatarOpen(false);
              }}
              aria-label={`การแจ้งเตือน${unreadNotifCount > 0 ? ` ${unreadNotifCount} รายการใหม่` : ''}`}
              aria-expanded={notifOpen}
              className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                notifOpen ? 'bg-primary-soft text-primary-soft-fg' : 'text-fg-muted hover:bg-primary-soft hover:text-primary-soft-fg'
              }`}
            >
              <Bell className="h-5 w-5" aria-hidden />
              {unreadNotifCount > 0 && (
                <span aria-hidden className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-xs font-medium leading-none text-white tabular-nums">
                  {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                </span>
              )}
            </button>
          </div>
          <button
            aria-label="ปิดเมนู"
            onClick={closeMobileNav}
            className="flex h-9 w-9 items-center justify-center rounded-full text-fg-muted hover:bg-surface-2 hover:text-fg lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-5 overflow-y-auto">
          <NavSection title="เมนูหลัก" items={MAIN_NAV} pathname={pathname} collapsed={navCollapsed} onNavigate={closeMobileNav} />
          <NavSection title="บัญชีของฉัน" items={navAccountItems} pathname={pathname} collapsed={navCollapsed} onNavigate={closeMobileNav} />
        </nav>

        {/* การ์ดผู้ใช้ไล่สี (แบบเดิม) — กดเพื่อเปิดเมนูผู้ใช้ด้านบนการ์ด (ย่อแถบ = เมนูลอยข้างแถบ) */}
        <div className="relative mt-auto pt-3" ref={avatarRef}>
          {authLoading ? (
            <div className={`animate-pulse rounded-2xl bg-line ${navCollapsed ? 'mx-auto h-12 w-12' : 'h-16 w-full'}`} />
          ) : currentUser ? (
            <>
              {avatarOpen && (
                <div
                  className={`animate-popover-down absolute z-50 rounded-2xl border border-line bg-surface p-2 shadow-pop ${
                    // จอเตี้ย (มือถือแนวนอน) เมนูยาวเกินพื้นที่เหนือการ์ด → จำกัดสูงแล้วเลื่อนในเมนู ไม่ล้นพ้นขอบจอบน
                    navCollapsed ? 'bottom-0 left-full ml-5 w-72' : 'bottom-full left-0 right-0 mb-2 max-h-[calc(100dvh-9rem)] overflow-y-auto overscroll-contain'
                  }`}
                >
                  {navCollapsed && (
                    <div className="mb-1 flex items-center gap-3 border-b border-line px-2 pb-3 pt-1">
                      {avatarNode('h-10 w-10')}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-fg">{currentUser.name}</p>
                        <p className="text-xs text-fg-muted">
                          {currentUser.generation} · {currentUser.points} แต้ม · Lv.{currentUser.level}
                        </p>
                      </div>
                    </div>
                  )}
                  {userMenu}
                </div>
              )}

              <button
                onClick={() => {
                  setAvatarOpen((v) => !v);
                  setNotifOpen(false);
                }}
                aria-expanded={avatarOpen}
                className={`flex w-full items-center gap-2.5 rounded-2xl bg-brand text-left text-white shadow-glow-sm transition-shadow hover:shadow-glow ${
                  navCollapsed ? 'justify-center p-1.5' : 'p-2.5'
                }`}
                title={navCollapsed ? `${currentUser.name} (${currentUser.points} แต้ม)` : undefined}
              >
                <span className="relative shrink-0">
                  {avatarNode('h-9 w-9', 'ring-2 ring-white/50')}
                  <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-white" aria-hidden />
                </span>
                {!navCollapsed && (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold">{currentUser.name}</p>
                        <span className="shrink-0 rounded-full bg-white/20 px-1.5 py-0.5 text-xs font-semibold">Lv.{currentUser.level}</span>
                      </div>
                      <p className="truncate text-xs">
                        {currentUser.generation} · {currentUser.points} แต้ม
                      </p>
                      {currentUser.is_available_for_mentorship && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-xs font-medium">
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden /> ยินดีให้คำแนะนำ
                        </span>
                      )}
                    </div>
                    <ChevronRight className={`h-4 w-4 shrink-0 transition-transform ${avatarOpen ? '-rotate-90' : ''}`} aria-hidden />
                  </>
                )}
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className={`flex min-h-10 items-center justify-center gap-2 rounded-full bg-brand text-sm font-semibold text-on-primary shadow-glow-sm transition-shadow hover:shadow-glow ${navCollapsed ? 'px-2' : 'px-4'}`}
            >
              <LogIn className="h-4 w-4 shrink-0" aria-hidden />
              {!navCollapsed && <span>เข้าสู่ระบบ</span>}
            </Link>
          )}
        </div>

        {/* ปุ่มย่อ/ขยายแถบ (จอกว้าง) */}
        <button
          onClick={() => setCollapsed((v) => !v)}
          title={collapsed ? 'ขยายเมนู' : 'ย่อเมนู'}
          aria-label={collapsed ? 'ขยายเมนู' : 'ย่อเมนู'}
          className="absolute -right-3.5 top-7 z-50 hidden h-7 w-7 items-center justify-center rounded-full border border-line bg-surface text-fg-muted shadow-card transition-colors hover:border-primary/40 hover:text-link lg:flex"
        >
          <ChevronLeft className={`h-4 w-4 transition-transform duration-200 ${collapsed ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      </aside>

      {/* Main Content Area */}
      <div
        data-sidebar={collapsed ? 'collapsed' : 'expanded'}
        className={`group/shell flex min-h-[calc(100dvh-3.5rem)] flex-col transition-[padding] duration-200 lg:min-h-screen ${contentOffset}`}
      >
        <main className="flex-1 px-3.5 py-4 pb-24 sm:px-6 lg:px-8 lg:py-6 lg:pb-10">
          {/* จำกัดความกว้างและจัดกลางจอ — เปิด/ปิดเมนูข้าง ระยะขอบซ้ายขวายังสมดุล ไม่ยืดไปข้างเดียว */}
          <div className="mx-auto w-full max-w-[1480px]">{children}</div>
        </main>
      </div>

      {/* ─── แถบเมนูล่างมือถือ: 4 หน้าหลัก + "เมนู" เปิดลิ้นชักที่มีทุกหน้า (เดิม 7 ปุ่ม ตัวหนังสือ 10px) ─── */}
      <nav
        className="glass fixed inset-x-0 bottom-0 z-40 flex border-t border-line pb-[env(safe-area-inset-bottom)] lg:hidden"
        aria-label="เมนูลัด"
      >
        {BOTTOM_NAV.map((item) => {
          const isActive = isActivePath(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs transition-colors ${
                isActive ? 'font-semibold text-link' : 'text-fg-muted hover:text-fg'
              }`}
            >
              <span
                className={`flex h-7 w-12 items-center justify-center rounded-full transition-[background-color,box-shadow] ${
                  isActive ? 'bg-brand text-on-primary shadow-glow-sm' : ''
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-expanded={mobileOpen}
          className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs transition-colors ${
            !inBottomNav ? 'font-semibold text-link' : 'text-fg-muted hover:text-fg'
          }`}
        >
          <span
            className={`flex h-7 w-12 items-center justify-center rounded-full transition-[background-color,box-shadow] ${
              !inBottomNav ? 'bg-brand text-on-primary shadow-glow-sm' : ''
            }`}
          >
            <Menu className="h-5 w-5" aria-hidden />
          </span>
          <span>เมนู</span>
        </button>
      </nav>
    </div>
  );
}
