'use client';
import { useState, useEffect, useCallback } from 'react';
import { sizedSrc } from '@/lib/image-src';
import {
  Briefcase, GraduationCap, ImageIcon, Sparkles, Mail, MapPin, BadgeCheck, Vote,
  MessageCircle, Star, Lock, Clock, X, AlertTriangle, CheckCircle2, Eye, User as UserIcon,
  Shield, Globe, EyeOff, Edit3, Camera, Upload, Building2, Layers, HeartHandshake, Loader2,
  Quote, Phone, Crown
} from 'lucide-react';
import { LocationPicker } from '@/components/ui/location-picker';
import { Badge, Card, IconTile, PageHeader, SectionHeader, buttonClass, cardClass, cx, inputClass, type TileTone } from '@/components/ui/primitives';
import { FacebookIcon, LineIcon, socialLinkClass } from '@/components/ui/brand-icons';
import { resizeImageToDataUrl } from '@/lib/image-resize';
import { PrivacyToggle } from '@/components/ui/privacy-toggle';
import { ChangePasswordCard } from './change-password-card';
import { SelectMenu } from '@/components/ui/select-menu';
import { MyAlbum } from '@/modules/profile/components/my-album';
import { ModalPortal } from '@/components/ui/modal-portal';
import { FIELD_LIMITS } from '@/lib/field-limits';
import { displayFacebook, displayLineId, facebookProfileUrl, lineAddFriendUrl } from '@/lib/contact-fields';
import { ContentWarningModal, toContentWarning, type ContentWarning } from '@/components/ui/content-warning-modal';
import { formatPhone, formatPhoneInput, PHONE_INPUT_MAX_LENGTH } from '@/lib/phone';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { formatThaiDate } from '@/lib/thai-date';
import { canSelfGraduate, selfGraduationOpensLabel, selfGraduationOpensYearBE, studyYearOf } from '@/lib/student-id';
import { isAlsoAlumni, staffBadge } from '@/lib/member-roles';
import { DualRoleCard } from './dual-role-card';

interface ActivityItem {
  description: string;
  points: number;
  created_at: string;
  /** รหัสเหตุผลในสมุดแต้ม (ms_point_reasons) */
  reason?: string;
}

interface ProfileCardProps {
  user: any;
  /** จำนวนรูปที่มีฉัน / รุ่นที่ปลดล็อก (จาก /api/user/photos) — แท็บอัลบั้มโหลดรายละเอียดเอง (MyAlbum) */
  albumCounts?: { tagged: number; unlocked: number };
  activityLog: ActivityItem[];
  isOwner?: boolean;
  lookupOptions?: { generations: any[]; provinces: any[]; careerTypes: any[] };
  onSaveProfile?: (data: Record<string, any>) => Promise<void>;
  /** โหลดโปรไฟล์ใหม่แบบเงียบ (หลังบันทึกบทบาทที่สอง) — ไม่ส่ง = ไม่แสดงการ์ดบทบาทที่สอง */
  onReload?: () => void | Promise<void>;
}

interface EditProfileForm {
  name: string;
  nickname: string;
  avatarUrl: string;
  position: string;
  company: string;
  bio: string;
  generationOptionId: string;
  provinceOptionId: string;
  workProvinceId: string;
  careerOptionId: string;
  isAvailableForMentorship: boolean;
  facebookUrl: string;
  lineId: string;
  phone: string;
  showContactOnMap: boolean;
}

const POINTS_PER_LEVEL = 20;

type FieldVisibilityKey = 'showEmail' | 'showStudentId' | 'showBirthDate' | 'showFacebook' | 'showLineId';

function readFieldVisibility(user: any): Record<FieldVisibilityKey, boolean> {
  return {
    showEmail: Boolean(user?.show_email ?? user?.showEmail),
    showStudentId: Boolean(user?.show_student_id ?? user?.showStudentId),
    showBirthDate: Boolean(user?.show_birth_date ?? user?.showBirthDate),
    showFacebook: Boolean(user?.show_facebook ?? user?.showFacebook),
    showLineId: Boolean(user?.show_line_id ?? user?.showLineId),
  };
}

function activityIcon(reason = '') {
  if (reason.startsWith('comment_')) return MessageCircle;
  if (reason === 'poll_vote') return Vote;
  if (reason === 'hof_vote') return Star;
  if (reason === 'unlock_generation') return Lock;
  return Sparkles;
}

export type ProfileTab = 'overview' | 'privacy' | 'gallery' | 'activity';

/** วงไอคอนสีอ่อนหน้าแถวข้อมูล — แต่ละหัวข้อมีสีประจำ จำง่าย ไม่จืด (สีจากโทเคน soft + fg คู่กัน) */
const ROW_TONE = {
  primary: 'bg-primary-soft text-primary-soft-fg',
  accent: 'bg-accent-soft text-accent',
  success: 'bg-success-soft text-success-fg',
  warning: 'bg-warning-soft text-warning-fg',
} as const;

function RowIcon({ icon: Icon, tone }: { icon: React.ComponentType<{ className?: string }>; tone: keyof typeof ROW_TONE }) {
  return (
    <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', ROW_TONE[tone])} aria-hidden>
      <Icon className="h-4 w-4" />
    </span>
  );
}

