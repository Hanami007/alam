'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { sizedSrc } from '@/lib/image-src';
import {
  Briefcase, GraduationCap, ImageIcon, Sparkles, Mail, MapPin, BadgeCheck, Vote,
  MessageCircle, Star, Lock, Clock, X, AlertTriangle, CheckCircle2, Eye, User as UserIcon,
  Shield, Globe, EyeOff, Edit3, Camera, Upload, Building2, Layers, HeartHandshake, Loader2,
  Quote, Link2, Phone, Crown
} from 'lucide-react';
import { LocationPicker } from '@/components/ui/location-picker';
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

export function ProfileCard({
  user, albumCounts: initialAlbumCounts, activityLog = [], isOwner = false,
  lookupOptions, onSaveProfile, onReload,
}: ProfileCardProps) {
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const tabRefs = useRef<Partial<Record<ProfileTab, HTMLButtonElement | null>>>({});
  // แถบแท็บเลื่อนแนวนอนบนมือถือ — เลื่อนแท็บที่เลือกให้อยู่ในจอเสมอ
  useEffect(() => {
    tabRefs.current[activeTab]?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [activeTab]);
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
      <div className="card-elevated p-8 text-center text-sm text-muted-foreground">
        ไม่พบข้อมูลผู้ใช้ (ยังไม่ได้ตั้งค่า session ผู้ใช้ปัจจุบัน)
      </div>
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
      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 animate-bounce-in flex items-center gap-3 rounded-2xl bg-white/95 px-5 py-3.5 shadow-hero border border-slate-200/80 backdrop-blur-md">
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
            toastMessage.type === 'success' ? 'bg-emerald-100 text-emerald-600' : 'bg-rose-100 text-rose-600'
          }`}>
            {toastMessage.type === 'success' ? <CheckCircle2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
          </div>
          <span className="text-sm font-bold text-slate-800">{toastMessage.message}</span>
        </div>
      )}

      {/* ─── 1. PAGE HEADER ─── */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          {/* ดูโปรไฟล์คนอื่น (/profile/[id]) ห้ามขึ้น "ของฉัน" และไม่อ้างว่าจัดการข้อมูลของเขาได้ */}
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight break-words">
            {isOwner ? 'โปรไฟล์ของฉัน' : `โปรไฟล์ของ ${user?.nickname || user?.name || 'สมาชิก'}`}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {isOwner
              ? 'จัดการข้อมูลส่วนตัว ความเป็นส่วนตัวบนแผนที่ และคลังภาพความทรงจำ'
              : 'ข้อมูลที่เจ้าของโปรไฟล์เลือกเปิดให้สมาชิกเห็น และกิจกรรมในเครือข่าย'}
          </p>
        </div>
        {isOwner && onSaveProfile && (
          <button
            type="button"
            onClick={openEditModal}
            className="inline-flex min-h-[40px] items-center gap-1.5 shrink-0 rounded-2xl bg-indigo-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-indigo-700 transition-colors cursor-pointer"
          >
            <Edit3 className="h-4 w-4" />
            {/* มือถือเป็นปุ่มไอคอนอย่างเดียว — ให้โปรแกรมอ่านหน้าจอรู้ชื่อปุ่ม */}
            <span className="sr-only sm:hidden">แก้ไขโปรไฟล์</span>
            <span className="hidden sm:inline">แก้ไขข้อมูล</span>
          </button>
        )}
      </div>

      {/* ─── 2. TAB NAVIGATION BAR ─── */}
      {/* มือถือ: แถวเดียวเลื่อนแนวนอน (ไม่ตัดเป็น 2 แถวไม่เท่ากัน) · sm+: กริดเต็มความกว้างเหมือนเดิม */}
      <div
        role="tablist"
        aria-label="ส่วนของโปรไฟล์"
        className="bg-slate-100/90 p-1.5 rounded-2xl border border-slate-200/80 shadow-xs flex gap-1.5 overflow-x-auto snap-x snap-mandatory scroll-px-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-flow-col sm:auto-cols-fr sm:overflow-visible"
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
              ref={(el) => { tabRefs.current[tab.id] = el; }}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`flex shrink-0 snap-start whitespace-nowrap min-h-[40px] items-center justify-center gap-1.5 sm:gap-2 px-3 py-2.5 sm:min-w-0 sm:shrink rounded-xl text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer text-center ${
                isActive
                  ? 'bg-white text-indigo-900 shadow-sm shadow-indigo-950/5 scale-[1.01]'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-indigo-600' : 'text-slate-400'}`} />
              {/* มือถือใช้ชื่อสั้น ให้แถวแท็บสั้นที่สุด */}
              <span className="sm:hidden">{'shortLabel' in tab ? tab.shortLabel : tab.label}</span>
              <span className="truncate hidden sm:inline">{tab.label}</span>
              {tab.badge && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold shrink-0 ${
                    isActive ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-200/70 text-slate-600'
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
        <div className="space-y-6 animate-fade-in">
          {/* 2-Column Balanced Information Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
            {/* การ์ดที่ 1: ข้อมูลส่วนตัว & การศึกษา */}
            <section className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center gap-3.5 pb-3.5 border-b border-slate-100">
                  <div className="relative shrink-0">
                    {user.avatar_url ? (
                      <img
                        src={sizedSrc(user.avatar_url, 48)} width={48} height={48}
                        alt={user.name}
                        className="h-12 w-12 rounded-2xl object-cover border border-slate-200 shadow-xs"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-2xl border border-slate-200 shadow-xs bg-gradient-to-br from-indigo-400 to-purple-500 flex items-center justify-center text-white font-bold text-lg select-none">
                        {user.name?.charAt(0)?.toUpperCase() ?? '?'}
                      </div>
                    )}
                    <span className="badge-points absolute -bottom-1.5 left-1/2 -translate-x-1/2 text-[10px] sm:text-xs px-2 py-0.5 whitespace-nowrap shadow-2xs font-extrabold">
                      Lv.{level}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">{user.name}</h3>
                    <p className="text-xs text-slate-500">ข้อมูลส่วนตัว & การศึกษา</p>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 text-sm">
                  <div className="py-3 flex items-start gap-3">
                    <Mail className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-bold text-slate-500 uppercase tracking-wider">อีเมลติดต่อ</dt>
                      <dd className="text-slate-800 font-medium text-xs sm:text-sm mt-0.5 truncate">{user.email ?? '-'}</dd>
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-bold text-slate-500 uppercase tracking-wider">รหัสนักศึกษา</dt>
                      <dd className="text-slate-800 font-mono font-medium text-xs sm:text-sm mt-0.5">{user.student_id ?? '-'}</dd>
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-bold text-slate-500 uppercase tracking-wider">รุ่นการศึกษา & สถานะ</dt>
                      <dd className="text-slate-800 font-medium text-xs sm:text-sm mt-0.5">
                        {teacherOnly ? (
                          staffLabel
                        ) : (
                          <>
                            {user.generation || 'ยังไม่ระบุ'} • {user.student_status === 'alumni' ? 'ศิษย์เก่า' : 'นักศึกษาปัจจุบัน'}
                            {user.student_status === 'alumni' && user.expected_graduation_year ? ` (จบปี ${user.expected_graduation_year})` : ''}
                          </>
                        )}
                      </dd>
                      {/* ป้ายบทบาทที่สอง (ยืนยันแล้วเท่านั้น — src/lib/member-roles.ts) + Head */}
                      {((staffLabel && !teacherOnly) || user.leader_generation) && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {staffLabel && !teacherOnly && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                              <Building2 className="h-3.5 w-3.5" aria-hidden />
                              {staffLabel}ในสาขา
                            </span>
                          )}
                          {user.leader_generation && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                              <Crown className="h-3.5 w-3.5" aria-hidden />
                              Head {user.leader_generation}
                            </span>
                          )}
                        </div>
                      )}

                      {/* เจ้าของโปรไฟล์ยืนยันสถานะเอง — ระบบไม่เปลี่ยนให้อัตโนมัติ (อาจารย์ที่ยังไม่ผูกรหัสนักศึกษาไม่มีสถานะนี้) */}
                      {isOwner && onSaveProfile && !teacherOnly && user.student_status !== 'alumni' && !isConfirmingGraduation && (
                        <div className="mt-2">
                          {graduationAllowed ? (
                            <>
                              {user.expected_graduation_year && user.expected_graduation_year <= currentYearBE && (
                                <p className="text-xs text-slate-500 mb-1.5">
                                  ถึงปีที่คาดว่าจะจบ ({user.expected_graduation_year}) แล้ว ถ้าสำเร็จการศึกษาแล้วกดยืนยันได้เลย
                                </p>
                              )}
                              <button
                                type="button"
                                onClick={() => setIsConfirmingGraduation(true)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition-colors"
                              >
                                <GraduationCap className="h-3.5 w-3.5" /> ฉันจบการศึกษาแล้ว
                              </button>
                            </>
                          ) : (
                            // ยังไม่ถึงปี 5: โชว์ปุ่มแต่กดไม่ได้ พร้อมบอกว่ากดได้ตั้งแต่เมื่อไหร่
                            <>
                              <button
                                type="button"
                                disabled
                                aria-describedby="graduation-locked-hint"
                                className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-400"
                              >
                                <GraduationCap className="h-3.5 w-3.5" /> ฉันจบการศึกษาแล้ว
                              </button>
                              <p id="graduation-locked-hint" className="mt-1.5 text-[11px] text-slate-500">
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
                        <div className="mt-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 space-y-2">
                          <label className="block text-xs font-bold text-slate-600">
                            จบการศึกษาปี พ.ศ.
                            <select
                              value={graduationYear}
                              onChange={(e) => setGraduationYear(Number(e.target.value))}
                              className="ml-2 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                            >
                              {/* ปีที่จบเลือกได้ตั้งแต่ปีที่รุ่นขึ้นปี 5 ถึงปีนี้ (ย้อนไม่เกิน 10 ปี) */}
                              {Array.from({ length: 10 }, (_, i) => currentYearBE - i)
                                .filter((y) => graduationOpensYear == null || y >= graduationOpensYear)
                                .map((y) => (
                                  <option key={y} value={y}>{y}</option>
                                ))}
                            </select>
                          </label>
                          <p className="text-[11px] text-slate-500">
                            เมื่อเป็นศิษย์เก่า คุณจะถูกเสนอชื่อใน Hall of Fame และแสดงเป็นศิษย์เก่าบนแผนที่และหนังสือรุ่น
                          </p>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={isSavingStatus}
                              onClick={() => handleChangeStudentStatus('alumni')}
                              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                            >
                              {isSavingStatus ? 'กำลังบันทึก...' : 'ยืนยัน'}
                            </button>
                            <button
                              type="button"
                              disabled={isSavingStatus}
                              onClick={() => setIsConfirmingGraduation(false)}
                              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-white"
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
                          className="-mx-1 mt-0.5 inline-flex min-h-[36px] items-center px-1 text-left text-[11px] text-slate-400 underline underline-offset-2 hover:text-slate-600 disabled:opacity-50"
                        >
                          ยังไม่จบ? เปลี่ยนกลับเป็นนักศึกษาปัจจุบัน
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-bold text-slate-500 uppercase tracking-wider">จังหวัดภูมิลำเนา</dt>
                      <dd className="text-slate-800 font-medium text-xs sm:text-sm mt-0.5">{user.province ?? 'กรุงเทพมหานคร'}</dd>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* การ์ดที่ 2: ข้อมูลอาชีพ & สถานที่ทำงาน */}
            <section className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center gap-3.5 pb-3.5 border-b border-slate-100">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-50 text-purple-600 shrink-0">
                    <Briefcase className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">{user.company || 'อาชีพ & การทำงาน'}</h3>
                    <p className="text-xs text-slate-500">{user.position || 'ข้อมูลสายงานและสถานที่ทำงาน'}</p>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 text-sm">
                  <div className="py-3 flex items-start gap-3">
                    <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-purple-500" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-bold text-slate-500 uppercase tracking-wider">ตำแหน่งงาน</dt>
                      <dd className="text-slate-800 font-semibold text-xs sm:text-sm mt-0.5">{user.position ?? 'ยังไม่ระบุตำแหน่ง'}</dd>
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-purple-500" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-bold text-slate-500 uppercase tracking-wider">บริษัท / สถานที่ทำงาน</dt>
                      <dd className="text-slate-800 font-semibold text-xs sm:text-sm mt-0.5">{user.company ?? 'ยังไม่ระบุบริษัท'}</dd>
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-purple-500" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-bold text-slate-500 uppercase tracking-wider">ประเภทสายงาน & พื้นที่ทำงาน</dt>
                      <dd className="text-slate-800 font-medium text-xs sm:text-sm mt-0.5">
                        {user.career_type ? `${user.career_type}` : 'สายงานทั่วไป'} • {user.work_province ?? user.province ?? 'กรุงเทพมหานคร'}
                      </dd>
                    </div>
                  </div>
                  <div className="py-3 flex items-start gap-3">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-purple-500" />
                    <div className="min-w-0 flex-1">
                      <dt className="text-xs font-bold text-slate-500 uppercase tracking-wider">เกี่ยวกับฉัน</dt>
                      <dd className="text-slate-700 italic text-xs sm:text-sm mt-0.5 leading-relaxed">
                        {user.bio ? `"${user.bio}"` : 'ยังไม่มีข้อความแนะนำตัว'}
                      </dd>
                    </div>
                  </div>
                  {(displayFacebook(user.facebook_url) || displayLineId(user.line_id)) && (
                    <div className="py-3 flex items-start gap-3">
                      <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-purple-500" />
                      <div className="min-w-0 flex-1">
                        <dt className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                          <span>ช่องทางติดต่อ</span>
                          {isOwner && (
                            <span className={`normal-case text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                              Boolean(user.show_contact_on_map)
                                ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                                : 'bg-slate-100 text-slate-400 border border-slate-200'
                            }`}>
                              {Boolean(user.show_contact_on_map) ? 'แสดงบนแผนที่' : 'ซ่อนจากแผนที่'}
                            </span>
                          )}
                        </dt>
                        <dd className="mt-1.5 flex flex-wrap items-center gap-2">
                          {/* กดได้จริง: Facebook เปิดโปรไฟล์ · LINE เปิดหน้าเพิ่มเพื่อน (ค่าที่ผิดรูปแบบไม่แสดง) */}
                          {displayFacebook(user.facebook_url) && (
                            <a
                              href={facebookProfileUrl(displayFacebook(user.facebook_url)!)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 border border-indigo-100 hover:bg-indigo-100 transition-colors"
                            >
                              <Link2 className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">เปิด Facebook</span>
                            </a>
                          )}
                          {displayLineId(user.line_id) && (
                            <a
                              href={lineAddFriendUrl(displayLineId(user.line_id)!)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 border border-emerald-100 hover:bg-emerald-100 transition-colors"
                            >
                              <MessageCircle className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">LINE: {displayLineId(user.line_id)}</span>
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

          {/* สรุปสถิติภาพรวม 4 กล่องเท่ากัน */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex items-center gap-3.5">
              <div className="stat-icon-badge bg-amber-50 text-amber-600">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500 uppercase">คะแนนสะสม</p>
                <p className="text-base sm:text-lg font-black text-slate-900">{lifetimePoints} แต้ม</p>
                {isOwner && <p className="text-[11px] text-slate-400">คงเหลือใช้ได้ {user.total_points ?? 0} แต้ม</p>}
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex items-center gap-3.5">
              <div className="stat-icon-badge bg-emerald-50 text-emerald-600">
                <BadgeCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500 uppercase">ระดับผู้ใช้งาน</p>
                <p className="text-base sm:text-lg font-black text-slate-900">Lv.{level}</p>
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex items-center gap-3.5">
              <div className="stat-icon-badge bg-indigo-50 text-indigo-600">
                <ImageIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500 uppercase">รูปที่มีคุณ</p>
                <p className="text-base sm:text-lg font-black text-slate-900">{albumCounts.tagged} รูป</p>
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex items-center gap-3.5">
              <div className="stat-icon-badge bg-purple-50 text-purple-600">
                <Lock className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500 uppercase">คลังภาพที่ปลดล็อก</p>
                <p className="text-base sm:text-lg font-black text-slate-900">{albumCounts.unlocked} รุ่น</p>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          TAB 2: ความเป็นส่วนตัวบนแผนที่ (PRIVACY)
      ════════════════════════════════════════════════════════════════ */}
      {activeTab === 'privacy' && (
        <div className="space-y-6 animate-fade-in">
          {isOwner && (
            <section className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-5">
              <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <Eye className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">ข้อมูลส่วนตัวที่สมาชิกคนอื่นเห็น</h3>
                  <p className="text-xs text-slate-500">
                    เขียว = สมาชิกคนอื่นเห็นในหน้าโปรไฟล์ของคุณ · แดง = เห็นเฉพาะคุณและผู้ดูแลระบบ
                  </p>
                </div>
              </div>
              <ul className="divide-y divide-slate-100">
                {(
                  [
                    { key: 'showEmail', label: 'อีเมล', value: user.email },
                    { key: 'showStudentId', label: 'รหัสนักศึกษา', value: user.student_id },
                    { key: 'showBirthDate', label: 'วันเกิด', value: formatThaiDate(user.birth_date), hint: 'วิดเจ็ตอวยพรหน้าฟีดแสดงแค่วัน/เดือน' },
                    { key: 'showFacebook', label: 'Facebook', value: user.facebook_url },
                    { key: 'showLineId', label: 'LINE ID', value: user.line_id },
                  ] as const
                ).map((field) => (
                  <li key={field.key} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">{field.label}</p>
                      <p className="text-xs text-slate-500 truncate">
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

          <section className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
            <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">การตั้งค่าความเป็นส่วนตัวบนแผนที่</h3>
                <p className="text-xs text-slate-500">
                  ควบคุมการปักหมุดตำแหน่งของคุณในระบบแผนที่เครือข่ายศิษย์เก่าทั่วประเทศ
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
              {/* Toggle แสดงภูมิลำเนาบนแผนที่ */}
              <div className="flex flex-col justify-between rounded-2xl bg-slate-50/90 p-5 border border-slate-200/80 space-y-4 transition-all hover:bg-indigo-50/20">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pink-100 text-pink-600">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900">แสดงภูมิลำเนาบนแผนที่</p>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        อนุญาตให้ศิษย์เก่าเห็นจังหวัดบ้านเกิดของคุณในแท็บ &ldquo;ภูมิลำเนา&rdquo;
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showHometownOnMap}
                    disabled={isSavingPrivacy}
                    onClick={() => handleTogglePrivacy('showHometownOnMap', !showHometownOnMap)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 ${
                      showHometownOnMap ? 'bg-indigo-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        showHometownOnMap ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                <div className="pt-2 border-t border-slate-200/60 flex items-center gap-1.5">
                  {showHometownOnMap ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600">
                      <Globe className="h-3.5 w-3.5 text-emerald-500" /> กำลังแสดง ({user.province || 'กรุงเทพมหานคร'})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400">
                      <EyeOff className="h-3.5 w-3.5" /> ซ่อนจากแผนที่
                    </span>
                  )}
                </div>
              </div>

              {/* Toggle แสดงจังหวัดที่ทำงานบนแผนที่ */}
              <div className="flex flex-col justify-between rounded-2xl bg-slate-50/90 p-5 border border-slate-200/80 space-y-4 transition-all hover:bg-indigo-50/20">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-600">
                      <Briefcase className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900">แสดงที่ทำงานบนแผนที่</p>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        อนุญาตให้ศิษย์เก่าเห็นจังหวัดที่ทำงานของคุณในแท็บ &ldquo;ที่ทำงานศิษย์เก่า&rdquo;
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showWorkplaceOnMap}
                    disabled={isSavingPrivacy}
                    onClick={() => handleTogglePrivacy('showWorkplaceOnMap', !showWorkplaceOnMap)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 ${
                      showWorkplaceOnMap ? 'bg-indigo-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        showWorkplaceOnMap ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                <div className="pt-2 border-t border-slate-200/60 flex items-center gap-1.5">
                  {showWorkplaceOnMap ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600">
                      <Globe className="h-3.5 w-3.5 text-emerald-500" /> กำลังแสดงบนแผนที่
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400">
                      <EyeOff className="h-3.5 w-3.5" /> ซ่อนจากแผนที่
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* ช่องทางติดต่อ (Facebook/LINE) แก้ไขและเปิด/ปิดการแสดงผลรวมกันในโมดัล "แก้ไขข้อมูล" แทน
                เพราะควบคู่กับการกรอกข้อมูลโดยตรง ไม่แยกเป็นอีกแท็บเพื่อไม่ให้พลาดตั้งค่า */}
            {isOwner && onSaveProfile && (
              <button
                type="button"
                onClick={openEditModal}
                className="w-full rounded-2xl bg-emerald-50/90 p-4 border border-emerald-200/80 flex items-center justify-between gap-3 text-left hover:bg-emerald-100/70 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600">
                    <MessageCircle className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">ช่องทางติดต่อ (Facebook / LINE)</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {user?.facebook_url || user?.line_id
                        ? `กำลัง${Boolean(user?.show_contact_on_map ?? user?.showContactOnMap) ? 'แสดง' : 'ซ่อนจาก'}แผนที่ • แก้ไขได้ในปุ่ม "แก้ไขข้อมูล"`
                        : 'ยังไม่ได้กรอก • เพิ่มได้ในปุ่ม "แก้ไขข้อมูล"'}
                    </p>
                  </div>
                </div>
                <Edit3 className="h-4 w-4 text-emerald-600 shrink-0" />
              </button>
            )}

            <div className="rounded-2xl bg-blue-50/80 p-4 border border-blue-100 flex items-start gap-3">
              <Shield className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
              <p className="text-xs text-blue-800 leading-relaxed">
                <strong>ความปลอดภัยของข้อมูล:</strong> ตำแหน่งของคุณจะแสดงเฉพาะระดับจังหวัดเท่านั้น ไม่มีการแสดงที่อยู่บ้านเลขที่หรือสถานที่ทำงานแบบละเอียด และระบบจะบันทึกการตั้งค่าของคุณทันทีโดยอัตโนมัติ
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
        <div className="space-y-6 animate-fade-in">
          {/* Level Progress Card */}
          <section className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 shadow-xs">
                  <Sparkles className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900">ระดับของคุณ: Level {level}</h3>
                  <p className="text-xs text-slate-500">
                    สะสมอีก <span className="font-bold text-indigo-600">{POINTS_PER_LEVEL - progressInLevel}</span> แต้มเพื่อเลื่อนสู่ Level {level + 1}
                  </p>
                </div>
              </div>
              <div className="text-right sm:text-right">
                <span className="text-base sm:text-lg font-black text-indigo-600">{lifetimePoints} แต้มสะสม</span>
                <p className="text-[11px] text-slate-400">ความคืบหน้า {progressPct}%</p>
              </div>
            </div>

            <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100 border border-slate-200/60 p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-amber-500 transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </section>

          {/* Activity log */}
          <section className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">ประวัติกิจกรรมและคะแนนล่าสุด</h3>
                <p className="text-xs text-slate-500">บันทึกกิจกรรมการมีส่วนร่วมในระบบ</p>
              </div>
              <span className="text-xs text-slate-400 font-medium">ทั้งหมด {activityLog.length} รายการ</span>
            </div>

            <div className="space-y-3">
              {activityLog.length === 0 && (
                <p className="rounded-2xl bg-slate-50 p-8 text-center text-sm text-slate-400">
                  ยังไม่มีกิจกรรม ลองไปคอมเมนต์ โหวตโพล หรือตอบคำถามปลดล็อกรูปดูสิ
                </p>
              )}
              {activityLog.slice(0, 15).map((item, i) => {
                const Icon = activityIcon(item.reason);
                return (
                  <div key={i} className="flex items-center gap-3.5 rounded-2xl bg-slate-50/80 hover:bg-slate-50 p-4 border border-slate-100 transition-colors">
                    <div className="stat-icon-badge h-10 w-10 bg-indigo-50 text-indigo-600">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-800">{item.description}</p>
                      <p className="flex items-center gap-1 text-xs text-slate-400 mt-0.5">
                        <Clock className="h-3 w-3" /> {new Date(item.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                    {item.points > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-700 border border-amber-200/80 shadow-2xs">
                        +{item.points} แต้ม
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* ===== EDIT PROFILE MODAL ===== */}
      {isEditModalOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fade-in"
            onClick={() => !isSavingProfile && setIsEditModalOpen(false)}
          >
            <form
              onSubmit={handleSaveProfileSubmit}
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-slate-100 animate-scale-up space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600">
                    <Edit3 className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">แก้ไขข้อมูลส่วนตัว</h3>
                    <p className="text-xs text-slate-400">ข้อมูลนี้จะแสดงบนหน้าโปรไฟล์ วอลล์ และหนังสือรุ่น</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSavingProfile}
                  onClick={() => setIsEditModalOpen(false)}
                  className="h-8 w-8 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Avatar */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
                <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                  <Camera className="h-3.5 w-3.5 text-indigo-500" /> รูปโปรไฟล์
                </label>
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <img
                    src={editForm.avatarUrl || DEFAULT_AVATAR}
                    alt="ตัวอย่างรูปโปรไฟล์"
                    className="h-16 w-16 rounded-2xl object-cover border-2 border-indigo-200 shadow-xs shrink-0 bg-slate-200"
                  />
                  {/* อัปโหลดรูปตัวเองได้อย่างเดียว — เลิกรูปตัวเลือก/วางลิงก์ (src/lib/avatar-policy.ts) */}
                  <div className="flex-1 w-full space-y-2.5">
                    <p className="text-xs text-slate-500 leading-relaxed">
                      ใช้รูปของคุณเองที่เห็นหน้าชัด เพื่อนในรุ่นจะได้จำได้
                    </p>
                    {/* input เป็น sr-only (ไม่ใช่ hidden) เพื่อให้กด Tab มาโฟกัสแล้วเลือกไฟล์ได้ด้วยคีย์บอร์ด */}
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs text-slate-600 cursor-pointer transition-all focus-within:ring-2 focus-within:ring-indigo-300">
                      <Upload className="h-3.5 w-3.5 text-indigo-500" />
                      <span>เปลี่ยนรูป (อัปโหลดจากเครื่อง)</span>
                      <input type="file" accept="image/*" onChange={handleAvatarFileUpload} className="sr-only" />
                    </label>
                  </div>
                </div>
              </div>

              {/* Name & Nickname */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600">ชื่อ-นามสกุล *</label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.name}
                    value={editForm.name}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 transition-all"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600">ชื่อเล่น</label>
                  <input
                    type="text"
                    value={editForm.nickname}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, nickname: e.target.value }))}
                    placeholder="เช่น เอ, บอย, พลอย..."
                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 transition-all"
                  />
                </div>
              </div>

              {/* Generation & Hometown Province — อาจารย์ที่ยังไม่ผูกรหัสไม่มีรุ่น (ได้จากรหัสที่แอดมินยืนยันเท่านั้น) */}
              <div className={`grid grid-cols-1 gap-4 ${teacherOnly ? '' : 'sm:grid-cols-2'}`}>
                {!teacherOnly && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                      <GraduationCap className="h-3.5 w-3.5 text-indigo-500" /> รุ่นการศึกษา
                    </label>
                    <SelectMenu
                      value={editForm.generationOptionId}
                      onChange={(generationOptionId) => setEditForm((prev) => ({ ...prev, generationOptionId }))}
                      options={[
                        { value: '', label: 'ไม่ระบุ' },
                        ...(lookupOptions?.generations || []).map((g) => ({ value: String(g.id), label: g.label })),
                      ]}
                      disabled={Boolean(user.generation_option_id)}
                      title={user.generation_option_id ? 'เปลี่ยนรุ่นได้โดยผู้ดูแลระบบเท่านั้น' : undefined}
                      triggerClassName="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 hover:border-indigo-300 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 transition-all disabled:bg-slate-100 disabled:text-slate-500 disabled:hover:border-slate-200"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-indigo-500" /> จังหวัดภูมิลำเนา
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-purple-500" /> บริษัท / สถานที่ทำงาน
                  </label>
                  <input
                    type="text"
                    value={editForm.company}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, company: e.target.value }))}
                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-100 transition-all"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                    <Briefcase className="h-3.5 w-3.5 text-purple-500" /> ตำแหน่งงาน
                  </label>
                  <input
                    type="text"
                    value={editForm.position}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, position: e.target.value }))}
                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-100 transition-all"
                  />
                </div>
              </div>

              {/* Career type & Work province */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-purple-500" /> ประเภทสายงาน
                  </label>
                  <SelectMenu
                    value={editForm.careerOptionId}
                    onChange={(careerOptionId) => setEditForm((prev) => ({ ...prev, careerOptionId }))}
                    options={[
                      { value: '', label: 'ไม่ระบุ' },
                      ...(lookupOptions?.careerTypes || []).map((ct) => ({ value: String(ct.id), label: ct.label })),
                    ]}
                    triggerClassName="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 hover:border-purple-300 focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-100 transition-all"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-purple-500" /> จังหวัดที่ทำงาน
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
                <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                  <Quote className="h-3.5 w-3.5 text-slate-500" /> เกี่ยวกับฉัน
                </label>
                <textarea
                  rows={3}
                  maxLength={FIELD_LIMITS.bio}
                  value={editForm.bio}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, bio: e.target.value }))}
                  placeholder="แนะนำตัวสั้นๆ หรือคติประจำใจ..."
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-100 transition-all resize-none"
                />
                <p
                  className={`text-right text-[11px] tabular-nums ${
                    editForm.bio.length > FIELD_LIMITS.bio ? 'font-bold text-rose-600' : 'text-slate-400'
                  }`}
                >
                  {editForm.bio.length}/{FIELD_LIMITS.bio}
                  {editForm.bio.length > FIELD_LIMITS.bio && ' — ยาวเกิน กรุณาย่อให้สั้นลงก่อนบันทึก'}
                </p>
              </div>

              {/* Facebook & LINE + toggle แสดงบนแผนที่ รวมอยู่การ์ดเดียวกัน เพื่อไม่ให้พลาดเปิดการแสดงผล */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <MessageCircle className="h-4 w-4 text-indigo-500" />
                    <span>ช่องทางติดต่อ (Facebook / LINE)</span>
                  </label>
                  <span className="text-[11px] text-slate-400">ไม่บังคับ</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                      <Link2 className="h-3.5 w-3.5 text-indigo-500" /> Facebook
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.facebookUrl}
                      value={editForm.facebookUrl}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, facebookUrl: e.target.value }))}
                      placeholder="ลิงก์โปรไฟล์ หรือ ชื่อผู้ใช้ Facebook"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 transition-all"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                      <MessageCircle className="h-3.5 w-3.5 text-emerald-500" /> LINE ID
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.lineId + 1}
                      value={editForm.lineId}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, lineId: e.target.value }))}
                      placeholder="LINE ID ของคุณ"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100 transition-all"
                    />
                  </div>
                </div>

                {/* เบอร์โทร — ไม่มี toggle เปิดเผย แอดมินและเจ้าของเห็นเท่านั้น */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-slate-500" /> เบอร์โทรศัพท์
                    <span className="font-normal text-slate-400">(เห็นเฉพาะคุณและแอดมินเท่านั้น ไม่เปิดเผย)</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={PHONE_INPUT_MAX_LENGTH}
                    value={editForm.phone}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, phone: formatPhoneInput(e.target.value) }))}
                    placeholder="เช่น 064-779-8792"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 transition-all"
                  />
                </div>

                {/* Toggle แสดงบนแผนที่ — อยู่ติดกับช่องกรอกโดยตรง กันพลาดกรอกแล้วลืมเปิด */}
                <div
                  onClick={() => setEditForm((prev) => ({ ...prev, showContactOnMap: !prev.showContactOnMap }))}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 cursor-pointer select-none transition-all ${
                    editForm.showContactOnMap ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${editForm.showContactOnMap ? 'bg-emerald-100 text-emerald-600' : 'bg-slate-100 text-slate-400'}`}>
                      {editForm.showContactOnMap ? <Globe className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </div>
                    <p className="text-xs font-bold text-slate-700 truncate">
                      ให้สมาชิกเห็นและกดติดต่อได้ (หน้าโปรไฟล์ + แผนที่)
                    </p>
                  </div>
                  <div className={`relative inline-flex h-5.5 w-10 shrink-0 rounded-full transition-colors ${editForm.showContactOnMap ? 'bg-emerald-500' : 'bg-slate-300'}`}>
                    <span
                      className={`pointer-events-none absolute top-0.5 left-0.5 inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-md transition-transform ${
                        editForm.showContactOnMap ? 'translate-x-4.5' : 'translate-x-0'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Mentorship toggle */}
              <div
                onClick={() => setEditForm((prev) => ({ ...prev, isAvailableForMentorship: !prev.isAvailableForMentorship }))}
                className={`p-3.5 rounded-2xl border transition-all cursor-pointer select-none flex items-center justify-between gap-3 ${
                  editForm.isAvailableForMentorship ? 'bg-purple-50 border-purple-200' : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl ${editForm.isAvailableForMentorship ? 'bg-purple-100 text-purple-600' : 'bg-white text-slate-400'}`}>
                    <HeartHandshake className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-800">ยินดีให้คำแนะนำรุ่นน้อง</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">แสดงป้าย &ldquo;ยินดีให้คำแนะนำ&rdquo; บนโปรไฟล์และโพสต์ของคุณ</p>
                  </div>
                </div>
                <div className={`h-6 w-11 rounded-full p-0.5 transition-colors shrink-0 ${editForm.isAvailableForMentorship ? 'bg-purple-500' : 'bg-slate-300'}`}>
                  <div className={`h-5 w-5 rounded-full bg-white transition-transform ${editForm.isAvailableForMentorship ? 'translate-x-5' : 'translate-x-0'}`} />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSavingProfile}
                  onClick={() => setIsEditModalOpen(false)}
                  className="rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="flex items-center gap-1.5 rounded-full bg-indigo-600 hover:bg-indigo-700 px-6 py-2.5 text-xs font-bold text-white shadow-xs transition-all active:scale-95 disabled:opacity-50"
                >
                  {isSavingProfile ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>กำลังบันทึก...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>บันทึกข้อมูล</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* z-[100] อยู่เหนือฟอร์มแก้ไข (z-50) จึงเห็นได้ทั้งที่ฟอร์มยังเปิดอยู่ */}
      <ContentWarningModal warning={contentWarning} onClose={() => setContentWarning(null)} />
    </div>
  );
}
