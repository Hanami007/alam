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
  Upload,
  Image as ImageIcon,
  Building2,
  MessageCircle,
  CalendarDays,
  Crown,
  Medal,
} from 'lucide-react';
import { api } from '@/lib/api-client';
import { notifyPointsUpdated } from '@/lib/events';
import { resizeImageToDataUrl } from '@/lib/image-resize';
import { FIELD_LIMITS } from '@/lib/field-limits';
import { ModalPortal } from '@/components/ui/modal-portal';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { studyCycleYearBE } from '@/lib/student-id';
import { StickerFace, StickerScatter, TitleTag, type ScatterPiece } from '@/modules/shop/components/shop-parts';

/**
 * เหรียญดาวเด่น 3 อันดับแรก — แสดงตอนเรียง "ดาวมากสุด" (ไอคอน Medal ทอง/เงิน/ทองแดง)
 * tint = สีไอคอนบนพื้นขาว · ringTint = สีไอคอนบนวงกลมสี (เข้มขึ้นให้อ่านออก)
 */
const MEDALS = [
  { ring: 'bg-yellow-300', tint: 'text-amber-500', ringTint: 'text-amber-700' },
  { ring: 'bg-slate-200', tint: 'text-slate-400', ringTint: 'text-slate-500' },
  { ring: 'bg-orange-200', tint: 'text-orange-700', ringTint: 'text-orange-700' },
];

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
  const [alumniList, setAlumniList] = useState<YearbookAlumnus[]>([]);
  const [isListLoading, setIsListLoading] = useState(true);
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
      if (e.key === 'Escape') setIsGenSelectOpen(false);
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
        // ยิงทั้ง 4 คำขอพร้อมกัน (ไม่ขึ้นต่อกัน) — เดิมรอทีละตัว · ยังอัปเดตหน้าจอตามลำดับเดิม (ผู้ใช้ → รายชื่อ → ตัวเลือกรุ่น)
        const meP = api.auth.me().catch(() => null);
        const listP = api.admin.getYearbookList().catch(() => null);
        const lookupP = fetch('/api/lookup/register-data').then((r) => r.json()).catch(() => null);

        const meRes = await meP;
        if (meRes?.user) {
          setCurrentUser(meRes.user);
        }

        const data = await listP;
        if (Array.isArray(data)) {
          const formatted: YearbookAlumnus[] = data.map((item: any, idx: number) => {
            const generationLabel = item.generation || '';
            // API ส่งมาแค่ label ("รุ่น 43") ไม่มี generationNumber แยกมาให้ ต้องแกะเลขรุ่นจาก label เอง
            // (เดิมใช้ item.generationNumber ตรงๆ ซึ่งไม่มีจริง เลย fallback เป็น 43 ทุกคน ทำให้กรองรุ่นไม่ได้ผล)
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
          });
          setAlumniList(formatted);
          setStarredTodayIds(new Set(data.filter((item: any) => item.starredToday).map((item: any) => String(item.id))));
        }
        setIsListLoading(false);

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
      } finally {
        setIsListLoading(false);
      }
    }

    loadData();
  }, []);

  // เปิดป๊อปอัปครั้งเดียวต่อ ?user= หนึ่งค่า (จำไว้ว่าเปิดแล้ว — ปิดแล้วรายการอัปเดตจะไม่เด้งกลับมาเอง)
  const [openedFromLink, setOpenedFromLink] = useState<string | null>(null);
  if (openUserId && openUserId !== openedFromLink && alumniList.length > 0) {
    setOpenedFromLink(openUserId);
    const target = alumniList.find((a) => String(a.id) === openUserId);
    if (target) setSelectedAlumnus(target);
  }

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
          <span className="rounded-full bg-white/70 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 border border-slate-200">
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
    return alumniList.find(
      (a) => String(a.id) === String(currentUser.id) || a.studentId === currentUser.student_id
    );
  }, [alumniList, currentUser]);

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

      setAlumniList((prevList) => {
        const existingIdx = prevList.findIndex(
          (a) => String(a.id) === String(currentUser.id) || a.studentId === currentUser.student_id
        );

        if (existingIdx !== -1) {
          const updated = [...prevList];
          updated[existingIdx] = {
            ...updated[existingIdx],
            name: myEntryForm.name.trim(),
            nickname: myEntryForm.nickname.trim(),
            avatarUrl: myEntryForm.avatarUrl.trim(),
            generation: myEntryForm.generation,
            generationNumber: genNum,
            quote: myEntryForm.quote.trim(),
            bio: myEntryForm.quote.trim(),
            isAvailableForMentorship: myEntryForm.isAvailableForMentorship,
          };
          return updated;
        } else {
          const newEntry: YearbookAlumnus = {
            id: currentUser.id || `user-${Date.now()}`,
            studentId: currentUser.student_id || '',
            name: myEntryForm.name.trim(),
            nickname: myEntryForm.nickname.trim(),
            generation: myEntryForm.generation,
            generationNumber: genNum,
            gradYear: currentUser.expected_graduation_year ? String(currentUser.expected_graduation_year) : '',
            studentStatus: currentUser.student_status === 'studying' ? 'studying' : 'alumni',
            position: currentUser.position || '',
            company: currentUser.company || '',
            careerType: currentUser.career_type || '',
            province: currentUser.province || '',
            avatarUrl: myEntryForm.avatarUrl.trim() || DEFAULT_AVATAR,
            quote: myEntryForm.quote.trim(),
            bio: myEntryForm.quote.trim(),
            skills: [],
            starCount: 0,
            isAvailableForMentorship: myEntryForm.isAvailableForMentorship,
          };
          return [newEntry, ...prevList];
        }
      });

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

  // จำนวนสมาชิกในหนังสือรุ่นแยกตามเลขรุ่น — แสดงข้างตัวเลือกรุ่น
  const memberCountByGeneration = useMemo(() => {
    const counts = new Map<number, number>();
    for (const a of alumniList) {
      if (a.generationNumber > 0) counts.set(a.generationNumber, (counts.get(a.generationNumber) ?? 0) + 1);
    }
    return counts;
  }, [alumniList]);

  // รุ่น 1 ถึงปัจจุบันจาก ms_generations + รุ่นที่มีสมาชิกอยู่จริง (กันรุ่นหล่นหายถ้าโหลดตารางรุ่นไม่สำเร็จ)
  // เรียงจากรุ่นน้อยไปมาก
  const availableGenerations = useMemo(() => {
    return Array.from(new Set([...dbGenerationNumbers, ...memberCountByGeneration.keys()])).sort((a, b) => a - b);
  }, [dbGenerationNumbers, memberCountByGeneration]);

  const generations = useMemo(() => {
    return [
      { label: 'ทุกรุ่น', value: 'all' },
      ...availableGenerations.map((n) => ({ label: `รุ่น ${n}`, value: String(n) })),
    ];
  }, [availableGenerations]);

  const careerOptions = useMemo(() => {
    const types = [...new Set(alumniList.map((a) => a.careerType).filter(Boolean))];
    return [{ label: 'ทุกสายงาน', value: 'all' }, ...types.map((t) => ({ label: t, value: t }))];
  }, [alumniList]);

  const provinceOptions = useMemo(() => {
    const list = [...new Set(alumniList.map((a) => a.province).filter(Boolean))];
    return [{ label: 'ทุกจังหวัด', value: 'all' }, ...list.map((p) => ({ label: p, value: p }))];
  }, [alumniList]);

  const filteredAlumni = useMemo(() => {
    const matched = alumniList.filter((alumnus) => {
      if (selectedGeneration !== 'all' && alumnus.generationNumber.toString() !== selectedGeneration) {
        return false;
      }
      if (selectedCareer !== 'all' && alumnus.careerType !== selectedCareer) {
        return false;
      }
      if (selectedProvince !== 'all' && alumnus.province !== selectedProvince) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        alumnus.name.toLowerCase().includes(q) ||
        alumnus.nickname.toLowerCase().includes(q) ||
        alumnus.studentId.includes(q) ||
        alumnus.quote.toLowerCase().includes(q) ||
        alumnus.position.toLowerCase().includes(q) ||
        alumnus.company.toLowerCase().includes(q)
      );
    });
    // ดาวมากสุด → น้อยสุด (ดาวเท่ากันคงลำดับเดิม = ล่าสุดก่อน)
    return sortBy === 'stars' ? [...matched].sort((a, b) => (b.starCount ?? 0) - (a.starCount ?? 0)) : matched;
  }, [searchQuery, selectedGeneration, selectedCareer, selectedProvince, alumniList, sortBy]);

  // เหรียญ 🥇🥈🥉 ตอนเรียง "ดาวมากสุด" (ย้ายมาจากโหมดส่งดาวในหน้าละลายแต้ม)
  // อันดับนับทั้งหนังสือรุ่น ไม่ขึ้นกับตัวกรอง · ต้องมีดาวอย่างน้อย 1 ดวง · ดาวเท่ากันใครอยู่ก่อนในรายการได้อันดับดีกว่า
  const medalRankOf = useMemo(() => {
    const ranks = new Map<string, number>();
    if (sortBy !== 'stars') return ranks;
    [...alumniList]
      .filter((a) => (a.starCount ?? 0) > 0)
      .sort((a, b) => (b.starCount ?? 0) - (a.starCount ?? 0))
      .slice(0, 3)
      .forEach((a, i) => ranks.set(String(a.id), i + 1));
    return ranks;
  }, [alumniList, sortBy]);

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

  // Pastel color palette per card index
  const PASTEL_GRADIENTS = [
    'from-rose-100 via-pink-50 to-white',
    'from-sky-100 via-blue-50 to-white',
    'from-violet-100 via-purple-50 to-white',
    'from-emerald-100 via-teal-50 to-white',
    'from-amber-100 via-yellow-50 to-white',
    'from-indigo-100 via-blue-50 to-white',
    'from-fuchsia-100 via-pink-50 to-white',
    'from-cyan-100 via-sky-50 to-white',
  ];
  const PASTEL_RINGS = [
    'ring-rose-300',
    'ring-sky-300',
    'ring-violet-300',
    'ring-emerald-300',
    'ring-amber-300',
    'ring-indigo-300',
    'ring-fuchsia-300',
    'ring-cyan-300',
  ];
  const PASTEL_BADGES = [
    'bg-rose-100 text-rose-700 border-rose-200',
    'bg-sky-100 text-sky-700 border-sky-200',
    'bg-violet-100 text-violet-700 border-violet-200',
    'bg-emerald-100 text-emerald-700 border-emerald-200',
    'bg-amber-100 text-amber-700 border-amber-200',
    'bg-indigo-100 text-indigo-700 border-indigo-200',
    'bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200',
    'bg-cyan-100 text-cyan-700 border-cyan-200',
  ];

  return (
    <div className="space-y-5 max-w-7xl lg:group-data-[sidebar=collapsed]/shell:max-w-[1600px] mx-auto px-2 sm:px-4 py-2">
      {/* ─── HERO HEADER BANNER — Soft Pastel ─────────────────────────── */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-violet-100 via-pink-50 to-sky-100 border border-pink-200/60 p-6 sm:p-8 shadow-sm">
        {/* Decorative blobs */}
        <div className="absolute -right-8 -top-8 h-48 w-48 rounded-full bg-rose-200/40 blur-3xl pointer-events-none" />
        <div className="absolute left-1/3 -bottom-8 h-40 w-40 rounded-full bg-violet-200/40 blur-2xl pointer-events-none" />
        <div className="absolute left-0 top-0 h-32 w-32 rounded-full bg-sky-200/30 blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/70 text-violet-700 text-xs font-bold backdrop-blur-sm border border-violet-200/60 shadow-xs">
              <GraduationCap className="h-3.5 w-3.5 text-violet-500" />
              <span>ทำเนียบหนังสือรุ่นศิษย์เก่า CS MJU</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-800 tracking-tight leading-tight">
              ความทรงจำ &amp; สายสัมพันธ์
              <span className="block text-transparent bg-clip-text bg-gradient-to-r from-violet-600 to-pink-500">ศิษย์เก่าแม่โจ้</span>
            </h1>
            <p className="text-sm text-slate-500 leading-relaxed max-w-lg">
              รวมเรื่องราว คำคมสุดจำ และทำเนียบศิษย์เก่าภาควิชาวิทยาการคอมพิวเตอร์
            </p>
          </div>
        </div>
      </div>

      {/* ─── ACTION BUTTONS BAR ────────────────────────────────────────── */}
      {/* มือถือ: แถวแรก = เลือกรุ่น + เรียงลำดับ, ปุ่มเพิ่ม/แก้ไขข้อมูลลงแถวสองเต็มความกว้าง (เดิมเบียดจนป้ายรุ่นหายเหลือแต่ไอคอน) */}
      {/* ห้ามปุ่มเลือกรุ่นหด (เดิม sm:shrink + flex-nowrap ทำให้จอ 640px ขึ้นไปปุ่มหดเหลือศูนย์ ไอคอนไปทับปุ่ม "ล่าสุด")
          แถวตัดขึ้นบรรทัดใหม่ได้ทุกขนาดจอถ้าที่ไม่พอ */}
      <div className="flex flex-wrap items-center gap-2">
        {/* ปุ่มสำหรับกดเลือกรุ่น (คลิกแล้วเป็นดรอปดาวน์) */}
        <div className="relative shrink-0" ref={genDropdownWrapRef}>
          <button
            type="button"
            onClick={() => setIsGenModalOpen((v) => !v)}
            aria-label={selectedGeneration === 'all' ? 'เลือกรุ่น (ทุกรุ่น)' : `เลือกรุ่น (กำลังดูรุ่น ${selectedGeneration})`}
            aria-expanded={isGenModalOpen}
            className="inline-flex min-h-[36px] max-w-full items-center gap-1.5 px-3 py-2 sm:px-4 sm:py-2.5 rounded-full bg-white border border-violet-200 text-violet-800 text-xs sm:text-sm font-bold hover:bg-violet-50 hover:border-violet-400 hover:shadow-md transition-all shadow-sm cursor-pointer active:scale-95"
          >
            <GraduationCap className="h-4 w-4 shrink-0 text-violet-500" />
            {/* ป้ายสั้นจนถึงจอใหญ่ (ไม่ถูกตัดจนเหลือแต่ไอคอน) · lg+ ที่กว้างพอค่อยแสดงป้ายเต็ม */}
            <span className="whitespace-nowrap lg:hidden">
              {selectedGeneration === 'all' ? 'ทุกรุ่น' : `รุ่น ${selectedGeneration}`}
            </span>
            <span className="hidden whitespace-nowrap lg:inline">
              {selectedGeneration === 'all'
                ? 'เลือกรุ่น (ทุกรุ่น)'
                : `กำลังดู: รุ่น ${selectedGeneration}`}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-violet-400 transition-transform duration-200 ${isGenModalOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {/* ─── Generation Dropdown Panel ─────────────────────────────── */}
          {isGenModalOpen && (
            <div className="animate-fade-in absolute left-0 top-full z-40 mt-2 w-[min(85vw,260px)] max-h-[70vh] flex flex-col rounded-[28px] border border-slate-100 bg-white p-3 shadow-2xl">
              <div className="border-b border-slate-100 pb-3 shrink-0">
                <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <GraduationCap className="h-4 w-4 text-indigo-600" />
                  <span>เลือกรุ่นศิษย์เก่า ({availableGenerations.length} รุ่น)</span>
                </h2>
              </div>

              {/* Quick Search Generation */}
              <div className="relative shrink-0 mt-3">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={genSearch}
                  onChange={(e) => setGenSearch(e.target.value)}
                  placeholder="ค้นหารุ่น (พิมพ์เลขรุ่น เช่น 1, 43)..."
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50/80 pl-10 pr-4 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none transition-all"
                />
              </div>

              {/* Show All Option */}
              <div className="shrink-0 mt-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGeneration('all');
                    setIsGenModalOpen(false);
                  }}
                  className={`w-full py-2.5 px-4 rounded-2xl text-xs font-extrabold transition-all border flex items-center justify-between cursor-pointer ${
                    selectedGeneration === 'all'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    <GraduationCap className="h-3.5 w-3.5" aria-hidden />
                    แสดงศิษย์เก่าทุกรุ่น
                  </span>
                  <span className="text-[11px] opacity-80">รวม {alumniList.length} รายการ</span>
                </button>
              </div>

              {/* รายการรุ่น 1 ถึงปัจจุบัน เรียงจากรุ่นน้อยไปมาก พร้อมจำนวนสมาชิกที่ลงหนังสือรุ่นแล้ว */}
              <div className="overflow-y-auto p-1 flex flex-col gap-1.5 flex-1 mt-3 scrollbar-hide">
                {availableGenerations.length === 0 && (
                  <p className="text-xs text-slate-400 text-center py-4">ยังไม่มีข้อมูลรุ่นในระบบ</p>
                )}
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
                        className={`w-full px-4 py-2 rounded-2xl text-xs font-bold flex items-center border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-md'
                            : 'bg-indigo-50/80 text-indigo-900 border-indigo-200/90 hover:bg-indigo-100'
                        }`}
                      >
                        <span className="font-black text-xs sm:text-sm">รุ่น {genNum}</span>
                        <span className={`ml-auto text-[11px] font-semibold ${isSelected ? 'text-white/80' : 'text-indigo-400'}`}>
                          {memberCountByGeneration.get(genNum) ?? 0} คน
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
        </div>

        {/* เรียงลำดับ: ล่าสุด / ดาวมากสุด → น้อยสุด */}
        <div className="ml-auto mr-1 inline-flex shrink-0 rounded-full border border-violet-200 bg-white p-0.5 shadow-sm" role="group" aria-label="เรียงลำดับ">
          {([
            { id: 'latest', label: 'ล่าสุด' },
            { id: 'stars', label: '★ ดาวมากสุด' },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              onClick={() => setSortBy(opt.id)}
              aria-pressed={sortBy === opt.id}
              className={`min-h-[32px] whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-bold transition-all sm:px-3.5 sm:text-xs cursor-pointer ${
                sortBy === opt.id ? (opt.id === 'stars' ? 'bg-amber-400 text-white shadow-xs' : 'bg-violet-600 text-white shadow-xs') : 'text-slate-500 hover:text-violet-700'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* ปุ่มเพิ่ม / แก้ไขข้อมูลหนังสือรุ่นของฉัน */}
        <button
          onClick={handleOpenMyModal}
          className="inline-flex min-h-[40px] w-full justify-center sm:w-auto items-center gap-1.5 rounded-full bg-gradient-to-r from-violet-500 to-pink-500 text-white px-3 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-bold whitespace-nowrap hover:opacity-90 hover:shadow-lg transition-all shadow-md active:scale-95 cursor-pointer shrink-0"
        >
          <Edit3 className="h-4 w-4 shrink-0" />
          <span>
            {myExistingEntry ? 'แก้ไขข้อมูลของฉัน' : 'เพิ่มข้อมูลหนังสือรุ่น'}
          </span>
        </button>
      </div>



      {/* ─── ALUMNI DISPLAY CONTAINER ─────────────────────────────────── */}
      {isListLoading ? (
        /* โครงการ์ดขนาดเท่าการ์ดจริง (กริด 1/2/3 คอลัมน์ รูปซ้าย + ข้อความขวา) — ของจริงขึ้นแล้วหน้าไม่กระโดด */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4 animate-pulse" aria-busy="true" aria-label="กำลังโหลดหนังสือรุ่น">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex h-[146px] sm:h-[178px] overflow-hidden rounded-2xl border border-white/80 bg-white shadow-sm">
              <div className="w-[96px] shrink-0 bg-slate-200/70 sm:w-[110px]" />
              <div className="flex-1 space-y-2.5 p-3.5">
                <div className="h-4 w-3/4 rounded-full bg-slate-200/70" />
                <div className="h-3 w-1/2 rounded-full bg-slate-100" />
                <div className="h-3 w-2/3 rounded-full bg-slate-100" />
                <div className="h-5 w-16 rounded-full bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredAlumni.length === 0 ? (
        <div className="bg-gradient-to-br from-violet-50 to-pink-50 rounded-3xl border border-pink-200/60 p-14 text-center space-y-4 shadow-xs">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white shadow-sm mx-auto">
            <BookOpen className="h-8 w-8 text-violet-400" />
          </div>
          <h3 className="text-base font-bold text-slate-700">ไม่พบข้อมูลศิษย์เก่าตามเงื่อนไขที่ค้นหา</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
            ลองปรับเปลี่ยนคำค้นหา หรือกดปุ่มรีเซ็ตเพื่อแสดงผลศิษย์เก่าทั้งหมด
          </p>
          <button
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-gradient-to-r from-violet-500 to-pink-500 text-white text-xs font-bold hover:opacity-90 transition-all cursor-pointer shadow-md"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>แสดงผลศิษย์เก่าทั้งหมด</span>
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        /* ── PASTEL HORIZONTAL GRID VIEW ── */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          {filteredAlumni.map((alumnus, idx) => {
            const isMe =
              currentUser &&
              (String(alumnus.id) === String(currentUser.id) || alumnus.studentId === currentUser.student_id);
            const pastelGrad = isMe ? 'from-amber-50 via-yellow-50 to-white' : PASTEL_GRADIENTS[idx % PASTEL_GRADIENTS.length];
            const pastelRing = isMe ? 'ring-amber-300' : PASTEL_RINGS[idx % PASTEL_RINGS.length];
            const pastelBadge = isMe ? 'bg-amber-100 text-amber-700 border-amber-200' : PASTEL_BADGES[idx % PASTEL_BADGES.length];

            const medalRank = medalRankOf.get(String(alumnus.id));
            const medal = medalRank ? MEDALS[medalRank - 1] : null;

            return (
              <div
                key={alumnus.id}
                onClick={() => setSelectedAlumnus(alumnus)}
                className={`group relative isolate flex flex-row items-stretch gap-0 bg-gradient-to-r ${pastelGrad} border border-white/80 rounded-2xl shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 cursor-pointer overflow-hidden`}
              >
                {/* Decorative blob */}
                <div className="absolute -right-6 -bottom-6 h-20 w-20 rounded-full bg-white/40 blur-xl pointer-events-none" />

                {/* เหรียญดาวเด่น (เฉพาะตอนเรียงดาวมากสุด) มุมขวาบน */}
                {medal && (
                  <span
                    className={`absolute right-2.5 top-2.5 z-20 flex h-11 w-11 rotate-6 items-center justify-center rounded-full border-2 border-white ${medal.ring}`}
                    title={`ดาวเด่นอันดับ ${medalRank}`}
                    aria-label={`ดาวเด่นอันดับ ${medalRank}`}
                  >
                    <Medal className={`h-6 w-6 ${medal.ringTint}`} aria-hidden />
                  </span>
                )}

                {/* 1. รูปภาพสี่เหลี่ยม (ด้านซ้าย ยืดเต็มความสูง มี rounded ซ้ายตามการ์ด) */}
                <div className="relative shrink-0 w-[96px] sm:w-[110px] overflow-hidden rounded-l-2xl">
                  <img
                    src={sizedSrc(alumnus.avatarUrl, 190)}
                    onError={fallbackToDefaultAvatar}
                    alt={alumnus.name}
                    width={110}
                    height={190}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover object-top"
                    style={{ minHeight: '135px' }}
                  />
                  {alumnus.isAvailableForMentorship && (
                    <span
                      className="absolute bottom-1.5 left-1/2 -translate-x-1/2 flex items-center whitespace-nowrap bg-emerald-500 text-white text-[10px] sm:text-xs font-extrabold px-2 py-0.5 rounded-full shadow-xs border border-white"
                      role="img"
                      aria-label="ให้คำแนะนำ"
                      title="ให้คำแนะนำ"
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                    </span>
                  )}
                </div>

                {/* RIGHT: badge + ชื่อ + คำคม · ปุ่มดาวตรึงมุมขวาล่างทุกการ์ด (เว้นที่ด้านล่างไว้ให้) */}
                <div className={`flex flex-col min-w-0 flex-1 gap-1.5 relative z-10 pl-4 pt-3.5 pb-11 justify-center ${medal ? 'pr-14' : 'pr-4'}`}>
                  {/* 2. รุ่น Badge + สถานะ */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {alumnus.generation && (
                      <span className={`inline-block text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase px-2.5 py-0.5 rounded-full border ${pastelBadge}`}>
                        {alumnus.generation}
                      </span>
                    )}
                    {alumnus.studentStatus === 'studying' && (
                      <span className="inline-block text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-100">
                        ศิษย์ปัจจุบัน
                      </span>
                    )}
                    {alumnus.isGenerationLeader && (
                      <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                        <Crown className="h-3.5 w-3.5" aria-hidden />
                        Head
                      </span>
                    )}
                    {isMe && (
                      <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-amber-400 text-amber-900 border border-amber-300">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden />
                        ของฉัน
                      </span>
                    )}
                  </div>

                  {/* 3. ชื่อ */}
                  <h3 className="text-sm sm:text-base font-bold text-slate-800 leading-snug truncate">
                    {alumnus.name}
                    {alumnus.nickname ? <span className="text-xs sm:text-sm font-medium text-slate-500 ml-1">({alumnus.nickname})</span> : null}
                  </h3>

                  {/* 3.1 ฉายาหลัก (ฉายาเดียว ไม่ให้การ์ดรก — ดูทั้งหมดในป๊อปอัป) */}
                  {renderTitleChips(alumnus.titles, 1)}

                  {/* 4. คำคม */}
                  {alumnus.quote && (
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-2 italic">
                      &ldquo;{alumnus.quote}&rdquo;
                    </p>
                  )}

                  {/* 4.1 สติกเกอร์ที่เพื่อนแปะบนคำคม */}
                  <QuoteStickers stickers={alumnus.stickers} size={20} />

                  {/* 5. ปุ่มให้ดาว (ดาวสะสม) */}
                  <button
                    onClick={(e) => handleGiveStar(e, alumnus)}
                    disabled={isOwnEntry(alumnus) || starredTodayIds.has(String(alumnus.id)) || givingStarId !== null}
                    title={starButtonTitle(alumnus)}
                    className={`absolute bottom-2 right-2 inline-flex min-h-[36px] items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full transition-all duration-200 active:scale-90 disabled:cursor-default ${
                      starredTodayIds.has(String(alumnus.id))
                        ? 'bg-amber-100 text-amber-700 border border-amber-200 shadow-xs'
                        : 'bg-white/80 text-slate-500 hover:bg-amber-50 hover:text-amber-600 border border-white shadow-xs'
                    }`}
                  >
                    {givingStarId === String(alumnus.id) ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-500" />
                    ) : (
                      <Star
                        className={`h-3.5 w-3.5 transition-all duration-200 ${
                          starredTodayIds.has(String(alumnus.id)) || (alumnus.starCount ?? 0) > 0
                            ? 'fill-amber-400 text-amber-400'
                            : 'fill-transparent text-amber-300'
                        }`}
                      />
                    )}
                    <span>{alumnus.starCount ?? 0}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* ── PASTEL LIST VIEW ── */
        <div className="bg-white/80 backdrop-blur-sm rounded-3xl border border-violet-100 overflow-hidden shadow-xs divide-y divide-violet-50">
          {filteredAlumni.map((alumnus, idx) => {
            const isMe =
              currentUser &&
              (String(alumnus.id) === String(currentUser.id) || alumnus.studentId === currentUser.student_id);
            const pastelRing = isMe ? 'ring-amber-300' : PASTEL_RINGS[idx % PASTEL_RINGS.length];
            const medalRank = medalRankOf.get(String(alumnus.id));

            return (
              <div
                key={alumnus.id}
                onClick={() => setSelectedAlumnus(alumnus)}
                className={`px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-violet-50/50 transition-colors cursor-pointer ${
                  isMe ? 'bg-amber-50/40' : ''
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {/* 1. รูปภาพวงกลม */}
                  <img
                    src={sizedSrc(alumnus.avatarUrl, 48)} onError={fallbackToDefaultAvatar} width={48} height={48} loading="lazy" decoding="async"
                    alt={alumnus.name}
                    className={`h-12 w-12 rounded-full object-cover ring-2 ring-offset-1 ${pastelRing} shrink-0 shadow-xs`}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* 2. ชื่อ */}
                      <h4 className="text-sm sm:text-base font-bold text-slate-800 truncate">
                        {medalRank && (
                          <span
                            className="mr-1 inline-flex align-[-0.125em]"
                            role="img"
                            title={`ดาวเด่นอันดับ ${medalRank}`}
                            aria-label={`ดาวเด่นอันดับ ${medalRank}`}
                          >
                            <Medal className={`h-4 w-4 ${MEDALS[medalRank - 1].tint}`} aria-hidden />
                          </span>
                        )}
                        {alumnus.name} {alumnus.nickname ? `(${alumnus.nickname})` : ''}
                      </h4>
                      {/* 3. รุ่น */}
                      <span className="text-xs font-extrabold text-violet-600 bg-violet-50 px-2.5 py-0.5 rounded-full border border-violet-100 shrink-0">
                        {alumnus.generation}
                      </span>
                      {alumnus.isAvailableForMentorship && (
                        <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 shrink-0">
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                          ให้คำแนะนำ
                        </span>
                      )}
                      {isMe && (
                        <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full shrink-0">
                          <Sparkles className="h-3.5 w-3.5" aria-hidden />
                          ฉัน
                        </span>
                      )}
                      {renderTitleChips(alumnus.titles, 1)}
                    </div>
                    {alumnus.quote && (
                      <p className="text-xs sm:text-sm text-slate-600 italic mt-0.5 truncate max-w-xs sm:max-w-md leading-relaxed">
                        &ldquo;{alumnus.quote}&rdquo;
                      </p>
                    )}
                    <QuoteStickers stickers={alumnus.stickers} size={18} className="mt-1" />
                  </div>
                </div>

                {/* ปุ่มให้ดาว */}
                <div className="flex items-center justify-end shrink-0">
                  <button
                    onClick={(e) => handleGiveStar(e, alumnus)}
                    disabled={isOwnEntry(alumnus) || starredTodayIds.has(String(alumnus.id)) || givingStarId !== null}
                    title={starButtonTitle(alumnus)}
                    className={`inline-flex min-h-[36px] items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-full transition-all cursor-pointer disabled:cursor-default ${
                      starredTodayIds.has(String(alumnus.id))
                        ? 'bg-amber-100 text-amber-700 border border-amber-200'
                        : 'bg-slate-50 text-slate-500 hover:bg-amber-50 hover:text-amber-600 border border-slate-200'
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 transition-all ${
                      starredTodayIds.has(String(alumnus.id)) || (alumnus.starCount ?? 0) > 0 ? 'fill-amber-400 text-amber-400' : 'fill-transparent text-amber-300'
                    }`} />
                    <span>{alumnus.starCount ?? 0}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ─── Add/Edit My Yearbook Entry Modal ────────────────────────────── */}
      {isEditModalOpen && (
        <ModalPortal>
          <div
            onClick={() => setIsEditModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm animate-fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-lg bg-white p-6 shadow-2xl rounded-[32px] border border-slate-100 space-y-4 animate-scale-up"
            >
              <button aria-label="ปิด"
                onClick={() => setIsEditModalOpen(false)}
                className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <BookOpen className="h-5 w-5 text-indigo-600" />
                  <span>
                    {myExistingEntry ? 'แก้ไขข้อมูลหนังสือรุ่นของฉัน' : 'เพิ่มข้อมูลหนังสือรุ่นของฉัน'}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  (1 บัญชีผู้ใช้สามารถสร้างข้อมูลหนังสือรุ่นได้ 1 รายการ)
                </p>
              </div>

              {statusAlert && (
                <div
                  className={`p-3 rounded-2xl text-xs font-bold border flex items-center gap-2 ${
                    statusAlert.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {statusAlert.type === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                  <span>{statusAlert.message}</span>
                </div>
              )}

              <form onSubmit={handleSaveMyEntry} className="space-y-3">
                {/* ชื่อ & ชื่อเล่น */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      ชื่อ - นามสกุล *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={FIELD_LIMITS.name}
                      value={myEntryForm.name}
                      onChange={(e) => setMyEntryForm({ ...myEntryForm, name: e.target.value })}
                      placeholder="เช่น สมชาย ใจดี"
                      className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      ชื่อเล่น
                    </label>
                    <input
                      type="text"
                      value={myEntryForm.nickname}
                      onChange={(e) => setMyEntryForm({ ...myEntryForm, nickname: e.target.value })}
                      placeholder="เช่น ชาย"
                      className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* เลือกรุ่น */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1 flex items-center gap-1">
                    <GraduationCap className="h-3.5 w-3.5 text-indigo-600" /> รุ่น (Generation) *
                  </label>
                  <div ref={genSelectRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setIsGenSelectOpen((v) => !v)}
                      aria-haspopup="listbox"
                      aria-expanded={isGenSelectOpen}
                      className={`w-full flex items-center justify-between rounded-xl border bg-white p-2.5 text-xs font-bold text-slate-900 transition-colors cursor-pointer ${
                        isGenSelectOpen ? 'border-indigo-500 ring-2 ring-indigo-100' : 'border-slate-200 hover:border-indigo-300'
                      }`}
                    >
                      <span>{myEntryForm.generation || 'เลือกรุ่น'}</span>
                      <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform duration-200 ${isGenSelectOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {isGenSelectOpen && (
                      <div
                        role="listbox"
                        className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-56 overflow-y-auto rounded-2xl border border-slate-100 bg-white p-1.5 shadow-xl animate-fade-in"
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
                              className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-bold text-left transition-colors cursor-pointer ${
                                isSelected ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {gen}
                              {isSelected && <CheckCircle2 className="h-4 w-4 text-indigo-500" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* วันเกิด (ใช้แสดงในวิดเจ็ต "สุขสันต์วันเกิด" หน้าฟีดเมื่อถึงวันจริง) */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1 flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5 text-pink-500" /> วันเกิด
                  </label>
                  <DatePicker
                    value={myEntryForm.birthDate}
                    onChange={(birthDate) => setMyEntryForm({ ...myEntryForm, birthDate })}
                    placeholder="เลือกวันเกิด"
                    disableFuture
                    triggerClassName="rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-bold text-slate-900 hover:border-indigo-300 focus:border-indigo-500 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    ระบบจะแสดงคุณในวิดเจ็ต &ldquo;สุขสันต์วันเกิด&rdquo; หน้าฟีดเมื่อถึงวันเกิดจริงของคุณ
                  </p>
                </div>

                {/* อัปโหลดรูปภาพประจำตัว */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 uppercase flex items-center gap-1">
                    <ImageIcon className="h-3.5 w-3.5 text-indigo-600" /> รูปภาพประจำตัว (Upload Photo)
                  </label>

                  <div className="flex items-center gap-3">
                    {/* Preview Thumbnail */}
                    <div className="relative h-14 w-14 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                      {myEntryForm.avatarUrl ? (
                        <img src={myEntryForm.avatarUrl} alt="Preview" className="w-full h-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-400">
                          <ImageIcon className="h-6 w-6" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1">
                      {/* File Upload Input Button */}
                      <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-indigo-50 text-indigo-700 text-xs font-extrabold border border-indigo-200 hover:bg-indigo-100 transition-colors cursor-pointer active:scale-95 shadow-2xs">
                        <Upload className="h-4 w-4" />
                        <span>อัปโหลดรูปภาพจากไฟล์...</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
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
                  <label className="block text-xs font-bold text-slate-700 uppercase flex items-center gap-1">
                    <Quote className="h-3.5 w-3.5 text-amber-500" /> คำคมประจำใจ (Senior Quote) *
                  </label>
                  <textarea
                    rows={3}
                    maxLength={180}
                    required
                    value={myEntryForm.quote}
                    onChange={(e) => setMyEntryForm({ ...myEntryForm, quote: e.target.value })}
                    placeholder="พิมพ์คำคมตลกๆ หรือคติประจำใจของคุณที่นี่..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none transition-all"
                  />
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>จำกัดไม่เกิน 180 ตัวอักษร</span>
                    <span className="font-mono">{myEntryForm.quote.length} / 180</span>
                  </div>
                </div>


                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsEditModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs font-bold hover:opacity-90 transition-opacity rounded-xl shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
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
        <ModalPortal>
          <div
            onClick={() => setSelectedAlumnus(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm animate-fade-in"
          >
            {/* กรอบนอก (ไม่ตัดขอบ) ให้สติกเกอร์ยื่นออกนอกการ์ดได้ · การ์ดจริงเลื่อนได้อยู่ข้างใน */}
            <div onClick={(e) => e.stopPropagation()} className="relative w-full max-w-md animate-scale-up">
            <div className="relative bg-white p-6 sm:p-7 shadow-2xl rounded-[36px] border border-slate-100 space-y-4 max-h-[90vh] overflow-y-auto">
              <button aria-label="ปิด"
                onClick={() => setSelectedAlumnus(null)}
                className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors cursor-pointer z-10"
              >
                <X className="h-4 w-4" />
              </button>

              {/* Profile Header (Photo, Gen, Name) */}
              <div className="text-center space-y-3">
                <div className="relative inline-block">
                  <img
                    src={sizedSrc(selectedAlumnus.avatarUrl, 128)} width={128} height={128}
                    alt={selectedAlumnus.name}
                    className="h-32 w-32 rounded-3xl object-cover mx-auto ring-4 ring-indigo-100 shadow-md"
                  />
                  {selectedAlumnus.isAvailableForMentorship && (
                    <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap bg-emerald-500 text-white text-[10px] font-extrabold px-2.5 py-0.5 rounded-full shadow-sm flex items-center gap-1 border-2 border-white">
                      <MessageCircle className="h-3 w-3" /> ยินดีให้คำแนะนำ
                    </span>
                  )}
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 mb-1.5">
                    <span className="inline-block bg-indigo-50 text-indigo-700 px-3 py-0.5 text-xs font-extrabold rounded-full border border-indigo-100">
                      {selectedAlumnus.generation}
                    </span>
                    {selectedAlumnus.studentStatus === 'studying' ? (
                      <span className="inline-block bg-sky-50 text-sky-700 px-2.5 py-0.5 text-xs font-medium rounded-full border border-sky-100">
                        ศิษย์ปัจจุบัน{selectedAlumnus.gradYear ? ` · คาดว่าจบ ${selectedAlumnus.gradYear}` : ''}
                      </span>
                    ) : (
                      selectedAlumnus.gradYear && (
                        <span className="inline-block bg-slate-100 text-slate-600 px-2.5 py-0.5 text-xs font-medium rounded-full">
                          จบปี {selectedAlumnus.gradYear}
                        </span>
                      )
                    )}
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {selectedAlumnus.name} {selectedAlumnus.nickname ? `(${selectedAlumnus.nickname})` : ''}
                  </h2>
                  {selectedAlumnus.studentId && (
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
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
                                className="rounded-full border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-bold text-slate-500"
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

              {/* Senior Quote (คำคมประจำใจ) */}
              {selectedAlumnus.quote && (
                <div className="rounded-2xl bg-amber-50/80 p-4 border border-amber-200/60 text-center shadow-2xs relative">
                  <Quote className="h-4 w-4 text-amber-500 mx-auto mb-1" />
                  <p className="text-sm font-serif italic font-bold text-amber-950 leading-relaxed">
                    &ldquo;{selectedAlumnus.quote}&rdquo;
                  </p>
                </div>
              )}

              {/* Workplace & Position Info Card (ข้อมูลที่ทำงานและตำแหน่งงาน) */}
              <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4 space-y-3 text-left">
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600 mt-0.5">
                    <Briefcase className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">ตำแหน่งงาน</p>
                    <p className="text-sm font-bold text-slate-800 break-words">
                      {selectedAlumnus.position || 'ไม่ได้ระบุ'}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-purple-100 text-purple-600 mt-0.5">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">สถานที่ทำงาน / องค์กร</p>
                    <p className="text-sm font-bold text-slate-800 break-words">
                      {selectedAlumnus.company || 'ไม่ได้ระบุ'}
                    </p>
                  </div>
                </div>

                {(selectedAlumnus.province || selectedAlumnus.careerType) && (
                  <div className="flex items-start gap-3 pt-2 border-t border-slate-200/60">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 mt-0.5">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">พื้นที่ & ประเภทสายงาน</p>
                      <p className="text-xs sm:text-sm font-semibold text-slate-700">
                        {selectedAlumnus.province || 'ไม่ระบุจังหวัด'} {selectedAlumnus.careerType ? `• ${selectedAlumnus.careerType}` : ''}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* ให้ดาว — ตัวเดียวกับปุ่มบนการ์ด */}
              <div className="flex justify-center">
                <button
                  onClick={(e) => handleGiveStar(e, selectedAlumnus)}
                  disabled={isOwnEntry(selectedAlumnus) || starredTodayIds.has(String(selectedAlumnus.id)) || givingStarId !== null}
                  title={starButtonTitle(selectedAlumnus)}
                  className={`inline-flex items-center gap-2 rounded-full px-5 py-2 text-sm font-bold transition-all active:scale-95 disabled:cursor-default ${
                    starredTodayIds.has(String(selectedAlumnus.id))
                      ? 'bg-amber-100 text-amber-700 border border-amber-200'
                      : isOwnEntry(selectedAlumnus)
                        ? 'bg-white text-slate-600 border border-slate-200'
                        : 'bg-gradient-to-r from-amber-400 to-orange-400 text-white shadow-sm hover:brightness-105'
                  }`}
                >
                  {givingStarId === String(selectedAlumnus.id) ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Star
                      className={`h-4 w-4 ${
                        starredTodayIds.has(String(selectedAlumnus.id)) || isOwnEntry(selectedAlumnus)
                          ? 'fill-amber-400 text-amber-400'
                          : 'fill-white text-white'
                      }`}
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
          className="inline-flex items-center gap-0.5 rounded-full bg-white/80 pr-1.5 ring-1 ring-white"
          title={`${s.name}${s.count > 1 ? ` ×${s.count}` : ''}`}
        >
          <StickerFace sticker={s} size={size} />
          {showNames && <span className="text-xs font-semibold text-slate-600">{s.name}</span>}
          {s.count > 1 && <span className="text-xs font-bold text-slate-500">×{s.count}</span>}
        </span>
      ))}
    </div>
  );
}