export function ProfileCard({
  user, albumCounts: initialAlbumCounts, activityLog = [], isOwner = false,
  lookupOptions, onSaveProfile, onReload,
}: ProfileCardProps) {
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [albumCounts, setAlbumCounts] = useState(initialAlbumCounts ?? { tagged: 0, unlocked: 0 });
  const handleAlbumCounts = useCallback((tagged: number, unlocked: number) => setAlbumCounts({ tagged, unlocked }), []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ตามค่าที่หน้าโปรไฟล์โหลดมาใหม่
    if (initialAlbumCounts) setAlbumCounts(initialAlbumCounts);
  }, [initialAlbumCounts]);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const [editForm, setEditForm] = useState<EditProfileForm>({
    name: '', nickname: '', avatarUrl: '', position: '', company: '', bio: '',
    generationOptionId: '', provinceOptionId: '', workProvinceId: '', careerOptionId: '',
    isAvailableForMentorship: false, facebookUrl: '', lineId: '', phone: '', showContactOnMap: false,
  });
  const currentYearBE = new Date().getFullYear() + 543;
  // ปุ่ม "ฉันจบการศึกษาแล้ว" กดได้เมื่อรุ่นขึ้นปี 5 แล้ว (ปี 5 ขึ้นไป) — server ตรวจซ้ำใน updateProfile
  const entryYear: number | null = user?.generation_entry_year ?? null;
  const graduationAllowed = canSelfGraduate(entryYear);
  const graduationOpensYear = entryYear != null ? selfGraduationOpensYearBE(entryYear) : null;
  const studyYear = entryYear != null ? studyYearOf(entryYear) : null;
  const [isConfirmingGraduation, setIsConfirmingGraduation] = useState<boolean>(false);
  const [graduationYear, setGraduationYear] = useState<number>(currentYearBE);
  const [isSavingStatus, setIsSavingStatus] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [contentWarning, setContentWarning] = useState<ContentWarning | null>(null);

  const [showHometownOnMap, setShowHometownOnMap] = useState<boolean>(
    Boolean(user?.show_hometown_on_map ?? user?.showHometownOnMap)
  );
  const [showWorkplaceOnMap, setShowWorkplaceOnMap] = useState<boolean>(
    Boolean(user?.show_workplace_on_map ?? user?.showWorkplaceOnMap)
  );
  const [isSavingPrivacy, setIsSavingPrivacy] = useState<boolean>(false);
  const [fieldVisibility, setFieldVisibility] = useState<Record<FieldVisibilityKey, boolean>>(() =>
    readFieldVisibility(user)
  );

  useEffect(() => {
    if (user) {
      setShowHometownOnMap(Boolean(user?.show_hometown_on_map ?? user?.showHometownOnMap));
      setShowWorkplaceOnMap(Boolean(user?.show_workplace_on_map ?? user?.showWorkplaceOnMap));
      setFieldVisibility(readFieldVisibility(user));
    }
  }, [user]);

  /** เปิด/ปิดการแสดงข้อมูลส่วนตัวทีละฟิลด์ — บันทึกทันที ย้อนค่ากลับถ้าบันทึกไม่สำเร็จ */
  async function handleToggleFieldVisibility(key: FieldVisibilityKey, value: boolean) {
    setFieldVisibility((prev) => ({ ...prev, [key]: value }));
    setIsSavingPrivacy(true);
    try {
      const res = await fetch('/api/user/privacy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: value }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setToastMessage({ message: 'บันทึกการตั้งค่าความเป็นส่วนตัวเรียบร้อย', type: 'success' });
      setTimeout(() => setToastMessage(null), 3000);
    } catch (err: any) {
      setFieldVisibility((prev) => ({ ...prev, [key]: !value }));
      setToastMessage({ message: err.message || 'บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', type: 'error' });
      setTimeout(() => setToastMessage(null), 3500);
    } finally {
      setIsSavingPrivacy(false);
    }
  }

  async function handleTogglePrivacy(key: 'showHometownOnMap' | 'showWorkplaceOnMap', value: boolean) {
    const nextHometown = key === 'showHometownOnMap' ? value : showHometownOnMap;
    const nextWorkplace = key === 'showWorkplaceOnMap' ? value : showWorkplaceOnMap;
    // showContactOnMap แก้ในโมดัล "แก้ไขข้อมูล" (คู่กับช่อง Facebook/LINE โดยตรง) ไม่ใช่ที่นี่ —
    // ต้องแนบค่าปัจจุบันไปด้วยเสมอ เพราะ /api/user/privacy เขียนทับทั้ง 3 ฟิลด์ทุกครั้ง
    const currentContact = Boolean(user?.show_contact_on_map ?? user?.showContactOnMap);

    if (key === 'showHometownOnMap') setShowHometownOnMap(value);
    if (key === 'showWorkplaceOnMap') setShowWorkplaceOnMap(value);

    setIsSavingPrivacy(true);
    try {
      const res = await fetch('/api/user/privacy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          showHometownOnMap: nextHometown,
          showWorkplaceOnMap: nextWorkplace,
          showContactOnMap: currentContact,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setToastMessage({ message: 'บันทึกการตั้งค่าความเป็นส่วนตัวบนแผนที่เรียบร้อย', type: 'success' });
        setTimeout(() => setToastMessage(null), 3000);
      } else {
        throw new Error(data.error);
      }
    } catch (err: any) {
      if (key === 'showHometownOnMap') setShowHometownOnMap(!value);
      if (key === 'showWorkplaceOnMap') setShowWorkplaceOnMap(!value);
      setToastMessage({ message: err.message || 'บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', type: 'error' });
      setTimeout(() => setToastMessage(null), 3500);
    } finally {
      setIsSavingPrivacy(false);
    }
  }

  function openEditModal() {
    if (!user) return;
    setEditForm({
      name: user.name || '',
      nickname: user.nickname || '',
      avatarUrl: user.avatar_url || '',
      position: user.position || '',
      company: user.company || '',
      bio: user.bio || '',
      generationOptionId: user.generation_option_id ? String(user.generation_option_id) : '',
      provinceOptionId: user.province_option_id ? String(user.province_option_id) : '',
      workProvinceId: user.work_province_id ? String(user.work_province_id) : '',
      careerOptionId: user.career_option_id ? String(user.career_option_id) : '',
      isAvailableForMentorship: Boolean(user.is_available_for_mentorship),
      facebookUrl: user.facebook_url || '',
      lineId: user.line_id || '',
      phone: formatPhone(user.phone),
      showContactOnMap: Boolean(user.show_contact_on_map),
    });
    setIsEditModalOpen(true);
  }

  function handleAvatarFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (file.size > 15 * 1024 * 1024) {
      setToastMessage({ message: 'ขนาดรูปภาพต้องไม่เกิน 15MB', type: 'error' });
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }
    // ย่อรูปก่อนเก็บลงฟอร์ม — เดิมส่ง base64 ของไฟล์เต็มขนาด (สูงสุด ~2.7MB) ซึ่งเกินเพดาน body
    // ของ nginx (1MB) ทำให้บันทึกโปรไฟล์ไม่ติด
    resizeImageToDataUrl(file)
      .then((dataUrl) => setEditForm((prev) => ({ ...prev, avatarUrl: dataUrl })))
      .catch((err) => {
        setToastMessage({ message: err?.message || 'ไม่สามารถอ่านไฟล์รูปภาพได้', type: 'error' });
        setTimeout(() => setToastMessage(null), 3500);
      });
  }

  async function handleSaveProfileSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!onSaveProfile) return;
    if (!editForm.name.trim()) {
      setToastMessage({ message: 'กรุณากรอกชื่อ-นามสกุล', type: 'error' });
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }

    setIsSavingProfile(true);
    try {
      // สวิตช์ "ให้คนอื่นเห็น" ในโมดัลต้องใช้ได้จริง: แผนที่/โปรไฟล์จะแสดงช่องทางก็ต่อเมื่อเปิดทั้งสวิตช์นี้
      // และ show_facebook / show_line_id (ค่าเริ่มต้นปิด) — เดิมเปิดแค่สวิตช์นี้จึงไม่มีใครเห็นเลย
      // เปิด (ครั้งแรก หรือเพิ่งกรอกช่องใหม่) → เปิดช่องที่กรอกไว้ · ปิด → ซ่อนทั้งสองช่อง · ปิดทีละช่องได้ในแท็บความเป็นส่วนตัว
      // จำค่าเดิมไว้ก่อน (บันทึกเสร็จหน้าเพจโหลดข้อมูลใหม่) และตั้งค่าการแสดง "หลัง" บันทึกโปรไฟล์สำเร็จเท่านั้น
      // — เดิมตั้งก่อน ถ้าบันทึกไม่ผ่าน (LINE/เบอร์ผิดรูปแบบ) สวิตช์แสดงถูกเปิดค้างทั้งที่ข้อมูลไม่ได้บันทึก
      const wasOn = Boolean(user?.show_contact_on_map);
      const hadFb = Boolean(user?.facebook_url);
      const hadLine = Boolean(user?.line_id);
      const on = editForm.showContactOnMap;
      const fb = editForm.facebookUrl.trim();
      const line = editForm.lineId.trim();
      const flags: Record<string, boolean> = {};
      if (on && fb && (!wasOn || !hadFb)) flags.showFacebook = true;
      if (on && line && (!wasOn || !hadLine)) flags.showLineId = true;
      if (!on && wasOn) {
        flags.showFacebook = false;
        flags.showLineId = false;
      }
      await onSaveProfile({
        name: editForm.name.trim(),
        nickname: editForm.nickname.trim(),
        avatarUrl: editForm.avatarUrl,
        position: editForm.position.trim(),
        company: editForm.company.trim(),
        bio: editForm.bio.trim(),
        // อาจารย์ที่ยังไม่ผูกรหัสไม่มีช่องเลือกรุ่น — ไม่ส่งรุ่นไปเลย (รุ่นมาจากรหัสที่แอดมินยืนยันเท่านั้น)
        generationOptionId:
          user.role === 'teacher' && !user.has_student_id ? undefined : editForm.generationOptionId || undefined,
        provinceOptionId: editForm.provinceOptionId || undefined,
        workProvinceId: editForm.workProvinceId || undefined,
        careerOptionId: editForm.careerOptionId || undefined,
        isAvailableForMentorship: editForm.isAvailableForMentorship,
        facebookUrl: editForm.facebookUrl.trim(),
        lineId: editForm.lineId.trim(),
        phone: editForm.phone.trim(),
        showContactOnMap: editForm.showContactOnMap,
      });
      if (Object.keys(flags).length > 0) {
        const res = await fetch('/api/user/privacy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(flags),
        });
        const data = await res.json().catch(() => null);
        if (!data?.success) throw new Error(data?.error || 'บันทึกข้อมูลแล้ว แต่ตั้งค่าการแสดงช่องทางติดต่อไม่สำเร็จ ลองเปิดในแท็บความเป็นส่วนตัว');
        setFieldVisibility((prev) => ({ ...prev, ...flags }));
      }
      setIsEditModalOpen(false);
      setToastMessage({ message: 'บันทึกข้อมูลส่วนตัวเรียบร้อยแล้ว', type: 'success' });
      setTimeout(() => setToastMessage(null), 3000);
    } catch (err: any) {
      // คำไม่เหมาะสม: pop-up กลางจอบอกคำที่ต้องแก้ (ฟอร์มแก้ไขยังเปิดอยู่ให้แก้ต่อได้)
      const warning = toContentWarning(err?.data);
      if (warning) {
        setContentWarning(warning);
      } else {
        setToastMessage({ message: err.message || 'บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', type: 'error' });
        setTimeout(() => setToastMessage(null), 3500);
      }
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function handleChangeStudentStatus(next: 'studying' | 'alumni') {
    if (!onSaveProfile) return;
    setIsSavingStatus(true);
    try {
      await onSaveProfile(next === 'alumni' ? { studentStatus: 'alumni', graduationYear } : { studentStatus: 'studying' });
      setIsConfirmingGraduation(false);
      setToastMessage({
        message: next === 'alumni' ? 'ยินดีด้วยกับการสำเร็จการศึกษา' : 'เปลี่ยนเป็นนักศึกษาปัจจุบันแล้ว',
        type: 'success',
      });
      setTimeout(() => setToastMessage(null), 3000);
    } catch (err: any) {
      setToastMessage({ message: err.message || 'บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', type: 'error' });
      setTimeout(() => setToastMessage(null), 3500);
    } finally {
      setIsSavingStatus(false);
    }
  }

  if (!user) {
    return (
      <Card className="p-8 text-center text-sm text-fg-muted">
        ไม่พบข้อมูลผู้ใช้ (ยังไม่ได้ตั้งค่า session ผู้ใช้ปัจจุบัน)
      </Card>
    );
  }

  // เลเวลคิดจากแต้มสะสมตลอดกาล — ใช้แต้มในเมนูละลายแต้มแล้วเลเวลไม่ลด
  const lifetimePoints: number = user.lifetime_points ?? user.total_points ?? 0;
  const level = Math.floor(lifetimePoints / POINTS_PER_LEVEL) + 1;
  const progressInLevel = lifetimePoints % POINTS_PER_LEVEL;
  const progressPct = Math.round((progressInLevel / POINTS_PER_LEVEL) * 100);

  // บทบาทที่สอง: ป้ายอาจารย์/บุคลากร (ศิษย์เก่าขึ้นเมื่อแอดมินยืนยัน) · อาจารย์ที่ยังไม่ผูกรหัส = ไม่มีรุ่น/สถานะนักศึกษา
  const roleInput = {
    role: user.role,
    staffPosition: user.staff_position,
    dualRoleStatus: user.dual_role_status,
    hasStudentId: user.has_student_id,
  };
  const staffLabel = staffBadge(roleInput);
  const teacherOnly = user.role === 'teacher' && !isAlsoAlumni(roleInput);

  return (
    <div className="mx-auto max-w-5xl space-y-6 animate-slide-up relative">
      {/* Floating Toast Notification — ล่างกลางจอแบบเดียวกับหน้าอื่น (มุมขวาบนเป็นที่ของปุ่มแจ้งเตือน) */}
      {toastMessage && (
        <div
          role="status"
          className="fixed inset-x-3 bottom-24 z-50 mx-auto flex max-w-sm items-start gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-pop animate-slide-up lg:bottom-6"
        >
          {toastMessage.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success-fg" aria-hidden />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger-fg" aria-hidden />
          )}
          <span className="text-sm font-medium text-fg">{toastMessage.message}</span>
        </div>
      )}

      {/* ─── 1. h1 สำหรับโปรแกรมอ่านหน้าจอ (ไม่มีแถวหัวหน้าที่มองเห็น) ─── */}
      {/* ดูโปรไฟล์คนอื่น (/profile/[id]) ไม่ใช่ "ของฉัน" — เดิมขึ้นหัวข้อเดียวกันทุกกรณี · ปุ่มแก้ไขย้ายไปอยู่ในการ์ดโปรไฟล์ด้านล่าง */}
      <PageHeader title={isOwner ? 'โปรไฟล์ของฉัน' : `โปรไฟล์ของ ${user?.nickname || user?.name || 'สมาชิก'}`} />

      {/* ─── HERO: แถบปกไล่สี + รูปโปรไฟล์ซ้อนขอบ + ชื่อ/ตำแหน่ง/ป้าย (ข้อมูลชุดเดียวกับในการ์ดด้านล่าง) ─── */}
      <section className={cx(cardClass, 'overflow-hidden')} aria-label="ข้อมูลโดยย่อ">
        <div className="relative h-24 bg-vivid sm:h-32" aria-hidden>
          {/* แสงนุ่มบนแถบปก (ตกแต่งล้วน) */}
          <span className="absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/20 blur-2xl" />
          <span className="absolute -bottom-20 left-1/4 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
        </div>
        <div className="flex flex-col items-center gap-3 px-4 pb-5 text-center sm:flex-row sm:items-end sm:gap-5 sm:px-6 sm:text-left">
          <div className="relative -mt-12 shrink-0 sm:-mt-14">
            {user.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={sizedSrc(user.avatar_url, 112)}
                width={112}
                height={112}
                alt={user.name}
                className="h-24 w-24 rounded-full bg-surface-2 object-cover shadow-card ring-4 ring-surface sm:h-28 sm:w-28"
              />
            ) : (
              <div className="flex h-24 w-24 select-none items-center justify-center rounded-full bg-brand text-3xl font-bold text-on-primary shadow-card ring-4 ring-surface sm:h-28 sm:w-28">
                {user.name?.charAt(0)?.toUpperCase() ?? '?'}
              </div>
            )}
            <Badge tone="brand" className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap font-semibold ring-2 ring-surface">
              Lv.{level}
            </Badge>
          </div>
          <div className="min-w-0 flex-1 sm:pb-1">
            <h2 className="break-words text-xl font-bold text-fg sm:text-2xl">{user.name}</h2>
            {(user.position || user.company) && (
              <p className="mt-0.5 break-words text-sm text-fg-muted">
                {user.position}
                {user.position && user.company ? ' · ' : ''}
                {user.company}
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
              {teacherOnly ? (
                <Badge tone="warning">{staffLabel}</Badge>
              ) : (
                <>
                  <Badge tone="primary">
                    <GraduationCap className="h-3.5 w-3.5" aria-hidden />
                    {user.generation || 'ยังไม่ระบุรุ่น'}
                  </Badge>
                  <Badge tone={user.student_status === 'alumni' ? 'success' : 'accent'}>
                    {user.student_status === 'alumni' ? 'ศิษย์เก่า' : 'นักศึกษาปัจจุบัน'}
                  </Badge>
                </>
              )}
              {/* ป้ายบทบาทที่สอง (ยืนยันแล้วเท่านั้น — src/lib/member-roles.ts) */}
              {staffLabel && !teacherOnly && (
                <Badge tone="warning" className="whitespace-nowrap">
                  <Building2 className="h-3.5 w-3.5" aria-hidden />
                  {staffLabel}ในสาขา
                </Badge>
              )}
              {user.leader_generation && (
                <Badge tone="warning" className="whitespace-nowrap">
                  <Crown className="h-3.5 w-3.5" aria-hidden />
                  Head {user.leader_generation}
                </Badge>
              )}
            </div>
          </div>
          {isOwner && onSaveProfile && (
            <button type="button" onClick={openEditModal} className={buttonClass('primary', 'md', 'shrink-0 sm:mb-1')}>
              <Edit3 className="h-4 w-4" aria-hidden />
              <span>แก้ไขข้อมูล</span>
            </button>
          )}
        </div>
      </section>

      {/* ─── 2. TAB NAVIGATION BAR ─── */}
      {/* แท็บแคปซูล: เลือกอยู่ = พื้นไล่สีแบรนด์ + แสงเรือง · จำนวนคอลัมน์ตามจำนวนแท็บ (ดูโปรไฟล์คนอื่นมี 2 แท็บ: ข้อมูลส่วนตัว · กิจกรรม) */}
      <div
        role="tablist"
        aria-label="ส่วนของโปรไฟล์"
        className={cx(
          'grid gap-1 rounded-[22px] border border-line bg-surface p-1.5 shadow-card sm:rounded-full',
          // เจ้าของ 4 แท็บ: มือถือ 2×2 · ดูโปรไฟล์คนอื่น 2 แท็บ (ความเป็นส่วนตัว/อัลบั้มเป็นของเจ้าของเท่านั้น)
          isOwner ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'
        )}
      >
        {[
          { id: 'overview' as const, label: 'ข้อมูลส่วนตัว', icon: UserIcon },
          // การตั้งค่าความเป็นส่วนตัวเป็นของเจ้าของเท่านั้น — คนอื่นกดสวิตช์ได้แต่ไม่มีความหมาย (API ผูกกับผู้ล็อกอิน)
          { id: 'privacy' as const, label: 'ความเป็นส่วนตัว', icon: Shield, ownerOnly: true },
          {
            id: 'gallery' as const,
            label: 'อัลบั้มของฉัน',
            shortLabel: 'อัลบั้ม',
            icon: ImageIcon,
            badge: `${albumCounts.tagged}`,
            ownerOnly: true,
          },
          {
            id: 'activity' as const,
            label: 'กิจกรรม & แต้ม',
            shortLabel: 'กิจกรรม',
            icon: Sparkles,
            badge: `${lifetimePoints}`,
          },
        ]
          // อัลบั้ม/ความเป็นส่วนตัวเป็นของส่วนตัว — ดูโปรไฟล์คนอื่นไม่เห็นแท็บเหล่านี้
          .filter((tab) => !('ownerOnly' in tab) || isOwner)
          .map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-center text-sm font-semibold transition-[background-color,box-shadow,color] duration-200 sm:gap-2 sm:px-3 ${
                isActive ? 'bg-brand text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              {/* ชื่อเต็มยาวเกินช่องบนมือถือ (2 คอลัมน์) จนถูกตัดเป็น "อัลบั้มของ…" — ใช้ชื่อสั้นแทน */}
              <span className="truncate sm:hidden">{'shortLabel' in tab ? tab.shortLabel : tab.label}</span>
              <span className="truncate hidden sm:inline">{tab.label}</span>
              {tab.badge && (
                // บนแท็บที่เลือก (พื้นไล่สี) ใช้ป้ายพื้น surface ตัวม่วงเข้ม — อ่านได้ทั้งสองโหมด
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                    isActive ? 'bg-surface text-primary-soft-fg' : 'bg-surface-2 text-fg-muted'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ════════════════════════════════════════════════════════════════
          TAB 1: ข้อมูลส่วนตัว (OVERVIEW)
      ════════════════════════════════════════════════════════════════ */}
      {activeTab === 'overview' && (
        <div className="space-y-4 animate-fade-in">
          {/* 2 การ์ดคู่กัน — แถวข้อมูลในการ์ดแบ่งด้วยเส้นคั่น ไม่ซ้อนกล่อง */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* การ์ดที่ 1: ข้อมูลส่วนตัว & การศึกษา (รูป/ชื่อ/เลเวลอยู่ในแถบปกด้านบนแล้ว) */}
            <section className={cx(cardClass, 'p-4 sm:p-5')}>
              <div>
                <SectionHeader title="ข้อมูลส่วนตัว & การศึกษา" icon={GraduationCap} tone="blue" className="border-b border-line pb-3" />

                <div className="divide-y divide-line text-sm">
                  <div className="py-3 flex items-start gap-3">
                    <RowIcon icon={Mail} tone="primary" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-medium text-fg-muted">อีเมลติดต่อ</dt>
                      <dd className="mt-0.5 break-words text-sm text-fg">{user.email ?? '-'}</dd>
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <RowIcon icon={BadgeCheck} tone="success" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-medium text-fg-muted">รหัสนักศึกษา</dt>
                      <dd className="mt-0.5 text-sm tabular-nums text-fg">{user.student_id ?? '-'}</dd>
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <RowIcon icon={GraduationCap} tone="warning" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-medium text-fg-muted">รุ่นการศึกษา & สถานะ</dt>
                      <dd className="mt-0.5 text-sm text-fg">
                        {teacherOnly ? (
                          staffLabel
                        ) : (
                          <>
                            {user.generation || 'ยังไม่ระบุ'} • {user.student_status === 'alumni' ? 'ศิษย์เก่า' : 'นักศึกษาปัจจุบัน'}
                            {user.student_status === 'alumni' && user.expected_graduation_year ? ` (จบปี ${user.expected_graduation_year})` : ''}
                          </>
                        )}
                      </dd>
                      {/* ป้ายบทบาทที่สอง (อาจารย์/บุคลากรในสาขา) และ Head ของรุ่นอยู่ในแถบปกด้านบน (แถวป้ายใต้ชื่อ) */}

                      {/* เจ้าของโปรไฟล์ยืนยันสถานะเอง — ระบบไม่เปลี่ยนให้อัตโนมัติ (อาจารย์ที่ยังไม่ผูกรหัสนักศึกษาไม่มีสถานะนี้) */}
                      {isOwner && onSaveProfile && !teacherOnly && user.student_status !== 'alumni' && !isConfirmingGraduation && (
                        <div className="mt-2">
                          {graduationAllowed ? (
                            <>
                              {user.expected_graduation_year && user.expected_graduation_year <= currentYearBE && (
                                <p className="mb-1.5 text-xs text-fg-muted">
                                  ถึงปีที่คาดว่าจะจบ ({user.expected_graduation_year}) แล้ว ถ้าสำเร็จการศึกษาแล้วกดยืนยันได้เลย
                                </p>
                              )}
                              <button
                                type="button"
                                onClick={() => setIsConfirmingGraduation(true)}
                                className={buttonClass('secondary', 'sm')}
                              >
                                <GraduationCap className="h-4 w-4" aria-hidden /> ฉันจบการศึกษาแล้ว
                              </button>
                            </>
                          ) : (
                            // ยังไม่ถึงปี 5: โชว์ปุ่มแต่กดไม่ได้ พร้อมบอกว่ากดได้ตั้งแต่เมื่อไหร่
                            <>
                              <button
                                type="button"
                                disabled
                                aria-describedby="graduation-locked-hint"
                                className={buttonClass('secondary', 'sm')}
                              >
                                <GraduationCap className="h-4 w-4" aria-hidden /> ฉันจบการศึกษาแล้ว
                              </button>
                              <p id="graduation-locked-hint" className="mt-1.5 text-xs text-fg-muted">
                                {graduationOpensYear == null
                                  ? 'ระบุรุ่นในโปรไฟล์ก่อน จึงจะยืนยันการจบการศึกษาได้'
                                  : `กดได้เมื่อรุ่นของคุณขึ้นปี 5 (ตั้งแต่ ${selfGraduationOpensLabel(entryYear!)})${
                                      studyYear != null && studyYear >= 1 ? ` · ตอนนี้ปี ${studyYear}` : ''
                                    }`}
                              </p>
                            </>
                          )}
                        </div>
                      )}

                      {isOwner && onSaveProfile && !teacherOnly && isConfirmingGraduation && (
                        <div className="mt-2 space-y-3 rounded-control bg-surface-2 p-3">
                          <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg">
                            <span id="graduation-year-label">จบการศึกษาปี พ.ศ.</span>
                            {/* ปีที่จบเลือกได้ตั้งแต่ปีที่รุ่นขึ้นปี 5 ถึงปีนี้ (ย้อนไม่เกิน 10 ปี) */}
                            <SelectMenu
                              aria-labelledby="graduation-year-label"
                              className="w-32"
                              triggerClassName={cx(inputClass, 'tabular-nums')}
                              menuMinWidth={128}
                              value={String(graduationYear)}
                              onChange={(v) => setGraduationYear(Number(v))}
                              options={Array.from({ length: 10 }, (_, i) => currentYearBE - i)
                                .filter((y) => graduationOpensYear == null || y >= graduationOpensYear)
                                .map((y) => ({ value: String(y), label: String(y) }))}
                            />
                          </div>
                          <p className="text-xs text-fg-muted">
                            เมื่อเป็นศิษย์เก่า คุณจะถูกเสนอชื่อใน Hall of Fame และแสดงเป็นศิษย์เก่าบนแผนที่และหนังสือรุ่น
                          </p>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={isSavingStatus}
                              onClick={() => handleChangeStudentStatus('alumni')}
                              className={buttonClass('primary', 'sm')}
                            >
                              {isSavingStatus ? 'กำลังบันทึก...' : 'ยืนยัน'}
                            </button>
                            <button
                              type="button"
                              disabled={isSavingStatus}
                              onClick={() => setIsConfirmingGraduation(false)}
                              className={buttonClass('secondary', 'sm')}
                            >
                              ยกเลิก
                            </button>
                          </div>
                        </div>
                      )}

                      {isOwner && onSaveProfile && !teacherOnly && user.student_status === 'alumni' && (
                        <button
                          type="button"
                          disabled={isSavingStatus}
                          onClick={() => handleChangeStudentStatus('studying')}
                          className="-mx-1 mt-0.5 inline-flex min-h-9 items-center px-1 text-left text-xs text-fg-muted underline underline-offset-2 hover:text-fg disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          ยังไม่จบ? เปลี่ยนกลับเป็นนักศึกษาปัจจุบัน
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <RowIcon icon={MapPin} tone="accent" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-medium text-fg-muted">จังหวัดภูมิลำเนา</dt>
                      <dd className="mt-0.5 text-sm text-fg">{user.province ?? 'กรุงเทพมหานคร'}</dd>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* การ์ดที่ 2: ข้อมูลอาชีพ & สถานที่ทำงาน (ตำแหน่ง · บริษัท แสดงในแถบปกด้านบนด้วย) */}
            <section className={cx(cardClass, 'p-4 sm:p-5')}>
              <div>
                <SectionHeader title="อาชีพ & การทำงาน" icon={Briefcase} tone="cyan" className="border-b border-line pb-3" />

                <div className="divide-y divide-line text-sm">
                  <div className="py-3 flex items-start gap-3">
                    <RowIcon icon={Briefcase} tone="primary" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-medium text-fg-muted">ตำแหน่งงาน</dt>
                      <dd className="mt-0.5 break-words text-sm text-fg">{user.position ?? 'ยังไม่ระบุตำแหน่ง'}</dd>
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <RowIcon icon={Building2} tone="accent" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-medium text-fg-muted">บริษัท / สถานที่ทำงาน</dt>
                      <dd className="mt-0.5 break-words text-sm text-fg">{user.company ?? 'ยังไม่ระบุบริษัท'}</dd>
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <RowIcon icon={MapPin} tone="success" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-medium text-fg-muted">ประเภทสายงาน & พื้นที่ทำงาน</dt>
                      <dd className="mt-0.5 text-sm text-fg">
                        {user.career_type ? `${user.career_type}` : 'สายงานทั่วไป'} • {user.work_province ?? user.province ?? 'กรุงเทพมหานคร'}
                      </dd>
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <RowIcon icon={Quote} tone="warning" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-medium text-fg-muted">เกี่ยวกับฉัน</dt>
                      <dd className="mt-0.5 break-words text-sm italic leading-relaxed text-fg">
                        {user.bio ? `"${user.bio}"` : 'ยังไม่มีข้อความแนะนำตัว'}
                      </dd>
                    </div>
                  </div>
                  {(displayFacebook(user.facebook_url) || displayLineId(user.line_id)) && (
                    <div className="py-3 flex items-start gap-3">
                      <RowIcon icon={MessageCircle} tone="primary" />
                      <div className="min-w-0 flex-1">
                        <dt className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-fg-muted">
                          <span>ช่องทางติดต่อ</span>
                          {isOwner && (
                            <Badge tone={Boolean(user.show_contact_on_map) ? 'success' : 'neutral'}>
                              {Boolean(user.show_contact_on_map) ? 'แสดงบนแผนที่' : 'ซ่อนจากแผนที่'}
                            </Badge>
                          )}
                        </dt>
                        <dd className="mt-1.5 flex flex-wrap items-center gap-2">
                          {/* กดได้จริง: Facebook เปิดโปรไฟล์ · LINE เปิดหน้าเพิ่มเพื่อน (ค่าที่ผิดรูปแบบไม่แสดง)
                              โลโก้และขอบเป็นสีแบรนด์จริง (brand-icons) + มีข้อความกำกับเสมอ */}
                          {displayFacebook(user.facebook_url) && (
                            <a
                              href={facebookProfileUrl(displayFacebook(user.facebook_url)!)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={socialLinkClass('facebook', 'max-w-full')}
                            >
                              <FacebookIcon className="h-5 w-5" /> <span className="truncate">เปิด Facebook</span>
                            </a>
                          )}
                          {displayLineId(user.line_id) && (
                            <a
                              href={lineAddFriendUrl(displayLineId(user.line_id)!)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={socialLinkClass('line', 'max-w-full')}
                            >
                              <LineIcon className="h-5 w-5" /> <span className="truncate">LINE: {displayLineId(user.line_id)}</span>
                            </a>
                          )}
                        </dd>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* บทบาทที่สอง (อาจารย์/บุคลากร · ศิษย์เก่า) — เจ้าของขอเอง แอดมินยืนยัน · key: เริ่มใหม่ตามข้อมูลที่โหลดมาล่าสุด */}
          {isOwner && onReload && (
            <DualRoleCard
              key={`${user.role}|${user.staff_position ?? ''}|${user.dual_role_status ?? ''}|${user.pending_student_id ?? ''}|${user.has_student_id ? 1 : 0}`}
              role={user.role}
              studentStatus={user.student_status}
              staffPosition={user.staff_position ?? null}
              dualRoleStatus={user.dual_role_status ?? null}
              pendingStudentId={user.pending_student_id ?? null}
              hasStudentId={Boolean(user.has_student_id)}
              generation={user.generation || null}
              onChanged={onReload}
              onNotify={(message, type) => {
                setToastMessage({ message, type });
                setTimeout(() => setToastMessage(null), type === 'success' ? 3000 : 3500);
              }}
            />
          )}

          {/* สรุปสถิติภาพรวม 4 กล่องเท่ากัน — กล่องไอคอนสีประจำ + ตัวเลขใหญ่ไล่สี (หน่วยตัวเล็กสีรอง) */}
          <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {(
              [
                { icon: Sparkles, tone: 'amber', label: 'คะแนนสะสม', value: lifetimePoints, unit: 'แต้ม', note: isOwner ? `คงเหลือใช้ได้ ${user.total_points ?? 0} แต้ม` : null },
                { icon: BadgeCheck, tone: 'emerald', label: 'ระดับผู้ใช้งาน', value: `Lv.${level}`, unit: '', note: null },
                { icon: ImageIcon, tone: 'cyan', label: 'รูปที่มีคุณ', value: albumCounts.tagged, unit: 'รูป', note: null },
                { icon: Lock, tone: 'pink', label: 'คลังภาพที่ปลดล็อก', value: albumCounts.unlocked, unit: 'รุ่น', note: null },
              ] satisfies { icon: typeof Lock; tone: TileTone; label: string; value: number | string; unit: string; note: string | null }[]
            ).map((s) => (
              <div key={s.label} className={cx(cardClass, 'flex items-center gap-3 p-4')}>
                <IconTile icon={s.icon} tone={s.tone} />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-fg-muted">{s.label}</p>
                  <p className="text-xl font-bold leading-tight tabular-nums">
                    <span className="text-gradient">{s.value}</span>
                    {s.unit && <span className="ml-1 text-sm font-semibold text-fg-muted">{s.unit}</span>}
                  </p>
                  {s.note && <p className="text-xs text-fg-muted">{s.note}</p>}
                </div>
              </div>
            ))}
          </section>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          TAB 2: ความเป็นส่วนตัวบนแผนที่ (PRIVACY)
      ════════════════════════════════════════════════════════════════ */}
      {activeTab === 'privacy' && (
        <div className="space-y-4 animate-fade-in">
          {isOwner && (
            <section className={cx(cardClass, 'space-y-5 p-4 sm:p-5')}>
              <div className="flex items-center gap-3 border-b border-line pb-4">
                <IconTile icon={Eye} tone="blue" />
                <div>
                  <h3 className="text-lg font-bold text-fg">ข้อมูลส่วนตัวที่สมาชิกคนอื่นเห็น</h3>
                  <p className="text-sm text-fg-muted">
                    แสดง = สมาชิกคนอื่นเห็นในหน้าโปรไฟล์ของคุณ · ซ่อน = เห็นเฉพาะคุณและผู้ดูแลระบบ
                  </p>
                </div>
              </div>
              <ul className="divide-y divide-line">
                {(
                  [
                    { key: 'showEmail', label: 'อีเมล', value: user.email },
                    { key: 'showStudentId', label: 'รหัสนักศึกษา', value: user.student_id },
                    { key: 'showBirthDate', label: 'วันเกิด', value: formatThaiDate(user.birth_date), hint: 'วิดเจ็ตอวยพรหน้าฟีดแสดงแค่วัน/เดือน' },
                    { key: 'showFacebook', label: 'Facebook', value: user.facebook_url },
                    { key: 'showLineId', label: 'LINE ID', value: user.line_id },
                  ] as const
                ).map((field) => (
                  <li key={field.key} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-fg">{field.label}</p>
                      <p className="break-words text-sm text-fg-muted">
                        {field.value ? String(field.value) : 'ยังไม่ได้กรอก'}
                        {'hint' in field && field.hint ? ` · ${field.hint}` : ''}
                      </p>
                    </div>
                    <PrivacyToggle
                      size="md"
                      fieldLabel={field.label}
                      visible={fieldVisibility[field.key]}
                      disabled={isSavingPrivacy}
                      onChange={(next) => handleToggleFieldVisibility(field.key, next)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className={cx(cardClass, 'space-y-5 p-4 sm:p-5')}>
            <div className="flex items-center gap-3 border-b border-line pb-4">
              <IconTile icon={Shield} tone="emerald" />
              <div>
                <h3 className="text-lg font-bold text-fg">การตั้งค่าความเป็นส่วนตัวบนแผนที่</h3>
                <p className="text-sm text-fg-muted">
                  ควบคุมการปักหมุดตำแหน่งของคุณในระบบแผนที่เครือข่ายศิษย์เก่าทั่วประเทศ
                </p>
              </div>
            </div>

            {/* แถวตั้งค่าแบ่งด้วยเส้นคั่น (เดิมเป็นกล่องซ้อนในการ์ด) */}
            <div className="divide-y divide-line">
              {/* Toggle แสดงภูมิลำเนาบนแผนที่ */}
              <div className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 items-start gap-3">
                  <RowIcon icon={MapPin} tone="accent" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fg">แสดงภูมิลำเนาบนแผนที่</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-fg-muted">
                      อนุญาตให้ศิษย์เก่าเห็นจังหวัดบ้านเกิดของคุณในแท็บ &ldquo;ภูมิลำเนา&rdquo;
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {showHometownOnMap ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-success-fg">
                          <Globe className="h-3.5 w-3.5" aria-hidden /> กำลังแสดง ({user.province || 'กรุงเทพมหานคร'})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-fg-muted">
                          <EyeOff className="h-3.5 w-3.5" aria-hidden /> ซ่อนจากแผนที่
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showHometownOnMap}
                  aria-label="แสดงภูมิลำเนาบนแผนที่"
                  disabled={isSavingPrivacy}
                  onClick={() => handleTogglePrivacy('showHometownOnMap', !showHometownOnMap)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors before:absolute before:-inset-2.5 before:content-[''] disabled:cursor-not-allowed disabled:opacity-50 ${
                    showHometownOnMap ? 'border-primary bg-primary' : 'border-control bg-surface-2'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4.5 w-4.5 rounded-full transition-transform ${
                      showHometownOnMap ? 'translate-x-5 bg-on-primary' : 'translate-x-0 bg-fg-muted'
                    }`}
                  />
                </button>
              </div>

              {/* Toggle แสดงจังหวัดที่ทำงานบนแผนที่ */}
              <div className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 items-start gap-3">
                  <RowIcon icon={Briefcase} tone="primary" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fg">แสดงที่ทำงานบนแผนที่</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-fg-muted">
                      อนุญาตให้ศิษย์เก่าเห็นจังหวัดที่ทำงานของคุณในแท็บ &ldquo;ที่ทำงานศิษย์เก่า&rdquo;
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {showWorkplaceOnMap ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-success-fg">
                          <Globe className="h-3.5 w-3.5" aria-hidden /> กำลังแสดงบนแผนที่
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-fg-muted">
                          <EyeOff className="h-3.5 w-3.5" aria-hidden /> ซ่อนจากแผนที่
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showWorkplaceOnMap}
                  aria-label="แสดงที่ทำงานบนแผนที่"
                  disabled={isSavingPrivacy}
                  onClick={() => handleTogglePrivacy('showWorkplaceOnMap', !showWorkplaceOnMap)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors before:absolute before:-inset-2.5 before:content-[''] disabled:cursor-not-allowed disabled:opacity-50 ${
                    showWorkplaceOnMap ? 'border-primary bg-primary' : 'border-control bg-surface-2'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4.5 w-4.5 rounded-full transition-transform ${
                      showWorkplaceOnMap ? 'translate-x-5 bg-on-primary' : 'translate-x-0 bg-fg-muted'
                    }`}
                  />
                </button>
              </div>

              {/* ช่องทางติดต่อ (Facebook/LINE) แก้ไขและเปิด/ปิดการแสดงผลรวมกันในโมดัล "แก้ไขข้อมูล" แทน
                  เพราะควบคู่กับการกรอกข้อมูลโดยตรง ไม่แยกเป็นอีกแท็บเพื่อไม่ให้พลาดตั้งค่า */}
              {isOwner && onSaveProfile && (
                <button
                  type="button"
                  onClick={openEditModal}
                  className="group flex w-full items-center justify-between gap-4 py-3 text-left first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <RowIcon icon={MessageCircle} tone="success" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-fg group-hover:underline">ช่องทางติดต่อ (Facebook / LINE)</p>
                      <p className="mt-0.5 text-sm text-fg-muted">
                        {user?.facebook_url || user?.line_id
                          ? `กำลัง${Boolean(user?.show_contact_on_map ?? user?.showContactOnMap) ? 'แสดง' : 'ซ่อนจาก'}แผนที่ • แก้ไขได้ในปุ่ม "แก้ไขข้อมูล"`
                          : 'ยังไม่ได้กรอก • เพิ่มได้ในปุ่ม "แก้ไขข้อมูล"'}
                      </p>
                    </div>
                  </div>
                  <Edit3 className="h-4 w-4 shrink-0 text-fg-muted transition-colors group-hover:text-fg" aria-hidden />
                </button>
              )}
            </div>

            <div className="flex items-start gap-2 rounded-control bg-primary-soft px-3 py-2.5 text-primary-soft-fg">
              <Shield className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p className="text-sm leading-relaxed">
                <strong className="font-semibold">ความปลอดภัยของข้อมูล:</strong> ตำแหน่งของคุณจะแสดงเฉพาะระดับจังหวัดเท่านั้น ไม่มีการแสดงที่อยู่บ้านเลขที่หรือสถานที่ทำงานแบบละเอียด และระบบจะบันทึกการตั้งค่าของคุณทันทีโดยอัตโนมัติ
              </p>
            </div>
          </section>

          {isOwner && <ChangePasswordCard />}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          TAB 3: อัลบั้มของฉัน (GALLERY)
      ════════════════════════════════════════════════════════════════ */}
      {activeTab === 'gallery' && isOwner && <MyAlbum onCountsChange={handleAlbumCounts} />}

      {/* ════════════════════════════════════════════════════════════════
          TAB 4: กิจกรรม & แต้มสะสม (ACTIVITY)
      ════════════════════════════════════════════════════════════════ */}
      {activeTab === 'activity' && (
        <div className="space-y-4 animate-fade-in">
          {/* Level Progress Card */}
          <section className={cx(cardClass, 'space-y-4 p-4 sm:p-5')}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <IconTile icon={Sparkles} tone="amber" size="lg" />
                <div>
                  <h3 className="text-lg font-bold text-fg">ระดับของคุณ: Level {level}</h3>
                  <p className="text-sm text-fg-muted">
                    สะสมอีก <span className="font-semibold tabular-nums text-fg">{POINTS_PER_LEVEL - progressInLevel}</span> แต้มเพื่อเลื่อนสู่ Level {level + 1}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <span className="text-2xl font-bold tabular-nums">
                  <span className="text-gradient">{lifetimePoints}</span>
                </span>{' '}
                <span className="text-sm font-semibold text-fg-muted">แต้มสะสม</span>
                <p className="text-xs text-fg-muted">ความคืบหน้า {progressPct}%</p>
              </div>
            </div>

            {/* แถบเลเวล: ไล่สีสด (ตกแต่ง ไม่มีตัวหนังสือทับ) */}
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-vivid transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </section>

          {/* Activity log */}
          <section className={cx(cardClass, 'space-y-4 p-4 sm:p-5')}>
            <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
              <div className="flex min-w-0 items-center gap-3">
                <IconTile icon={Clock} tone="brand" />
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-fg">ประวัติกิจกรรมและคะแนนล่าสุด</h3>
                  <p className="text-sm text-fg-muted">บันทึกกิจกรรมการมีส่วนร่วมในระบบ</p>
                </div>
              </div>
              <Badge className="shrink-0 tabular-nums">ทั้งหมด {activityLog.length} รายการ</Badge>
            </div>

            {/* รายการแบ่งด้วยเส้นคั่น (เดิมเป็นกล่องมีกรอบซ้อนในการ์ดทีละรายการ) */}
            <div className="divide-y divide-line">
              {activityLog.length === 0 && (
                <p className="rounded-control bg-surface-2 px-4 py-8 text-center text-sm text-fg-muted">
                  ยังไม่มีกิจกรรม ลองไปคอมเมนต์ โหวตโพล หรือตอบคำถามปลดล็อกรูปดูสิ
                </p>
              )}
              {activityLog.slice(0, 15).map((item, i) => {
                const Icon = activityIcon(item.reason);
                return (
                  <div key={i} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-soft-fg">
                      <Icon className="h-5 w-5" aria-hidden />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-medium text-fg">{item.description}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-fg-muted">
                        <Clock className="h-3.5 w-3.5" aria-hidden /> {new Date(item.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                    {item.points > 0 && (
                      <Badge tone="warning" className="shrink-0 whitespace-nowrap tabular-nums">
                        +{item.points} แต้ม
                      </Badge>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* ===== EDIT PROFILE MODAL ===== */}
      {/* มือถือเป็นแผ่นเลื่อนขึ้นจากล่าง จอใหญ่อยู่กลางจอ · หัวและปุ่มบันทึกอยู่กับที่ เลื่อนเฉพาะเนื้อหาฟอร์ม */}
      {isEditModalOpen && (
        <ModalPortal onClose={() => !isSavingProfile && setIsEditModalOpen(false)}>
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-overlay animate-fade-in sm:items-center sm:p-4"
            onClick={() => !isSavingProfile && setIsEditModalOpen(false)}
          >
            {/* กรอบป๊อปอัป = dialog (มีชื่อจากหัวข้อ) · ฟอร์มอยู่ข้างใน หัว/ปุ่มบันทึกอยู่กับที่ เลื่อนเฉพาะเนื้อหา */}
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="profile-edit-title"
              className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-pop animate-slide-up sm:rounded-2xl"
              onClick={(e) => e.stopPropagation()}
            >
            <form onSubmit={handleSaveProfileSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
                <div className="flex items-center gap-3">
                  <IconTile icon={Edit3} tone="brand" />
                  <div>
                    <h3 id="profile-edit-title" className="text-lg font-bold text-fg">แก้ไขข้อมูลส่วนตัว</h3>
                    <p className="text-sm text-fg-muted">ข้อมูลนี้จะแสดงบนหน้าโปรไฟล์ วอลล์ และหนังสือรุ่น</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSavingProfile}
                  onClick={() => setIsEditModalOpen(false)}
                  aria-label="ปิด"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
                {/* Avatar — กลุ่มแรกของฟอร์ม ไม่มีกรอบซ้อน */}
                <div className="space-y-3">
                  <label className="flex items-center gap-1.5 text-sm font-medium text-fg">
                    <Camera className="h-4 w-4 text-fg-muted" aria-hidden /> รูปโปรไฟล์
                  </label>
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <img
                      src={editForm.avatarUrl || DEFAULT_AVATAR}
                      alt="ตัวอย่างรูปโปรไฟล์"
                      className="h-16 w-16 shrink-0 rounded-full bg-surface-2 object-cover ring-4 ring-primary-soft"
                    />
                    {/* อัปโหลดรูปตัวเองได้อย่างเดียว — เลิกรูปตัวเลือก/วางลิงก์ (src/lib/avatar-policy.ts) */}
                    <div className="flex-1 w-full space-y-2.5">
                      <p className="text-sm text-fg-muted">
                        ใช้รูปของคุณเองที่เห็นหน้าชัด เพื่อนในรุ่นจะได้จำได้
                      </p>
                      {/* input เป็น sr-only (ไม่ใช่ hidden) เพื่อให้กด Tab มาโฟกัสแล้วเลือกไฟล์ได้ด้วยคีย์บอร์ด */}
                      <label
                        className={buttonClass(
                          'secondary',
                          'md',
                          'cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                        )}
                      >
                        <Upload className="h-4 w-4" aria-hidden />
                        <span>เปลี่ยนรูป (อัปโหลดจากเครื่อง)</span>
                        <input type="file" accept="image/*" onChange={handleAvatarFileUpload} className="sr-only" />
                      </label>
                    </div>
                  </div>
                </div>

                {/* Name & Nickname */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="profile-edit-name" className="text-sm font-medium text-fg">ชื่อ-นามสกุล *</label>
                    <input
                      id="profile-edit-name"
                      type="text"
                      required
                      maxLength={FIELD_LIMITS.name}
                      value={editForm.name}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
                      className={inputClass}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="profile-edit-nickname" className="text-sm font-medium text-fg">ชื่อเล่น</label>
                    <input
                      id="profile-edit-nickname"
                      type="text"
                      value={editForm.nickname}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, nickname: e.target.value }))}
                      placeholder="เช่น เอ, บอย, พลอย..."
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* Generation & Hometown Province — อาจารย์ที่ยังไม่ผูกรหัสไม่มีรุ่น (ได้จากรหัสที่แอดมินยืนยันเท่านั้น) */}
                <div className={cx('grid grid-cols-1 gap-4', !teacherOnly && 'sm:grid-cols-2')}>
                  {!teacherOnly && (
                    <div className="space-y-1.5">
                      <label htmlFor="profile-generation" className="flex items-center gap-1.5 text-sm font-medium text-fg">
                        <GraduationCap className="h-4 w-4 text-fg-muted" aria-hidden /> รุ่นการศึกษา
                      </label>
                      <SelectMenu
                        id="profile-generation"
                        value={editForm.generationOptionId}
                        onChange={(generationOptionId) => setEditForm((prev) => ({ ...prev, generationOptionId }))}
                        options={[
                          { value: '', label: 'ไม่ระบุ' },
                          ...(lookupOptions?.generations || []).map((g) => ({ value: String(g.id), label: g.label })),
                        ]}
                        disabled={Boolean(user.generation_option_id)}
                        title={user.generation_option_id ? 'เปลี่ยนรุ่นได้โดยผู้ดูแลระบบเท่านั้น' : undefined}
                      />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-sm font-medium text-fg">
                      <MapPin className="h-4 w-4 text-fg-muted" aria-hidden /> จังหวัดภูมิลำเนา
                    </label>
                    <LocationPicker
                      value={editForm.provinceOptionId}
                      onChange={(val) => setEditForm((prev) => ({ ...prev, provinceOptionId: val }))}
                      options={lookupOptions?.provinces || []}
                      accentColor="indigo"
                      theme="light"
                      placeholder="เลือกจังหวัด หรือ ประเทศภูมิลำเนา"
                    />
                  </div>
                </div>

                {/* Company & Position */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="profile-edit-company" className="flex items-center gap-1.5 text-sm font-medium text-fg">
                      <Building2 className="h-4 w-4 text-fg-muted" aria-hidden /> บริษัท / สถานที่ทำงาน
                    </label>
                    <input
                      id="profile-edit-company"
                      type="text"
                      value={editForm.company}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, company: e.target.value }))}
                      placeholder="เช่น Agoda, SCB TechX, ม.แม่โจ้"
                      aria-describedby="profile-edit-work-hint"
                      className={inputClass}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="profile-edit-position" className="flex items-center gap-1.5 text-sm font-medium text-fg">
                      <Briefcase className="h-4 w-4 text-fg-muted" aria-hidden /> ตำแหน่งงาน
                    </label>
                    <input
                      id="profile-edit-position"
                      type="text"
                      value={editForm.position}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, position: e.target.value }))}
                      placeholder="เช่น Software Engineer, ครู, นักศึกษาฝึกงาน"
                      aria-describedby="profile-edit-work-hint"
                      className={inputClass}
                    />
                  </div>
                  {/* คำชวนจางๆ ให้กรอกตามจริง (เจ้าของเว็บขอ 28 ธ.ค. 2569) — ข้อมูลงานใช้ในทำเนียบรุ่น/แผนที่/ค้นหาศิษย์เก่า */}
                  <p id="profile-edit-work-hint" className="text-xs leading-relaxed text-fg-subtle sm:col-span-2">
                    กรอกตามจริงนะ ข้อมูลการทำงานช่วยให้เพื่อนและรุ่นน้องหาคนสายงานเดียวกันเจอ ขอคำแนะนำเรื่องงานหรือที่ฝึกงานได้
                    และทำให้เครือข่ายศิษย์เก่าของเราเป็นประโยชน์กับทุกคน
                  </p>
                </div>

                {/* Career type & Work province */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="profile-career" className="flex items-center gap-1.5 text-sm font-medium text-fg">
                      <Layers className="h-4 w-4 text-fg-muted" aria-hidden /> ประเภทสายงาน
                    </label>
                    <SelectMenu
                      id="profile-career"
                      value={editForm.careerOptionId}
                      onChange={(careerOptionId) => setEditForm((prev) => ({ ...prev, careerOptionId }))}
                      options={[
                        { value: '', label: 'ไม่ระบุ' },
                        ...(lookupOptions?.careerTypes || []).map((ct) => ({ value: String(ct.id), label: ct.label })),
                      ]}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-sm font-medium text-fg">
                      <MapPin className="h-4 w-4 text-fg-muted" aria-hidden /> จังหวัดที่ทำงาน
                    </label>
                    <LocationPicker
                      value={editForm.workProvinceId}
                      onChange={(val) => setEditForm((prev) => ({ ...prev, workProvinceId: val }))}
                      options={lookupOptions?.provinces || []}
                      accentColor="amber"
                      theme="light"
                      placeholder="เลือกจังหวัด หรือ ประเทศที่ทำงาน"
                    />
                  </div>
                </div>

                {/* Bio */}
                <div className="space-y-1.5">
                  <label htmlFor="profile-edit-bio" className="flex items-center gap-1.5 text-sm font-medium text-fg">
                    <Quote className="h-4 w-4 text-fg-muted" aria-hidden /> เกี่ยวกับฉัน
                  </label>
                  <textarea
                    id="profile-edit-bio"
                    rows={3}
                    maxLength={FIELD_LIMITS.bio}
                    value={editForm.bio}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, bio: e.target.value }))}
                    placeholder="แนะนำตัวสั้นๆ หรือคติประจำใจ..."
                    className={cx(inputClass, 'resize-none py-2.5')}
                  />
                  <p
                    className={`text-right text-xs tabular-nums ${
                      editForm.bio.length > FIELD_LIMITS.bio ? 'font-medium text-danger-fg' : 'text-fg-muted'
                    }`}
                  >
                    {editForm.bio.length}/{FIELD_LIMITS.bio}
                    {editForm.bio.length > FIELD_LIMITS.bio && ' — ยาวเกิน กรุณาย่อให้สั้นลงก่อนบันทึก'}
                  </p>
                </div>

                {/* Facebook & LINE + toggle แสดงบนแผนที่ รวมอยู่กลุ่มเดียวกัน เพื่อไม่ให้พลาดเปิดการแสดงผล (แบ่งด้วยเส้นคั่น ไม่ใช่กล่องซ้อน) */}
                <div className="space-y-4 border-t border-line pt-5">
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex items-center gap-1.5 text-base font-semibold text-fg">
                      <MessageCircle className="h-4 w-4 text-fg-muted" aria-hidden />
                      <span>ช่องทางติดต่อ (Facebook / LINE)</span>
                    </label>
                    <Badge className="shrink-0">ไม่บังคับ</Badge>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label htmlFor="profile-edit-facebook" className="flex items-center gap-1.5 text-sm font-medium text-fg">
                        <FacebookIcon className="h-4 w-4" /> Facebook
                      </label>
                      <input
                        id="profile-edit-facebook"
                        type="text"
                        maxLength={FIELD_LIMITS.facebookUrl}
                        value={editForm.facebookUrl}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, facebookUrl: e.target.value }))}
                        placeholder="ลิงก์โปรไฟล์ หรือ ชื่อผู้ใช้ Facebook"
                        className={inputClass}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="profile-edit-line" className="flex items-center gap-1.5 text-sm font-medium text-fg">
                        <LineIcon className="h-4 w-4" /> LINE ID
                      </label>
                      <input
                        id="profile-edit-line"
                        type="text"
                        maxLength={FIELD_LIMITS.lineId + 1}
                        value={editForm.lineId}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, lineId: e.target.value }))}
                        placeholder="LINE ID ของคุณ"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  {/* เบอร์โทร — ไม่มี toggle เปิดเผย แอดมินและเจ้าของเห็นเท่านั้น */}
                  <div className="space-y-1.5">
                    <label htmlFor="profile-edit-phone" className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-fg">
                      <Phone className="h-4 w-4 text-fg-muted" aria-hidden /> เบอร์โทรศัพท์
                      <span className="font-normal text-fg-muted">(เห็นเฉพาะคุณและแอดมินเท่านั้น ไม่เปิดเผย)</span>
                    </label>
                    <input
                      id="profile-edit-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={PHONE_INPUT_MAX_LENGTH}
                      value={editForm.phone}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, phone: formatPhoneInput(e.target.value) }))}
                      placeholder="เช่น 064-779-8792"
                      className={inputClass}
                    />
                  </div>

                  {/* Toggle แสดงบนแผนที่ — อยู่ติดกับช่องกรอกโดยตรง กันพลาดกรอกแล้วลืมเปิด */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(editForm.showContactOnMap)}
                    onClick={() => setEditForm((prev) => ({ ...prev, showContactOnMap: !prev.showContactOnMap }))}
                    className="flex w-full cursor-pointer select-none items-center justify-between gap-3 text-left"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      {editForm.showContactOnMap ? (
                        <Globe className="h-4 w-4 shrink-0 text-success-fg" aria-hidden />
                      ) : (
                        <EyeOff className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
                      )}
                      <span className="text-sm font-medium text-fg">
                        ให้สมาชิกเห็นและกดติดต่อได้ (หน้าโปรไฟล์ + แผนที่)
                      </span>
                    </span>
                    <span
                      aria-hidden
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors before:absolute before:-inset-2.5 before:content-[''] ${
                        editForm.showContactOnMap ? 'border-primary bg-primary' : 'border-control bg-surface-2'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4.5 w-4.5 rounded-full transition-transform ${
                          editForm.showContactOnMap ? 'translate-x-5 bg-on-primary' : 'translate-x-0 bg-fg-muted'
                        }`}
                      />
                    </span>
                  </button>
                </div>

                {/* Mentorship toggle */}
                <div className="border-t border-line pt-5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(editForm.isAvailableForMentorship)}
                    onClick={() => setEditForm((prev) => ({ ...prev, isAvailableForMentorship: !prev.isAvailableForMentorship }))}
                    className="flex w-full cursor-pointer select-none items-center justify-between gap-3 text-left"
                  >
                    <span className="flex items-start gap-3">
                      <HeartHandshake className="mt-0.5 h-5 w-5 shrink-0 text-fg-muted" aria-hidden />
                      <span>
                        <span className="block text-sm font-medium text-fg">ยินดีให้คำแนะนำรุ่นน้อง</span>
                        <span className="mt-0.5 block text-sm text-fg-muted">แสดงป้าย &ldquo;ยินดีให้คำแนะนำ&rdquo; บนโปรไฟล์และโพสต์ของคุณ</span>
                      </span>
                    </span>
                    <span
                      aria-hidden
                      className={`block h-6 w-11 shrink-0 rounded-full border p-0.5 transition-colors ${
                        editForm.isAvailableForMentorship ? 'border-primary bg-primary' : 'border-control bg-surface-2'
                      }`}
                    >
                      <span
                        className={`block h-4.5 w-4.5 rounded-full transition-transform ${
                          editForm.isAvailableForMentorship ? 'translate-x-5 bg-on-primary' : 'translate-x-0 bg-fg-muted'
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
                <button
                  type="button"
                  disabled={isSavingProfile}
                  onClick={() => setIsEditModalOpen(false)}
                  className={buttonClass('secondary')}
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className={buttonClass('primary')}
                >
                  {isSavingProfile ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      <span>กำลังบันทึก...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" aria-hidden />
                      <span>บันทึกข้อมูล</span>
                    </>
                  )}
                </button>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* z-[100] อยู่เหนือฟอร์มแก้ไข (z-50) จึงเห็นได้ทั้งที่ฟอร์มยังเปิดอยู่ */}
      <ContentWarningModal warning={contentWarning} onClose={() => setContentWarning(null)} />
    </div>
  );
}
