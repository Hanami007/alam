'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import { sizedSrc } from '@/lib/image-src';
import { useSearchParams } from 'next/navigation';
import {
  BookOpen,
  Search,
  Quote,
  X,
  Edit3,
  CheckCircle2,
  Sparkles,
  Loader2,
  RotateCcw,
  Briefcase,
  MapPin,
  Grid,
  List,
  Star,
  Laugh,
  Filter,
  UserCheck,
  GraduationCap,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Upload,
  Image as ImageIcon,
  Building2,
  MessageCircle,
  CalendarDays,
  Crown,
  CircleAlert,
  Medal,
} from 'lucide-react';
import { api } from '@/lib/api-client';
import {
  Badge,
  IconTile,
  PageHeader,
  RANK_MEDAL_TEXT,
  SectionHeader,
  TILE_TONE,
  buttonClass,
  cardClass,
  cardInteractiveClass,
  cx,
  inputClass,
  type TileTone,
} from '@/components/ui/primitives';
import { notifyPointsUpdated } from '@/lib/events';
import { resizeImageToDataUrl } from '@/lib/image-resize';
import { FIELD_LIMITS } from '@/lib/field-limits';
import { ModalPortal } from '@/components/ui/modal-portal';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { studyCycleYearBE } from '@/lib/student-id';
import { StickerFace, StickerScatter, TitleTag, type ScatterPiece } from '@/modules/shop/components/shop-parts';

/**
 * เหรียญดาวเด่น 3 อันดับแรก — แสดงตอนเรียง "ดาวมากสุด" เป็นไอคอนเหรียญสีทอง/เงิน/ทองแดง (แบบเดิม ไม่ใช้อีโมจิ/แผ่นกลมมีเลข)
 * บอกอันดับด้วย aria-label เสมอ
 */
const MEDALS = RANK_MEDAL_TEXT.map((color) => ({ disc: color }));

/** จำนวนการ์ดต่อหน้า — แสดงทีละ 20 คน แทนการเรนเดอร์ทั้งหมด (รูปโปรไฟล์คือส่วนที่หนัก) */
const YEARBOOK_PAGE_SIZE = 20;

/** เลขหน้าที่จะแสดง: หน้าแรก · หน้าปัจจุบัน ±1 · หน้าสุดท้าย — ช่วงที่ข้ามใส่ "…" */
function pageItems(current: number, total: number): (number | 'gap')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current - 1, current, current + 1].filter((n) => n >= 1 && n <= total));
  const sorted = [...pages].sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push('gap');
    out.push(n);
  });
  return out;
}

/**
 * การ์ดสีพาสเทลแบบเดิม (เจ้าของเว็บยืนยันให้คงรูปแบบนี้) — ไล่สีจางจากซ้ายไปขวาตามลำดับการ์ด
 * ใช้โทนชุดเดียวกับ IconTile (ข้อยกเว้นของระบบดีไซน์) แบบโปร่งแสงทับพื้น surface จึงใช้ได้ทั้งธีมสว่างและมืด
 * ป้ายรุ่น: ตัวหนังสือโทนเข้ม (สว่าง) / โทนอ่อน (มืด) ผ่าน ≥4.5:1 บนพื้นพาสเทล
 */
const PASTEL_ORDER: TileTone[] = ['rose', 'cyan', 'brand', 'emerald', 'amber', 'blue', 'pink'];
const PASTEL: Record<TileTone, { card: string; badge: string; glow: string }> = {
  rose: {
    card: 'from-[#E11D48]/15 via-[#E11D48]/5',
    badge: 'border-[#E11D48]/30 bg-[#E11D48]/10 text-[#9F1239] dark:text-[#FDA4AF]',
    glow: 'bg-[#E11D48]/15',
  },
  cyan: {
    card: 'from-[#0891B2]/15 via-[#0891B2]/5',
    badge: 'border-[#0891B2]/30 bg-[#0891B2]/10 text-[#155E75] dark:text-[#67E8F9]',
    glow: 'bg-[#0891B2]/15',
  },
  brand: {
    card: 'from-[#7C3AED]/15 via-[#7C3AED]/5',
    badge: 'border-[#7C3AED]/30 bg-[#7C3AED]/10 text-[#5B21B6] dark:text-[#C4B5FD]',
    glow: 'bg-[#7C3AED]/15',
  },
  emerald: {
    card: 'from-[#059669]/15 via-[#059669]/5',
    badge: 'border-[#059669]/30 bg-[#059669]/10 text-[#065F46] dark:text-[#6EE7B7]',
    glow: 'bg-[#059669]/15',
  },
  amber: {
    card: 'from-[#D97706]/15 via-[#D97706]/5',
    badge: 'border-[#D97706]/30 bg-[#D97706]/10 text-[#92400E] dark:text-[#FCD34D]',
    glow: 'bg-[#D97706]/15',
  },
  blue: {
    card: 'from-[#2563EB]/15 via-[#2563EB]/5',
    badge: 'border-[#2563EB]/30 bg-[#2563EB]/10 text-[#1E40AF] dark:text-[#93C5FD]',
    glow: 'bg-[#2563EB]/15',
  },
  pink: {
    card: 'from-[#DB2777]/15 via-[#DB2777]/5',
    badge: 'border-[#DB2777]/30 bg-[#DB2777]/10 text-[#9D174D] dark:text-[#F9A8D4]',
    glow: 'bg-[#DB2777]/15',
  },
};

/** ปุ่มดาวบนการ์ด: ชิปเล็กมุมขวาล่าง · ให้ดาววันนี้แล้ว = พื้นเหลืองอ่อน (มีตัวเลข + ไอคอนดาวเต็มดวงกำกับ ไม่พึ่งสีอย่างเดียว) */
function starChipClass(starredToday: boolean, extra?: string) {
  return cx(
    'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-bold tabular-nums shadow-card transition-[background-color,border-color,color,transform] duration-200 enabled:active:scale-90 disabled:cursor-default',
    starredToday
      ? 'border-warning/40 bg-warning-soft text-warning-fg'
      : 'border-line bg-surface/80 text-fg-muted enabled:hover:bg-warning-soft enabled:hover:text-warning-fg',
    extra,
  );
}

/** ราคาลบสติกเกอร์ที่เพื่อนแปะ — ต้องตรงกับ SHOP_PRICES.stickerRemove / stickerRemoveRefund ใน shop.service */
const STICKER_REMOVE_COST = 5;
const STICKER_REMOVE_REFUND = 1;
import { DatePicker } from '@/components/ui/date-picker';

/** รูปโปรไฟล์โหลดไม่ได้ (ไฟล์หาย/ลิงก์เสีย) — เปลี่ยนเป็นรูปตั้งต้น แทนที่จะเหลือช่องรูปว่างเปล่า */
function fallbackToDefaultAvatar(e: React.SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  if (img.dataset.fallback) return;
  img.dataset.fallback = '1';
  img.src = DEFAULT_AVATAR;
}

export interface YearbookAlumnus {
  id: number | string;
  studentId: string;
  name: string;
  nickname: string;
  generation: string;
  generationNumber: number;
  gradYear: string;
  studentStatus: 'studying' | 'alumni';
  isGenerationLeader?: boolean;
  position: string;
  company: string;
  careerType: string;
  province: string;
  avatarUrl: string;
  quote: string;
  bio: string;
  skills: string[];
  /** ดาวสะสมของคำคม (ระบบเดียวกับเมนูละลายแต้ม) */
  starCount?: number;
  /** ฉายาที่ติดตัวแล้ว (เพื่อนเห็นด้วยครบ 3 คน) เรียงจากเสียงเห็นด้วยมากสุด */
  titles?: { label: string; isFeatured: boolean; voteCount: number }[];
  /** สติกเกอร์ที่เพื่อนแปะบนคำคม (จากเมนูละลายแต้ม) — แบบเดียวกันรวมเป็น count */
  stickers?: { id: number; name: string; imageUrl: string | null; emoji: string | null; rarity: string; count: number }[];
  /** สติกเกอร์ทีละชิ้น ใหม่สุดก่อน พร้อมคนแปะ (ป๊อปอัปแปะรอบการ์ด / เจ้าของลบออกได้) */
  placements?: ScatterPiece[];
  isAvailableForMentorship?: boolean;
}

/** แปลงแถวจาก /api/admin/yearbook เป็นข้อมูลการ์ด */
function toAlumnus(item: any, idx = 0): YearbookAlumnus {
  const generationLabel = item.generation || '';
  // API ส่งมาแค่ label ("รุ่น 43") ไม่มี generationNumber แยกมาให้ ต้องแกะเลขรุ่นจาก label เอง
  const parsedGenNumber = parseInt(String(generationLabel).replace(/\D/g, ''), 10);
  return {
    id: item.id || `mju-${idx}`,
    studentId: item.studentId || '',
    name: item.name,
    nickname: item.nickname || '',
    generation: generationLabel,
    generationNumber: item.generationNumber || (isNaN(parsedGenNumber) ? 0 : parsedGenNumber),
    // expected_graduation_year เก็บเป็น พ.ศ. (ดู /api/auth/register)
    gradYear: item.expectedGraduationYear ? String(item.expectedGraduationYear) : '',
    studentStatus: item.studentStatus === 'studying' ? 'studying' : 'alumni',
    isGenerationLeader: Boolean(item.isGenerationLeader),
    position: item.position || '',
    company: item.company || '',
    careerType: item.careerType || '',
    province: item.province || '',
    avatarUrl: item.avatarUrl || DEFAULT_AVATAR,
    quote: item.quote || '',
    bio: item.quote || '',
    skills: [],
    starCount: item.starCount ?? 0,
    titles: Array.isArray(item.titles) ? item.titles : [],
    stickers: Array.isArray(item.stickers) ? item.stickers : [],
    placements: Array.isArray(item.placements) ? item.placements : [],
    isAvailableForMentorship: Boolean(item.isAvailableForMentorship),
  };
}

export function YearbookGrid() {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGeneration, setSelectedGeneration] = useState<string>('all');
  const [selectedCareer, setSelectedCareer] = useState<string>('all');
  const [selectedProvince, setSelectedProvince] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'compact'>('grid');

  const [selectedAlumnus, setSelectedAlumnus] = useState<YearbookAlumnus | null>(null);
  // ลิงก์ /search?user=ID (จากการแจ้งเตือน/ข้อความแจ้งผลสติกเกอร์) → เปิดป๊อปอัปของคนนั้น
  // ใช้ useSearchParams เพื่อให้เปิดได้แม้กดแจ้งเตือนตอนอยู่หน้านี้อยู่แล้ว (URL เปลี่ยนแต่หน้าไม่โหลดใหม่)
  const searchParams = useSearchParams();
  const openUserId = searchParams.get('user');
  // การ์ดของหน้าที่เปิดอยู่เท่านั้น (server แบ่งหน้าให้ทีละ YEARBOOK_PAGE_SIZE คน — ไม่โหลดทั้งหนังสือรุ่น)
  const [alumniList, setAlumniList] = useState<YearbookAlumnus[]>([]);
  const [total, setTotal] = useState(0);
  // ขนาดหน้าที่ server ใช้จริง (server จำกัดไม่เกิน 60) — คำนวณจำนวนหน้าจากค่านี้ให้ตรงกับ server เสมอ
  const [pageSize, setPageSize] = useState(YEARBOOK_PAGE_SIZE);
  const [totalAll, setTotalAll] = useState(0);
  const [medalRanks, setMedalRanks] = useState<Record<string, number>>({});
  // รายการของฉัน (ปุ่มแก้ไขของฉันต้องใช้ แม้การ์ดของฉันไม่ได้อยู่ในหน้านี้)
  const [mine, setMine] = useState<YearbookAlumnus | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  // รุ่นที่มีข้อมูลจริงในระบบเท่านั้น (ดึงจาก lookup_options) ใช้เป็นตัวเลือกในฟอร์มแก้ไขของฉัน
  // — เลือกได้แค่รุ่นที่มีอยู่จริง กันปัญหาเลือกรุ่นที่ไม่มีในระบบแล้วบันทึกไม่ติด
  const [realGenerationOptions, setRealGenerationOptions] = useState<string[]>([]);
  const sortedGenerationOptions = useMemo(
    () =>
      [...realGenerationOptions].sort(
        (a, b) => (parseInt(a.replace(/\D/g, ''), 10) || 0) - (parseInt(b.replace(/\D/g, ''), 10) || 0)
      ),
    [realGenerationOptions]
  );
  const [isGenSelectOpen, setIsGenSelectOpen] = useState(false);
  const genSelectRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isGenSelectOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (genSelectRef.current && !genSelectRef.current.contains(e.target as Node)) setIsGenSelectOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      // preventDefault: บอกป๊อปอัปที่ครอบอยู่ (ModalPortal) ว่า Esc นี้ใช้ปิดตัวเลือกรุ่นแล้ว ไม่ต้องปิดฟอร์มทั้งอัน
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsGenSelectOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    // เลื่อนให้เห็นรุ่นที่เลือกอยู่ทันทีที่เปิด
    genSelectRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isGenSelectOpen]);
  // เลขรุ่นจากตาราง ms_generations (รุ่น 1 ถึงรุ่นปัจจุบัน) ใช้เป็นตัวเลือกในดรอปดาวน์กรองของหน้านี้
  // เดิมอิงโฟลเดอร์บน NAS ซึ่งมีแค่รุ่น 20 ขึ้นไป ทำให้กรองรุ่นเก่า (1-19) ไม่ได้
  const [dbGenerationNumbers, setDbGenerationNumbers] = useState<number[]>([]);

  // Generation Dropdown Selector State
  const [isGenModalOpen, setIsGenModalOpen] = useState(false);
  const [genSearch, setGenSearch] = useState('');
  const genDropdownWrapRef = useRef<HTMLDivElement>(null);

  // ปิดดรอปดาวน์เลือกรุ่นเมื่อคลิกนอกกรอบ
  useEffect(() => {
    if (!isGenModalOpen) return;
    function handleClickOutside(event: MouseEvent) {
      if (genDropdownWrapRef.current && !genDropdownWrapRef.current.contains(event.target as Node)) {
        setIsGenModalOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isGenModalOpen]);

  // ดาว: ยอดอยู่ใน alumniList[].starCount, starredTodayIds = คนที่วันนี้ฉันให้ดาวแล้ว (มาจาก server)
  const [starredTodayIds, setStarredTodayIds] = useState<Set<string>>(new Set());
  const [givingStarId, setGivingStarId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'latest' | 'stars'>('latest');

  // Current logged in user state & My Yearbook Entry form state
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusAlert, setStatusAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [myEntryForm, setMyEntryForm] = useState({
    name: '',
    nickname: '',
    avatarUrl: '',
    generation: '',
    quote: '',
    isAvailableForMentorship: false,
    birthDate: '',
  });

  useEffect(() => {
    async function loadData() {
      try {
        // ยิงคำขอพร้อมกัน (ไม่ขึ้นต่อกัน) — เดิมรอทีละตัว · ยังอัปเดตหน้าจอตามลำดับเดิม (ผู้ใช้ → ตัวเลือกรุ่น)
        // รายชื่อการ์ดไม่ได้โหลดที่นี่ — server แบ่งหน้าให้ทีละ YEARBOOK_PAGE_SIZE คน (effect ของ requestKey ด้านล่าง)
        const meP = api.auth.me().catch(() => null);
        const lookupP = fetch('/api/lookup/register-data').then((r) => r.json()).catch(() => null);

        const meRes = await meP;
        if (meRes?.user) {
          setCurrentUser(meRes.user);
        }

        // ดึงรายชื่อรุ่นที่มีข้อมูลจริงในระบบ (แหล่งเดียวกับหน้าสมัครสมาชิก) มาใช้เป็นตัวเลือก
        // ในฟอร์มแก้ไขข้อมูลของฉัน แทนเลข 1-48 ที่ตั้งไว้ตายตัว
        const lookupRes = await lookupP;
        if (lookupRes?.generations && Array.isArray(lookupRes.generations)) {
          const labels: string[] = Array.from(
            new Set<string>(lookupRes.generations.map((g: any) => String(g.label)))
          );
          setRealGenerationOptions(labels);

          // ตัวกรองรุ่น: รุ่น 1 ถึงรุ่นปัจจุบัน — ตัดรุ่นที่ปีเข้าศึกษา (พ.ศ.) ยังมาไม่ถึงออก (ตารางเตรียมรุ่นล่วงหน้าไว้)
          // ปีชั้นเรียนตามเวลาไทย (ขึ้นปีใหม่ 1 เม.ย.) — เกณฑ์เดียวกับการนับชั้นปีทั้งระบบ
          const currentYearBE = studyCycleYearBE();
          setDbGenerationNumbers(
            lookupRes.generations
              .filter((g: any) => {
                const entryYear = Number(g?.extra?.entry_year_be);
                return !Number.isFinite(entryYear) || entryYear <= 0 || entryYear <= currentYearBE;
              })
              .map((g: any) => Number(g?.extra?.gen_number))
              .filter((n: number) => Number.isInteger(n) && n > 0)
          );
        }
      } catch (err) {
        console.error('Error fetching yearbook data:', err);
      }
    }

    loadData();
  }, []);

  // ลิงก์ /search?user=ID → ดึงคนนั้นคนเดียวมาเปิดป๊อปอัป (ครั้งเดียวต่อค่า ?user= — ปิดแล้วไม่เด้งกลับมาเอง)
  // การ์ดของเขาอาจอยู่หน้าอื่น ไม่ต้องโหลดทั้งหนังสือรุ่นมาหา
  useEffect(() => {
    if (!openUserId) return;
    let cancelled = false;
    api.admin
      .getYearbookEntry(openUserId)
      .then((res) => {
        if (cancelled || !res?.item) return;
        if (res.item.starredToday) setStarredTodayIds((prev) => new Set(prev).add(String(res.item.id)));
        setSelectedAlumnus(toAlumnus(res.item));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [openUserId]);

  const isOwnEntry = (alumnus: YearbookAlumnus) => Boolean(currentUser) && String(alumnus.id) === String(currentUser.id);

  // ให้ดาวคำคม — ระบบเดียวกับเมนูละลายแต้ม (2 แต้ม คำคมเดียวกันวันละ 1 ดวง สะสมได้)
  // ใช้แต้มจริง จึงรอผลจาก server ก่อนค่อยเพิ่มตัวเลข (ไม่อัปเดตล่วงหน้าแบบหัวใจเดิม)
  const handleGiveStar = async (e: React.MouseEvent, alumnus: YearbookAlumnus) => {
    e.stopPropagation();
    const key = String(alumnus.id);
    if (isOwnEntry(alumnus) || starredTodayIds.has(key) || givingStarId) return;
    setGivingStarId(key);
    try {
      const res = await fetch('/api/shop/star', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receiverId: alumnus.id }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'ให้ดาวไม่สำเร็จ');
      setStarredTodayIds((prev) => new Set(prev).add(key));
      const bump = (a: YearbookAlumnus) => (String(a.id) === key ? { ...a, starCount: (a.starCount ?? 0) + 1 } : a);
      setAlumniList((prev) => prev.map(bump));
      setMine((prev) => (prev ? bump(prev) : prev));
      setSelectedAlumnus((prev) => (prev ? bump(prev) : prev));
      setStatusAlert({ type: 'success', message: `ให้ดาวกับคำคมของ ${alumnus.name} แล้ว (ใช้ 2 แต้ม)` });
      notifyPointsUpdated(0);
    } catch (err: any) {
      setStatusAlert({ type: 'error', message: err.message || 'ให้ดาวไม่สำเร็จ' });
    } finally {
      setGivingStarId(null);
    }
  };

  // เจ้าของคำคมลบสติกเกอร์ที่เพื่อนแปะ (ระบบเดียวกับเมนูละลายแต้ม: 5 แต้ม คืนคนแปะ 1 แต้ม)
  const handleRemoveSticker = async (alumnus: YearbookAlumnus, placementId: number): Promise<true | string> => {
    try {
      const res = await fetch('/api/shop/sticker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove', placementId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'ลบสติกเกอร์ไม่สำเร็จ');
      // เอาชิ้นนั้นออกจากรายการ และนับจำนวนต่อแบบใหม่ (แถวสติกเกอร์บนการ์ด)
      const strip = (a: YearbookAlumnus): YearbookAlumnus => {
        if (String(a.id) !== String(alumnus.id)) return a;
        const placements = (a.placements ?? []).filter((p) => p.placementId !== placementId);
        const removed = (a.placements ?? []).find((p) => p.placementId === placementId);
        const stickers = (a.stickers ?? [])
          .map((st) => (removed && st.id === removed.id ? { ...st, count: st.count - 1 } : st))
          .filter((st) => st.count > 0);
        return { ...a, placements, stickers };
      };
      setAlumniList((prev) => prev.map(strip));
      setMine((prev) => (prev ? strip(prev) : prev));
      setSelectedAlumnus((prev) => (prev ? strip(prev) : prev));
      notifyPointsUpdated(0); // แถบเมนู/โปรไฟล์ดึงแต้มใหม่
      return true;
    } catch (err: any) {
      // ป๊อปอัปไม่มีที่แสดง statusAlert — ส่งข้อความกลับไปโชว์ในกล่องยืนยันข้างสติกเกอร์แทน
      return err.message || 'ลบสติกเกอร์ไม่สำเร็จ';
    }
  };

  /** ฉายาจากเพื่อน — แสดงสูงสุด max อัน ที่เหลือรวมเป็น +N (ดูครบในหน้าต่างรายละเอียด) */
  const renderTitleChips = (titles: YearbookAlumnus['titles'], max: number, showVotes = false) => {
    if (!titles || titles.length === 0) return null;
    // การ์ด/รายการ: ฉายาที่เจ้าของเลือกโชว์ขึ้นก่อน · ป๊อปอัป (showVotes): เรียงเสียงมากสุดตามที่ API ส่งมา
    const ordered = showVotes ? titles : [...titles].sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
    const shown = ordered.slice(0, max);
    return (
      <div className="flex flex-wrap items-center gap-1">
        {shown.map((t) => (
          <TitleTag key={t.label} label={t.label} featured={t.isFeatured} suffix={showVotes ? `· ${t.voteCount}` : undefined} />
        ))}
        {showVotes && titles.length > max && (
          <span className="rounded-[6px] bg-surface-2 px-1.5 py-0.5 text-xs font-medium text-fg-muted">
            +{titles.length - max}
          </span>
        )}
      </div>
    );
  };

  /** ป้ายปุ่มดาว: ของตัวเอง / วันนี้ให้แล้ว / ให้ได้ */
  const starButtonTitle = (alumnus: YearbookAlumnus) =>
    isOwnEntry(alumnus)
      ? 'ดาวที่คำคมของคุณได้รับ'
      : starredTodayIds.has(String(alumnus.id))
        ? 'วันนี้ให้ดาวคำคมนี้แล้ว พรุ่งนี้ให้ได้อีก'
        : 'ให้ดาวคำคมนี้ (2 แต้ม · วันละ 1 ดวง)';

  const myExistingEntry = useMemo(() => {
    if (!currentUser) return null;
    return (
      mine ??
      alumniList.find((a) => String(a.id) === String(currentUser.id) || a.studentId === currentUser.student_id) ??
      null
    );
  }, [mine, alumniList, currentUser]);

  const handleOpenMyModal = () => {
    const isMentor = Boolean(
      myExistingEntry?.isAvailableForMentorship ??
        currentUser?.is_available_for_mentorship ??
        currentUser?.isAvailableForMentorship
    );
    const rawBirthDate = currentUser?.birth_date || currentUser?.birthDate || '';
    const birthDateValue = rawBirthDate ? String(rawBirthDate).slice(0, 10) : '';
    if (myExistingEntry) {
      setMyEntryForm({
        name: myExistingEntry.name || currentUser?.name || '',
        nickname: myExistingEntry.nickname || '',
        avatarUrl: myExistingEntry.avatarUrl || currentUser?.avatar_url || '',
        generation: myExistingEntry.generation || '',
        quote: myExistingEntry.quote || '',
        isAvailableForMentorship: isMentor,
        birthDate: birthDateValue,
      });
    } else {
      setMyEntryForm({
        name: currentUser?.name || '',
        nickname: currentUser?.nickname || '',
        avatarUrl: currentUser?.avatar_url || '',
        generation: currentUser?.generation || '',
        quote: currentUser?.bio || '',
        isAvailableForMentorship: isMentor,
        birthDate: birthDateValue,
      });
    }
    setStatusAlert(null);
    setIsEditModalOpen(true);
  };

  const handleSaveMyEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (!myEntryForm.name.trim()) {
      setStatusAlert({ type: 'error', message: 'กรุณากรอกชื่อ-นามสกุล' });
      return;
    }
    if (!myEntryForm.quote.trim()) {
      setStatusAlert({ type: 'error', message: 'กรุณากรอกคำคมประจำใจ' });
      return;
    }

    try {
      setIsSaving(true);
      setStatusAlert(null);

      // บันทึกลง DB — ห้าม .catch กลืน error ทิ้ง (เดิมทำแบบนั้น ถ้าบันทึกไม่ติดหน้าจอก็ยังขึ้นว่า
      // "บันทึกเรียบร้อย" และอัปเดตรายการในหน้าเว็บ แต่พอรีเฟรชข้อมูลหายหมด) ให้ error ไหลไปที่ catch ด้านล่าง
      await api.user.updateProfile({
        name: myEntryForm.name.trim(),
        nickname: myEntryForm.nickname.trim(),
        bio: myEntryForm.quote.trim(),
        avatarUrl: myEntryForm.avatarUrl.trim(),
        generation: myEntryForm.generation,
        isAvailableForMentorship: myEntryForm.isAvailableForMentorship,
        birthDate: myEntryForm.birthDate || undefined,
        yearbookPublished: true,
      });

      setCurrentUser((prev: any) => ({
        ...prev,
        name: myEntryForm.name.trim(),
        bio: myEntryForm.quote.trim(),
        avatar_url: myEntryForm.avatarUrl.trim(),
        generation: myEntryForm.generation,
        is_available_for_mentorship: myEntryForm.isAvailableForMentorship,
        birth_date: myEntryForm.birthDate || null,
      }));

      const genNum = parseInt(myEntryForm.generation.replace(/\D/g, '')) || 0;

      const patchMine = (a: YearbookAlumnus): YearbookAlumnus =>
        String(a.id) === String(currentUser.id) || a.studentId === currentUser.student_id
          ? {
              ...a,
              name: myEntryForm.name.trim(),
              nickname: myEntryForm.nickname.trim(),
              avatarUrl: myEntryForm.avatarUrl.trim() || DEFAULT_AVATAR,
              generation: myEntryForm.generation,
              generationNumber: genNum,
              quote: myEntryForm.quote.trim(),
              bio: myEntryForm.quote.trim(),
              isAvailableForMentorship: myEntryForm.isAvailableForMentorship,
            }
          : a;
      setAlumniList((prev) => prev.map(patchMine));
      setMine((prev) => (prev ? patchMine(prev) : prev));
      // ดึงหน้าปัจจุบันใหม่ — รายการใหม่ (เพิ่งเผยแพร่) จะขึ้นในหน้าแรกของ "ล่าสุด" · ข้อมูลอื่นตรงกับ server
      setReloadKey((k) => k + 1);

      setStatusAlert({ type: 'success', message: 'บันทึกข้อมูลหนังสือรุ่นของคุณเรียบร้อยแล้ว!' });
      setTimeout(() => {
        setIsEditModalOpen(false);
        setStatusAlert(null);
      }, 1000);
    } catch (err: any) {
      console.error('Error updating my yearbook entry:', err);
      setStatusAlert({ type: 'error', message: err?.message || 'เกิดข้อผิดพลาดในการบันทึกข้อมูล' });
    } finally {
      setIsSaving(false);
    }
  };

  // รุ่น 1 ถึงปัจจุบันจาก ms_generations เรียงจากรุ่นน้อยไปมาก
  // (ไม่นับจำนวนคนต่อรุ่นจากรายการในหน้า — server แบ่งหน้า หน้านี้มีแค่ 20 คน ตัวเลขจะผิด)
  const availableGenerations = useMemo(() => {
    return Array.from(new Set(dbGenerationNumbers)).sort((a, b) => a - b);
  }, [dbGenerationNumbers]);

  const generations = useMemo(() => {
    return [
      { label: 'ทุกรุ่น', value: 'all' },
      ...availableGenerations.map((n) => ({ label: `รุ่น ${n}`, value: String(n) })),
    ];
  }, [availableGenerations]);

  // เหรียญดาวเด่น 3 อันดับแรก (นับทั้งหนังสือรุ่นฝั่ง server ไม่ขึ้นกับตัวกรอง) — แสดงเฉพาะตอนเรียง "ดาวมากสุด"
  const medalRankOf = useMemo(
    () => new Map<string, number>(sortBy === 'stars' ? Object.entries(medalRanks) : []),
    [medalRanks, sortBy]
  );

  const isFiltered =
    searchQuery.trim() !== '' ||
    selectedGeneration !== 'all' ||
    selectedCareer !== 'all' ||
    selectedProvince !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedGeneration('all');
    setSelectedCareer('all');
    setSelectedProvince('all');
  };

  // ─── แบ่งหน้า: server ส่งมาทีละ 20 การ์ด (ไม่โหลดทั้งหนังสือรุ่น — ผู้ใช้ขอให้เร็วขึ้น) ───────────
  const [page, setPage] = useState(1);
  const gridTopRef = useRef<HTMLElement>(null);

  // เปลี่ยนตัวกรอง/รุ่น/การเรียง → กลับไปหน้า 1 (ปรับ state ระหว่างเรนเดอร์ ไม่ต้องรอ effect)
  const pagingKey = [searchQuery, selectedGeneration, selectedCareer, selectedProvince, sortBy].join('|');
  const [pagingKeySeen, setPagingKeySeen] = useState(pagingKey);
  if (pagingKeySeen !== pagingKey) {
    setPagingKeySeen(pagingKey);
    setPage(1);
  }

  // คีย์ของคำขอปัจจุบัน — ยังไม่ได้คำตอบของคีย์นี้ = กำลังโหลด (ไม่ตั้ง state loading ใน effect)
  const requestKey = [pagingKey, page, reloadKey].join('|');
  useEffect(() => {
    const ctrl = new AbortController();
    api.admin
      .getYearbookPage(
        {
          page,
          pageSize: YEARBOOK_PAGE_SIZE,
          gen: selectedGeneration !== 'all' ? selectedGeneration : undefined,
          sort: sortBy,
          q: searchQuery.trim() || undefined,
          career: selectedCareer !== 'all' ? selectedCareer : undefined,
          province: selectedProvince !== 'all' ? selectedProvince : undefined,
        },
        { signal: ctrl.signal }
      )
      .then((res) => {
        const items = Array.isArray(res?.items) ? res.items : [];
        setAlumniList(items.map((item, idx) => toAlumnus(item, idx)));
        setStarredTodayIds((prev) => {
          const next = new Set(prev);
          for (const it of [...items, ...(res.mine ? [res.mine] : [])]) if (it.starredToday) next.add(String(it.id));
          return next;
        });
        setTotal(res.total ?? 0);
        if (res.pageSize) setPageSize(res.pageSize);
        setTotalAll(res.totalAll ?? 0);
        setMedalRanks(res.medalRanks ?? {});
        setMine(res.mine ? toAlumnus(res.mine) : null);
        setListError(null);
        setLoadedKey(requestKey);
        // server ปรับเลขหน้าให้อยู่ในช่วง (เช่น หน้าสุดท้ายหายไปหลังมีคนซ่อนหนังสือรุ่น)
        if (res.page && res.page !== page) setPage(res.page);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        console.error('Error fetching yearbook page:', err);
        setListError(err?.message || 'โหลดหนังสือรุ่นไม่สำเร็จ');
        setLoadedKey(requestKey);
      });
    return () => ctrl.abort();
    // requestKey รวมทุกค่าที่ใช้ในคำขอแล้ว
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const isListLoading = loadedKey === null; // ยังไม่เคยได้หน้าไหนเลย
  const isPageLoading = loadedKey !== null && loadedKey !== requestKey; // เปลี่ยนหน้า/ตัวกรองอยู่
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const pagedAlumni = alumniList;

  // สีพาสเทลตามลำดับในรายการทั้งหมด (ไม่ใช่ลำดับในหน้า) — การ์ดติดกันสีไม่ซ้ำ และเปลี่ยนหน้าแล้วสีของคนเดิมคงที่
  // การ์ดของฉัน = โทนเหลืองอำพันเสมอ (แบบเดิม) · ป๊อปอัปรายละเอียดใช้สีเดียวกับการ์ด
  const toneById = useMemo(() => {
    const map = new Map<string, TileTone>();
    alumniList.forEach((a, i) => map.set(String(a.id), PASTEL_ORDER[(pageStart + i) % PASTEL_ORDER.length]));
    return map;
  }, [alumniList, pageStart]);
  const isMine = (alumnus: YearbookAlumnus) =>
    Boolean(currentUser) &&
    (String(alumnus.id) === String(currentUser.id) || alumnus.studentId === currentUser.student_id);
  const toneOf = (alumnus: YearbookAlumnus): TileTone =>
    isMine(alumnus) ? 'amber' : toneById.get(String(alumnus.id)) ?? 'brand';

  /** เปลี่ยนหน้าแล้วเลื่อนให้หัวกริดอยู่ในจอ (ไม่ใช้ตัวเลขระยะตายตัว) + ย้ายโฟกัสไปที่กริดให้ผู้ใช้คีย์บอร์ดเริ่มจากการ์ดแรก */
  const goToPage = (next: number) => {
    setPage(Math.min(Math.max(1, next), totalPages));
    requestAnimationFrame(() => {
      const el = gridTopRef.current;
      if (!el) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      el.focus({ preventScroll: true });
    });
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 lg:group-data-[sidebar=collapsed]/shell:max-w-[1600px]">
      {/* ─── ชื่อหน้า (sr-only) + ปุ่มหลักของหน้าชิดขวา ─── */}
      <PageHeader
        title="หนังสือรุ่น"
        icon={BookOpen}
        tone="blue"
        actions={
          <button
            onClick={handleOpenMyModal}
            className={buttonClass('primary', 'md', 'shrink-0 whitespace-nowrap')}
          >
            <Edit3 className="h-4 w-4 shrink-0" aria-hidden />
            <span>
              {myExistingEntry ? 'แก้ไขข้อมูลของฉัน' : 'เพิ่มข้อมูลหนังสือรุ่น'}
            </span>
          </button>
        }
      />

      {/* ─── แถบเครื่องมือ: เลือกรุ่น + เรียงลำดับ (ขึ้นบรรทัดใหม่ได้ ไม่ตัดชื่อรุ่นทิ้งบนมือถือ) ─── */}
      <div className="flex flex-wrap items-center gap-2">
        {/* ปุ่มสำหรับกดเลือกรุ่น (คลิกแล้วเป็นดรอปดาวน์) — แสดงข้อความรุ่นที่เลือกทุกขนาดจอ
            กรองรุ่นอยู่ = พื้น primary-soft (บอกด้วยข้อความ "กำลังดู: รุ่น N" ด้วย ไม่พึ่งสีอย่างเดียว)
            shrink-0: ห้ามปุ่มเลือกรุ่นหด (แถวตัดขึ้นบรรทัดใหม่แทน ไม่ให้ไอคอนไปทับปุ่มเรียงลำดับ) */}
        <div className="relative shrink-0" ref={genDropdownWrapRef}>
          <button
            type="button"
            onClick={() => setIsGenModalOpen((v) => !v)}
            aria-expanded={isGenModalOpen}
            className={cx(
              'inline-flex min-h-10 items-center gap-2 rounded-full border pl-1.5 pr-3 text-sm font-semibold transition-colors sm:pr-4',
              selectedGeneration === 'all'
                ? 'border-line bg-surface text-fg hover:bg-surface-2'
                : 'border-transparent bg-primary-soft text-primary-soft-fg',
            )}
          >
            <IconTile icon={GraduationCap} tone="blue" size="sm" className="h-7! w-7! rounded-lg!" />
            <span className="whitespace-nowrap">
              {selectedGeneration === 'all'
                ? 'เลือกรุ่น (ทุกรุ่น)'
                : `กำลังดู: รุ่น ${selectedGeneration}`}
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 opacity-70 transition-transform duration-200 ${isGenModalOpen ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>

          {/* ─── Generation Dropdown Panel — รุ่นเป็นชิปแคปซูล 3 คอลัมน์ ที่เลือก = ชิปไล่สี ─────── */}
          {isGenModalOpen && (
            <div className="animate-popover-down absolute left-0 top-full z-40 mt-2 flex max-h-[70dvh] w-[min(90vw,21rem)] flex-col rounded-2xl border border-line bg-surface p-3 shadow-pop">
              <SectionHeader
                as="h2"
                icon={GraduationCap}
                tone="blue"
                title={`เลือกรุ่นศิษย์เก่า (${availableGenerations.length} รุ่น)`}
                className="shrink-0 px-1 pt-0.5"
              />

              {/* Quick Search Generation */}
              <div className="relative mt-3 shrink-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden />
                <input
                  type="text"
                  value={genSearch}
                  onChange={(e) => setGenSearch(e.target.value)}
                  placeholder="ค้นหารุ่น (พิมพ์เลขรุ่น เช่น 1, 43)..."
                  className={`${inputClass} pl-9`}
                />
              </div>

              {/* Show All Option */}
              <div className="mt-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGeneration('all');
                    setIsGenModalOpen(false);
                  }}
                  aria-pressed={selectedGeneration === 'all'}
                  className={cx(
                    'flex min-h-10 w-full items-center justify-between gap-2 rounded-full px-4 text-left text-sm font-semibold transition-[background-color,box-shadow,color]',
                    selectedGeneration === 'all'
                      ? 'bg-brand text-on-primary shadow-glow-sm'
                      : 'border border-line text-fg hover:bg-surface-2',
                  )}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <GraduationCap className="h-4 w-4 shrink-0" aria-hidden />
                    แสดงศิษย์เก่าทุกรุ่น
                  </span>
                  <span className={`shrink-0 text-xs font-medium ${selectedGeneration === 'all' ? '' : 'text-fg-muted'}`}>รวม {totalAll} รายการ</span>
                </button>
              </div>

              {/* รายการรุ่น 1 ถึงรุ่นปัจจุบัน (ms_generations) เรียงจากรุ่นน้อยไปมาก */}
              <div className="mt-3 flex-1 overflow-y-auto border-t border-line pt-3">
                {availableGenerations.length === 0 && (
                  <p className="flex flex-col items-center gap-2 py-4 text-center text-sm text-fg-muted">
                    <GraduationCap className="h-6 w-6" aria-hidden />
                    ยังไม่มีข้อมูลรุ่นในระบบ
                  </p>
                )}
                <div className="grid grid-cols-3 gap-1.5">
                  {availableGenerations
                    .filter((genNum) => !genSearch.trim() || String(genNum).includes(genSearch.trim()))
                    .map((genNum) => {
                      const isSelected = selectedGeneration === String(genNum);

                      return (
                        <button
                          key={genNum}
                          type="button"
                          onClick={() => {
                            setSelectedGeneration(String(genNum));
                            setIsGenModalOpen(false);
                          }}
                          aria-pressed={isSelected}
                          className={cx(
                            'inline-flex min-h-10 items-center justify-center gap-1 rounded-full px-2 text-sm font-semibold tabular-nums transition-[background-color,box-shadow,color]',
                            isSelected
                              ? 'bg-brand text-on-primary shadow-glow-sm'
                              : 'border border-line text-fg-muted hover:bg-surface-2 hover:text-fg',
                          )}
                        >
                          {isSelected && <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />}
                          <span className="whitespace-nowrap">รุ่น {genNum}</span>
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* เรียงลำดับ: ล่าสุด / ดาวมากสุด → น้อยสุด (segmented control — ที่เลือก = แคปซูลไล่สี) */}
        <div className="ml-auto inline-flex shrink-0 gap-1 rounded-full border border-line bg-surface p-1 shadow-card" role="group" aria-label="เรียงลำดับ">
          {([
            { id: 'latest', label: 'ล่าสุด', icon: false },
            { id: 'stars', label: 'ดาวมากสุด', icon: true },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              onClick={() => setSortBy(opt.id)}
              aria-pressed={sortBy === opt.id}
              className={cx(
                // px-2.5 บนมือถือ: ปุ่มเลือกรุ่น + ตัวเรียงอยู่แถวเดียวกันได้ที่จอ 390px (px-3 เกินไป 2px เลยตกบรรทัด)
                'inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-sm font-semibold transition-[background-color,box-shadow,color] sm:px-3.5',
                sortBy === opt.id ? 'bg-brand text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
              )}
            >
              {opt.icon && <Star className="h-3.5 w-3.5 fill-current" aria-hidden />}
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* ─── ALUMNI DISPLAY CONTAINER ─────────────────────────────────── */}
      {isListLoading ? (
        /* โครงการ์ดขนาดใกล้การ์ดจริง (กริดเดียวกับรายการ รูปซ้าย + ข้อความขวา) — ของจริงขึ้นแล้วหน้าไม่กระโดด */
        <div
          className="grid grid-cols-1 gap-3.5 animate-pulse sm:grid-cols-2 sm:gap-4 xl:grid-cols-3"
          role="status"
          aria-busy="true"
          aria-label="กำลังโหลดหนังสือรุ่น"
        >
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className={cx(cardClass, 'flex h-[146px] overflow-hidden sm:h-[178px]')} aria-hidden>
              <div className="w-24 shrink-0 bg-line sm:w-[110px]" />
              <div className="flex-1 space-y-2.5 p-3.5">
                <div className="h-4 w-3/4 rounded-full bg-line" />
                <div className="h-3 w-1/2 rounded-full bg-surface-2" />
                <div className="h-3 w-2/3 rounded-full bg-surface-2" />
                <div className="h-5 w-16 rounded-full bg-surface-2" />
              </div>
            </div>
          ))}
        </div>
      ) : listError && alumniList.length === 0 ? (
        <div className={cx(cardClass, 'space-y-3 p-10 text-center sm:p-14')} role="alert">
          <h3 className="text-lg font-bold text-fg">โหลดหนังสือรุ่นไม่สำเร็จ</h3>
          <p className="mx-auto max-w-sm text-sm text-fg-muted">{listError}</p>
          <button onClick={() => setReloadKey((k) => k + 1)} className={buttonClass('primary', 'md', 'mt-1')}>
            <RotateCcw className="h-4 w-4" aria-hidden />
            <span>ลองใหม่</span>
          </button>
        </div>
      ) : total === 0 ? (
        <div className={cx(cardClass, 'space-y-3 p-10 text-center sm:p-14')}>
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-fg-muted" aria-hidden>
            <Search className="h-6 w-6" />
          </span>
          <h3 className="text-lg font-bold text-fg">ไม่พบข้อมูลศิษย์เก่าตามเงื่อนไขที่ค้นหา</h3>
          <p className="mx-auto max-w-sm text-sm text-fg-muted">
            ลองปรับเปลี่ยนคำค้นหา หรือกดปุ่มรีเซ็ตเพื่อแสดงผลศิษย์เก่าทั้งหมด
          </p>
          <button
            onClick={resetFilters}
            className={buttonClass('primary', 'md', 'mt-1')}
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
            <span>แสดงผลศิษย์เก่าทั้งหมด</span>
          </button>
        </div>
      ) : (
        // หัวกริด = จุดที่เลื่อนจอกลับมาเมื่อเปลี่ยนหน้า (scroll-mt เผื่อแถบบนของมือถือ) · tabIndex -1 ให้ย้ายโฟกัสมาได้
        <section
          ref={gridTopRef}
          tabIndex={-1}
          aria-label={`รายชื่อในหนังสือรุ่น หน้า ${currentPage} จาก ${totalPages}`}
          aria-busy={isPageLoading}
          className={cx('scroll-mt-20 space-y-5 outline-none transition-opacity lg:scroll-mt-6', isPageLoading && 'opacity-60')}
        >
          {viewMode === 'grid' ? (
        /* ── PASTEL GRID VIEW — การ์ดแนวนอนแบบเดิม: รูปชิดซ้ายเต็มความสูง พื้นการ์ดไล่สีพาสเทล ป้ายรุ่นสีเดียวกับการ์ด
           คำคมตัวเอียง ปุ่มดาวมุมขวาล่าง ปุ่มเขียว "ให้คำแนะนำ" บนรูป
           ทั้งการ์ดกดได้ผ่านปุ่มชื่อ (after:inset-0 คลุมการ์ด) — คีย์บอร์ด/โปรแกรมอ่านจอเข้าถึงได้ · ปุ่มดาวอยู่ชั้นบน (z-10) */
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
          {pagedAlumni.map((alumnus) => {
            const isMe = isMine(alumnus);
            const tone = toneOf(alumnus);
            const pastel = PASTEL[tone];
            const medalRank = medalRankOf.get(String(alumnus.id));
            const medal = medalRank ? MEDALS[medalRank - 1] : null;
            const starredToday = starredTodayIds.has(String(alumnus.id));

            return (
              <article
                key={alumnus.id}
                className={cx(
                  'group relative isolate flex items-stretch overflow-hidden rounded-card border border-line bg-surface bg-linear-to-r to-transparent shadow-card',
                  pastel.card,
                  cardInteractiveClass,
                )}
              >
                {/* แสงจางมุมขวาล่าง — ตกแต่งล้วน */}
                <span aria-hidden className="pointer-events-none absolute -bottom-6 -right-6 -z-10 h-20 w-20 rounded-full bg-surface/50 blur-xl" />

                {/* เหรียญดาวเด่น (เฉพาะตอนเรียงดาวมากสุด) มุมขวาบน — ไอคอนเหรียญสี */}
                {medal && (
                  <span
                    className={cx(
                      'absolute right-2.5 top-2.5 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-surface shadow-card',
                      medal.disc,
                    )}
                    role="img"
                    title={`ดาวเด่นอันดับ ${medalRank}`}
                    aria-label={`ดาวเด่นอันดับ ${medalRank}`}
                  >
                    <Medal className="h-5 w-5" aria-hidden />
                  </span>
                )}

                {/* 1. รูปสี่เหลี่ยม (ซ้าย ยืดเต็มความสูง ชิดขอบการ์ด) */}
                <div className="relative w-24 shrink-0 overflow-hidden sm:w-[110px]">
                  <img
                    src={sizedSrc(alumnus.avatarUrl, 190)}
                    onError={fallbackToDefaultAvatar}
                    alt={alumnus.name}
                    width={110}
                    height={190}
                    loading="lazy"
                    decoding="async"
                    className="h-full min-h-[135px] w-full bg-surface-2 object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>

                {/* RIGHT: ป้าย + ชื่อ + คำคม · ปุ่มดาวตรึงมุมขวาล่าง (เว้นที่ด้านล่างไว้ให้)
                    ชิดบน (justify-start) — ป้ายรุ่น/ชื่ออยู่ระดับเดียวกันทุกใบ ไม่ว่าจะมีคำคมหรือไม่ (เจ้าของเว็บขอ 29 ธ.ค. 2569) */}
                <div className={cx('flex min-w-0 flex-1 flex-col justify-start gap-1.5 pb-11 pl-4 pt-3.5', medal ? 'pr-14' : 'pr-4')}>
                  {/* 2. รุ่น (สีเดียวกับการ์ด) + สถานะ — min-h กันชื่อขยับขึ้นเมื่อการ์ดไม่มีป้าย */}
                  <div className="flex min-h-6 flex-wrap items-center gap-1.5">
                    {alumnus.generation && (
                      <span className={cx('inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-bold', pastel.badge)}>
                        {alumnus.generation}
                      </span>
                    )}
                    {alumnus.studentStatus === 'studying' && (
                      <Badge tone="accent" className="whitespace-nowrap font-semibold">ศิษย์ปัจจุบัน</Badge>
                    )}
                    {alumnus.isGenerationLeader && (
                      <Badge tone="warning" className="whitespace-nowrap font-semibold">
                        <Crown className="h-3.5 w-3.5" aria-hidden />
                        Head
                      </Badge>
                    )}
                    {isMe && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-warning px-2.5 py-0.5 text-xs font-bold text-on-warning">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden />
                        ของฉัน
                      </span>
                    )}
                  </div>

                  {/* 3. ชื่อ = ปุ่มเปิดรายละเอียด (คลุมทั้งการ์ด) — ขึ้นบรรทัดใหม่ได้ 2 บรรทัด แทนการตัดเป็น … */}
                  <h3 className="text-base font-bold leading-snug text-fg">
                    <button
                      type="button"
                      onClick={() => setSelectedAlumnus(alumnus)}
                      className="text-left after:absolute after:inset-0 after:content-['']"
                    >
                      <span className="line-clamp-2">
                        {alumnus.name}
                        {alumnus.nickname ? <span className="ml-1 text-sm font-medium text-fg-muted">({alumnus.nickname})</span> : null}
                      </span>
                    </button>
                  </h3>

                  {/* 3.1 ฉายาหลัก (ฉายาเดียว ไม่ให้การ์ดรก — ดูทั้งหมดในป๊อปอัป) */}
                  {renderTitleChips(alumnus.titles, 1)}

                  {/* 4. คำคม (ตัวเอียงแบบเดิม) */}
                  {alumnus.quote && (
                    <p className="line-clamp-2 text-sm italic leading-relaxed text-fg-muted">
                      &ldquo;{alumnus.quote}&rdquo;
                    </p>
                  )}

                  {/* 4.1 สติกเกอร์ที่เพื่อนแปะบนคำคม */}
                  <QuoteStickers stickers={alumnus.stickers} size={20} />

                  {/* 5. ปุ่มให้ดาว (ดาวสะสม) — มุมขวาล่างของการ์ด */}
                  <button
                    onClick={(e) => handleGiveStar(e, alumnus)}
                    disabled={isOwnEntry(alumnus) || starredToday || givingStarId !== null}
                    title={starButtonTitle(alumnus)}
                    aria-label={`${alumnus.starCount ?? 0} ดาว · ${starButtonTitle(alumnus)}`}
                    className={starChipClass(starredToday, 'absolute bottom-3 right-3 z-10')}
                  >
                    {givingStarId === String(alumnus.id) ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                    ) : (
                      <Star
                        className={`h-3.5 w-3.5 ${
                          starredToday || (alumnus.starCount ?? 0) > 0
                            ? 'fill-warning text-warning'
                            : 'fill-transparent text-warning'
                        }`}
                        aria-hidden
                      />
                    )}
                    <span>{alumnus.starCount ?? 0}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
          ) : (
        /* ── LIST VIEW ── (ยังไม่มีปุ่มสลับมาโหมดนี้ — คงไว้ให้หน้าตาตรงกับระบบดีไซน์) */
        <div className={cx(cardClass, 'divide-y divide-line overflow-hidden')}>
          {pagedAlumni.map((alumnus) => {
            const isMe = isMine(alumnus);
            const medalRank = medalRankOf.get(String(alumnus.id));
            const starredToday = starredTodayIds.has(String(alumnus.id));

            return (
              <div
                key={alumnus.id}
                className="relative flex flex-col justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-2 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {/* 1. รูปภาพวงกลม */}
                  <img
                    src={sizedSrc(alumnus.avatarUrl, 48)}
                    onError={fallbackToDefaultAvatar}
                    width={48}
                    height={48}
                    alt={alumnus.name}
                    loading="lazy"
                    decoding="async"
                    className="h-12 w-12 shrink-0 rounded-full bg-surface-2 object-cover"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {medalRank && (
                        <span
                          className={cx(
                            'flex h-6 w-6 shrink-0 items-center justify-center',
                            MEDALS[medalRank - 1].disc,
                          )}
                          role="img"
                          title={`ดาวเด่นอันดับ ${medalRank}`}
                          aria-label={`ดาวเด่นอันดับ ${medalRank}`}
                        >
                          <Medal className="h-5 w-5" aria-hidden />
                        </span>
                      )}
                      {/* 2. ชื่อ = ปุ่มเปิดรายละเอียด (คลุมทั้งแถว) */}
                      <h4 className="min-w-0 text-base font-semibold text-fg">
                        <button
                          type="button"
                          onClick={() => setSelectedAlumnus(alumnus)}
                          className="text-left after:absolute after:inset-0 after:content-['']"
                        >
                          {alumnus.name} {alumnus.nickname ? `(${alumnus.nickname})` : ''}
                        </button>
                      </h4>
                      {/* 3. รุ่น */}
                      <Badge tone="accent" className="shrink-0 whitespace-nowrap">{alumnus.generation}</Badge>
                      {isMe && (
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-warning px-2.5 py-0.5 text-xs font-bold text-on-warning">
                          <Sparkles className="h-3.5 w-3.5" aria-hidden />
                          ฉัน
                        </span>
                      )}
                      {renderTitleChips(alumnus.titles, 1)}
                    </div>
                    {alumnus.quote && (
                      <p className="mt-0.5 line-clamp-2 max-w-md text-sm italic leading-relaxed text-fg-muted">
                        &ldquo;{alumnus.quote}&rdquo;
                      </p>
                    )}
                    <QuoteStickers stickers={alumnus.stickers} size={18} className="mt-1" />
                  </div>
                </div>

                {/* ปุ่มให้ดาว */}
                <div className="flex shrink-0 items-center justify-end">
                  <button
                    onClick={(e) => handleGiveStar(e, alumnus)}
                    disabled={isOwnEntry(alumnus) || starredToday || givingStarId !== null}
                    title={starButtonTitle(alumnus)}
                    aria-label={`${alumnus.starCount ?? 0} ดาว · ${starButtonTitle(alumnus)}`}
                    className={starChipClass(starredToday, 'relative z-10')}
                  >
                    <Star className={`h-3.5 w-3.5 ${
                      starredToday || (alumnus.starCount ?? 0) > 0 ? 'fill-warning text-warning' : 'fill-transparent text-warning'
                    }`} aria-hidden />
                    <span>{alumnus.starCount ?? 0}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
          )}

          {/* ─── แถบเลือกหน้า (ทีละ 20 คน) — หน้าปัจจุบัน = แคปซูลไล่สี + aria-current ─── */}
          {totalPages > 1 && (
            <nav
              aria-label="เลือกหน้าหนังสือรุ่น"
              className={cx(cardClass, 'flex flex-col items-center justify-between gap-3 p-3 sm:flex-row sm:px-4')}
            >
              <p className="text-sm text-fg-muted">
                แสดง <span className="font-semibold tabular-nums text-fg">{pageStart + 1}–{pageStart + pagedAlumni.length}</span> จาก{' '}
                <span className="font-semibold tabular-nums text-fg">{total}</span> คน
              </p>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => goToPage(currentPage - 1)}
                  className={buttonClass('secondary', 'sm', 'whitespace-nowrap')}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                  ก่อนหน้า
                </button>
                <ul className="flex items-center gap-1">
                  {pageItems(currentPage, totalPages).map((item, i) =>
                    item === 'gap' ? (
                      <li key={`gap-${i}`} className="px-1 text-sm text-fg-muted" aria-hidden>
                        …
                      </li>
                    ) : (
                      <li key={item}>
                        <button
                          type="button"
                          onClick={() => goToPage(item)}
                          aria-current={item === currentPage ? 'page' : undefined}
                          aria-label={`หน้า ${item}`}
                          className={cx(
                            'h-9 min-w-9 rounded-full px-2 text-sm tabular-nums transition-[background-color,box-shadow,color]',
                            item === currentPage
                              ? 'bg-brand font-semibold text-on-primary shadow-glow-sm'
                              : 'font-medium text-fg-muted hover:bg-surface-2 hover:text-fg',
                          )}
                        >
                          {item}
                        </button>
                      </li>
                    ),
                  )}
                </ul>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => goToPage(currentPage + 1)}
                  className={buttonClass('secondary', 'sm', 'whitespace-nowrap')}
                >
                  ถัดไป
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
              {/* บอกหน้าปัจจุบันให้โปรแกรมอ่านจอเมื่อเปลี่ยนหน้า */}
              <p className="sr-only" aria-live="polite">
                หน้า {currentPage} จาก {totalPages}
              </p>
            </nav>
          )}
        </section>
      )}

      {/* ─── Add/Edit My Yearbook Entry Modal ────────────────────────────── */}
      {isEditModalOpen && (
        <ModalPortal onClose={() => setIsEditModalOpen(false)}>
          <div
            onClick={() => setIsEditModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 animate-fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="yearbook-edit-title"
              className="relative max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border border-line bg-surface p-5 shadow-pop sm:p-6"
            >
              <button aria-label="ปิด"
                onClick={() => setIsEditModalOpen(false)}
                className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>

              <div className="border-b border-line pb-4 pr-10">
                <h2 id="yearbook-edit-title" className="flex items-center gap-3 text-lg font-bold text-fg">
                  <IconTile icon={BookOpen} tone="blue" size="md" />
                  <span>
                    {myExistingEntry ? 'แก้ไขข้อมูลหนังสือรุ่นของฉัน' : 'เพิ่มข้อมูลหนังสือรุ่นของฉัน'}
                  </span>
                </h2>
                <p className="mt-2 text-sm text-fg-muted">
                  (1 บัญชีผู้ใช้สามารถสร้างข้อมูลหนังสือรุ่นได้ 1 รายการ)
                </p>
              </div>

              {statusAlert && (
                <div
                  className={`flex items-start gap-2 rounded-control px-3 py-2.5 text-sm ${
                    statusAlert.type === 'success'
                      ? 'bg-success-soft text-success-fg'
                      : 'bg-danger-soft text-danger-fg'
                  }`}
                >
                  {statusAlert.type === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  ) : (
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  )}
                  <span>{statusAlert.message}</span>
                </div>
              )}

              <form onSubmit={handleSaveMyEntry} className="space-y-4">
                {/* ชื่อ & ชื่อเล่น */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="yearbook-name" className="mb-1.5 block text-sm font-medium text-fg">
                      ชื่อ - นามสกุล *
                    </label>
                    <input
                      id="yearbook-name"
                      type="text"
                      required
                      maxLength={FIELD_LIMITS.name}
                      value={myEntryForm.name}
                      onChange={(e) => setMyEntryForm({ ...myEntryForm, name: e.target.value })}
                      placeholder="เช่น สมชาย ใจดี"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="yearbook-nickname" className="mb-1.5 block text-sm font-medium text-fg">
                      ชื่อเล่น
                    </label>
                    <input
                      id="yearbook-nickname"
                      type="text"
                      value={myEntryForm.nickname}
                      onChange={(e) => setMyEntryForm({ ...myEntryForm, nickname: e.target.value })}
                      placeholder="เช่น ชาย"
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* เลือกรุ่น */}
                <div>
                  <label id="yearbook-gen-label" className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-fg">
                    <GraduationCap className="h-4 w-4 text-fg-muted" aria-hidden /> รุ่น (Generation) *
                  </label>
                  <div ref={genSelectRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setIsGenSelectOpen((v) => !v)}
                      aria-haspopup="listbox"
                      aria-expanded={isGenSelectOpen}
                      aria-labelledby="yearbook-gen-label yearbook-gen-value"
                      className={cx(
                        inputClass,
                        'flex items-center justify-between gap-2 text-left',
                        isGenSelectOpen && 'border-primary ring-4 ring-primary/15',
                      )}
                    >
                      <span id="yearbook-gen-value" className={myEntryForm.generation ? '' : 'text-fg-subtle'}>{myEntryForm.generation || 'เลือกรุ่น'}</span>
                      <ChevronDown className={`h-4 w-4 shrink-0 text-fg-muted transition-transform duration-200 ${isGenSelectOpen ? 'rotate-180' : ''}`} aria-hidden />
                    </button>

                    {isGenSelectOpen && (
                      <div
                        role="listbox"
                        aria-labelledby="yearbook-gen-label"
                        className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-56 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-pop animate-popover-down"
                      >
                        {sortedGenerationOptions.map((gen) => {
                          const isSelected = gen === myEntryForm.generation;
                          return (
                            <button
                              key={gen}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                setMyEntryForm({ ...myEntryForm, generation: gen });
                                setIsGenSelectOpen(false);
                              }}
                              className={`flex min-h-10 w-full cursor-pointer items-center justify-between rounded-control px-3 text-left text-sm transition-colors ${
                                isSelected ? 'bg-primary-soft font-medium text-primary-soft-fg' : 'text-fg hover:bg-surface-2'
                              }`}
                            >
                              {gen}
                              {isSelected && <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* วันเกิด (ใช้แสดงในวิดเจ็ต "สุขสันต์วันเกิด" หน้าฟีดเมื่อถึงวันจริง) */}
                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-fg">
                    <CalendarDays className="h-4 w-4 text-fg-muted" aria-hidden /> วันเกิด
                  </label>
                  <DatePicker
                    value={myEntryForm.birthDate}
                    onChange={(birthDate) => setMyEntryForm({ ...myEntryForm, birthDate })}
                    placeholder="เลือกวันเกิด"
                    disableFuture
                    triggerClassName={inputClass}
                  />
                  <p className="mt-1.5 text-xs text-fg-muted">
                    ระบบจะแสดงคุณในวิดเจ็ต &ldquo;สุขสันต์วันเกิด&rdquo; หน้าฟีดเมื่อถึงวันเกิดจริงของคุณ
                  </p>
                </div>

                {/* อัปโหลดรูปภาพประจำตัว */}
                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 text-sm font-medium text-fg">
                    <ImageIcon className="h-4 w-4 text-fg-muted" aria-hidden /> รูปภาพประจำตัว (Upload Photo)
                  </label>

                  <div className="flex items-center gap-3">
                    {/* Preview Thumbnail */}
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[14px] bg-surface-2 ring-2 ring-line">
                      {myEntryForm.avatarUrl ? (
                        <img src={myEntryForm.avatarUrl} alt="Preview" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-fg-muted">
                          <ImageIcon className="h-6 w-6" aria-hidden />
                        </div>
                      )}
                    </div>

                    <div className="flex-1">
                      {/* File Upload Input Button — input ซ่อนแบบ sr-only (ยังกด Tab มาโฟกัสได้) กรอบโฟกัสแสดงที่ปุ่ม */}
                      <label
                        className={buttonClass(
                          'secondary',
                          'md',
                          'cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                        )}
                      >
                        <Upload className="h-4 w-4" aria-hidden />
                        <span>อัปโหลดรูปภาพจากไฟล์...</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            try {
                              // ย่อรูปก่อน — รูปเต็มขนาดเกินเพดาน body ของ server ทำให้บันทึกไม่ติด
                              const dataUrl = await resizeImageToDataUrl(file);
                              setMyEntryForm((prev) => ({ ...prev, avatarUrl: dataUrl }));
                            } catch (err: any) {
                              setStatusAlert({ type: 'error', message: err?.message || 'ไม่สามารถอ่านไฟล์รูปภาพได้' });
                            }
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>

                {/* คำคมประจำใจ */}
                <div className="space-y-1.5">
                  <label htmlFor="yearbook-quote" className="flex items-center gap-1.5 text-sm font-medium text-fg">
                    <Quote className="h-4 w-4 text-fg-muted" aria-hidden /> คำคมประจำใจ (Senior Quote) *
                  </label>
                  <textarea
                    id="yearbook-quote"
                    rows={3}
                    maxLength={180}
                    required
                    value={myEntryForm.quote}
                    onChange={(e) => setMyEntryForm({ ...myEntryForm, quote: e.target.value })}
                    placeholder="พิมพ์คำคมตลกๆ หรือคติประจำใจของคุณที่นี่..."
                    className={`${inputClass} py-2.5 leading-relaxed`}
                  />
                  <div className="flex items-center justify-between text-xs text-fg-muted">
                    <span>จำกัดไม่เกิน 180 ตัวอักษร</span>
                    <span className="tabular-nums">{myEntryForm.quote.length} / 180</span>
                  </div>
                </div>


                <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
                  <button
                    type="button"
                    onClick={() => setIsEditModalOpen(false)}
                    className={buttonClass('secondary', 'md')}
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className={buttonClass('primary', 'md')}
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        <span>กำลังบันทึก...</span>
                      </>
                    ) : (
                      <span>{myExistingEntry ? 'บันทึกการแก้ไข' : 'สร้างข้อมูลหนังสือรุ่น'}</span>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* ─── Detail Modal ────────────────────────────────────────────── */}
      {selectedAlumnus && (
        <ModalPortal onClose={() => setSelectedAlumnus(null)}>
          <div
            onClick={() => setSelectedAlumnus(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 animate-fade-in"
          >
            {/* กรอบนอก (ไม่ตัดขอบ) ให้สติกเกอร์ยื่นออกนอกการ์ดได้ · การ์ดจริงเลื่อนได้อยู่ข้างใน */}
            <div
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="yearbook-detail-name"
              className="relative w-full max-w-md"
            >
            <div className="relative isolate max-h-[90dvh] space-y-5 overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-pop">
              {/* แสงจางสีประจำตัวด้านบน — ตกแต่งล้วน */}
              <span
                aria-hidden
                className={cx('pointer-events-none absolute -top-20 left-1/2 -z-10 h-48 w-72 -translate-x-1/2 rounded-full blur-3xl', PASTEL[toneOf(selectedAlumnus)].glow)}
              />
              <button aria-label="ปิด"
                onClick={() => setSelectedAlumnus(null)}
                className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>

              {/* Profile Header (Photo, Gen, Name) */}
              <div className="space-y-3 text-center">
                <div className="relative inline-block">
                  <div className={cx('rounded-[22px] bg-linear-to-br p-1 shadow-card', TILE_TONE[toneOf(selectedAlumnus)])}>
                    <img
                      src={sizedSrc(selectedAlumnus.avatarUrl, 128)}
                      onError={fallbackToDefaultAvatar}
                      width={128}
                      height={128}
                      alt={selectedAlumnus.name}
                      className="mx-auto h-32 w-32 rounded-[18px] bg-surface-2 object-cover"
                    />
                  </div>
                  {selectedAlumnus.isAvailableForMentorship && (
                    // ป้ายเขียวบนการ์ดเอาออกแล้ว (เจ้าของเว็บ: "เอาเขียวๆออก") — เหลือบอกในป๊อปอัปเป็นป้ายสีแบรนด์อ่อน
                    <span className="absolute -bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-line bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary-soft-fg shadow-card">
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden /> ยินดีให้คำแนะนำ
                    </span>
                  )}
                </div>

                <div className="pt-1">
                  <div className="mb-2 flex flex-wrap items-center justify-center gap-1.5">
                    <Badge tone="accent" className="whitespace-nowrap font-semibold">
                      {selectedAlumnus.generation}
                    </Badge>
                    {selectedAlumnus.studentStatus === 'studying' ? (
                      <Badge tone="primary">
                        ศิษย์ปัจจุบัน{selectedAlumnus.gradYear ? ` · คาดว่าจบ ${selectedAlumnus.gradYear}` : ''}
                      </Badge>
                    ) : (
                      selectedAlumnus.gradYear && (
                        <Badge className="whitespace-nowrap">
                          จบปี {selectedAlumnus.gradYear}
                        </Badge>
                      )
                    )}
                  </div>
                  <h2 id="yearbook-detail-name" className="text-xl font-bold text-fg">
                    {selectedAlumnus.name} {selectedAlumnus.nickname ? `(${selectedAlumnus.nickname})` : ''}
                  </h2>
                  {selectedAlumnus.studentId && (
                    <p className="mt-0.5 text-sm tabular-nums text-fg-muted">
                      รหัส: {selectedAlumnus.studentId}
                    </p>
                  )}
                  {/* ฉายาจากเพื่อน: แถวบน = ฉายาหลัก (ที่เจ้าของเลือกโชว์ ไม่มีใช้อันที่เห็นด้วยมากสุด)
                      แถวล่าง = อีก 2 อันดับที่เห็นด้วยมากสุด ซ้าย-ขวา ที่เหลือ +N · ยาวเกิน 15 ตัวย่อเป็น … กดขยายได้ */}
                  {selectedAlumnus.titles && selectedAlumnus.titles.length > 0 && (() => {
                    const all = selectedAlumnus.titles;
                    const main = all.find((t) => t.isFeatured) ?? all[0];
                    const others = all.filter((t) => t !== main);
                    // ฉายายาวเกิน 15 ตัว TitleTag ย่อเป็น … เอง และชี้/แตะเพื่อดูฉายาเต็ม (แทนปุ่มกดขยายแบบเดิม)
                    const renderChip = (t: (typeof all)[number], isMain: boolean) => (
                      <TitleTag
                        key={`${selectedAlumnus.id}:${t.label}`}
                        label={t.label}
                        featured={t.isFeatured}
                        size={isMain ? 'md' : 'sm'}
                        suffix={`· ${t.voteCount}`}
                      />
                    );
                    return (
                      <div className="mt-2 space-y-1.5">
                        <div className="flex justify-center">{renderChip(main, true)}</div>
                        {others.length > 0 && (
                          <div className="flex flex-wrap items-center justify-center gap-1.5">
                            {others.slice(0, 2).map((t) => renderChip(t, false))}
                            {others.length > 2 && (
                              <span
                                className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-fg-muted"
                                title={others.slice(2).map((t) => t.label).join(', ')}
                              >
                                +{others.length - 2}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Senior Quote (คำคมประจำใจ) — พื้นที่ย่อยไม่มีกรอบ (ไม่ซ้อนการ์ดในการ์ด) · เครื่องหมายคำพูดใหญ่ไล่สี */}
              {selectedAlumnus.quote && (
                <div className="rounded-control bg-surface-2 px-5 pb-4 pt-3 text-center">
                  <span className="text-gradient block text-4xl font-bold leading-none" aria-hidden>&ldquo;</span>
                  <p className="text-base font-medium leading-relaxed text-fg">
                    {selectedAlumnus.quote}
                  </p>
                </div>
              )}

              {/* Workplace & Position Info (ข้อมูลที่ทำงานและตำแหน่งงาน) — รายการคั่นด้วยเส้น ไม่มีกล่องซ้อน */}
              <div className="space-y-3 border-t border-line pt-4 text-left">
                <div className="flex items-center gap-3">
                  <IconTile icon={Briefcase} tone="blue" size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-fg-muted">ตำแหน่งงาน</p>
                    <p className="break-words text-sm font-medium text-fg">
                      {selectedAlumnus.position || 'ไม่ได้ระบุ'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <IconTile icon={Building2} tone="cyan" size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-fg-muted">สถานที่ทำงาน / องค์กร</p>
                    <p className="break-words text-sm font-medium text-fg">
                      {selectedAlumnus.company || 'ไม่ได้ระบุ'}
                    </p>
                  </div>
                </div>

                {(selectedAlumnus.province || selectedAlumnus.careerType) && (
                  <div className="flex items-center gap-3">
                    <IconTile icon={MapPin} tone="emerald" size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-fg-muted">พื้นที่ & ประเภทสายงาน</p>
                      <p className="break-words text-sm font-medium text-fg">
                        {selectedAlumnus.province || 'ไม่ระบุจังหวัด'} {selectedAlumnus.careerType ? `• ${selectedAlumnus.careerType}` : ''}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* ให้ดาว — ตัวเดียวกับปุ่มบนการ์ด (ปุ่มหลักของป๊อปอัปนี้)
                  ให้ได้ = ปุ่มหลักไล่สี · วันนี้ให้แล้ว = แคปซูลเหลืองอ่อน · คำคมของตัวเอง = แคปซูลขอบเทา (ทุกแบบมีข้อความบอกสถานะ) */}
              <div className="flex justify-center">
                <button
                  onClick={(e) => handleGiveStar(e, selectedAlumnus)}
                  disabled={isOwnEntry(selectedAlumnus) || starredTodayIds.has(String(selectedAlumnus.id)) || givingStarId !== null}
                  title={starButtonTitle(selectedAlumnus)}
                  className={
                    starredTodayIds.has(String(selectedAlumnus.id))
                      ? 'inline-flex min-h-10 items-center gap-2 rounded-full bg-warning-soft px-5 text-sm font-semibold text-warning-fg disabled:cursor-default'
                      : isOwnEntry(selectedAlumnus)
                        ? 'inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-surface px-5 text-sm font-semibold text-fg-muted disabled:cursor-default'
                        : buttonClass('primary', 'md')
                  }
                >
                  {givingStarId === String(selectedAlumnus.id) ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <Star
                      className={`h-4 w-4 ${
                        starredTodayIds.has(String(selectedAlumnus.id)) || isOwnEntry(selectedAlumnus)
                          ? 'fill-warning text-warning'
                          : 'fill-current'
                      }`}
                      aria-hidden
                    />
                  )}
                  <span>
                    {isOwnEntry(selectedAlumnus)
                      ? `คำคมของคุณได้ ${selectedAlumnus.starCount ?? 0} ดาว`
                      : starredTodayIds.has(String(selectedAlumnus.id))
                        ? `วันนี้ให้ดาวแล้ว · ★ ${selectedAlumnus.starCount ?? 0}`
                        : `ให้ดาว · 2 แต้ม · ★ ${selectedAlumnus.starCount ?? 0}`}
                  </span>
                </button>
              </div>
            </div>

            {/* สติกเกอร์ที่เพื่อนแปะ — อยู่นอกกล่องที่เลื่อนได้ จึงยื่นออกนอกขอบการ์ดได้ */}
            <StickerScatter
              key={String(selectedAlumnus.id)}
              pieces={selectedAlumnus.placements}
              removal={
                isOwnEntry(selectedAlumnus)
                  ? {
                      cost: STICKER_REMOVE_COST,
                      refund: STICKER_REMOVE_REFUND,
                      canAfford: true, // หนังสือรุ่นไม่ได้โหลดแต้มคงเหลือ — server ตรวจและแจ้งเองถ้าแต้มไม่พอ
                      onRemove: (placementId) => handleRemoveSticker(selectedAlumnus, placementId),
                    }
                  : undefined
              }
            />
            </div>
          </div>
        </ModalPortal>
      )}

    </div>
  );
}

/** สติกเกอร์ที่เพื่อนแปะบนคำคม — แสดงใต้คำคมในการ์ด/รายการ/ป๊อปอัป */
function QuoteStickers({
  stickers,
  size,
  showNames = false,
  className = '',
}: {
  stickers?: YearbookAlumnus['stickers'];
  size: number;
  showNames?: boolean;
  className?: string;
}) {
  if (!stickers || stickers.length === 0) return null;
  return (
    <div className={`flex flex-wrap items-center gap-1 ${className}`} aria-label="สติกเกอร์จากเพื่อน">
      {stickers.map((s) => (
        <span
          key={s.id}
          className="inline-flex items-center gap-0.5 rounded-full bg-surface-2 pr-1.5"
          title={`${s.name}${s.count > 1 ? ` ×${s.count}` : ''}`}
        >
          <StickerFace sticker={s} size={size} />
          {showNames && <span className="text-xs font-medium text-fg-muted">{s.name}</span>}
          {s.count > 1 && <span className="text-xs font-medium tabular-nums text-fg-muted">×{s.count}</span>}
        </span>
      ))}
    </div>
  );
}
