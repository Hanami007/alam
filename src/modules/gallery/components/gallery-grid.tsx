'use client';
import { useState, useMemo, useEffect, Fragment } from 'react';
import { notifyPointsUpdated } from '@/lib/events';
import {
  Lock,
  Unlock,
  ImageIcon,
  CheckCircle2,
  Search,
  X,
  Sparkles,
  FolderTree,
  Eye,
  ChevronRight,
  ChevronDown,
  HardDrive,
  Folder,
  FolderOpen,
  KeyRound,
  Filter,
  Calendar,
  UserCheck,
  CircleHelp,
  CircleAlert,
  PencilLine,
} from 'lucide-react';
import { UnlockQuestionEditor } from '@/modules/member/components/unlock-question-editor';
import { ParsedNasPhoto, GenerationSummary } from '@/services/nas/catalog.service';
import { ModalPortal } from '@/components/ui/modal-portal';
import { PhotoTagPanel } from '@/modules/gallery/components/photo-tag-panel';

interface GalleryGridProps {
  currentUserId: number;
  allUsers: {
    id: number;
    name: string;
    student_id?: string;
    generation?: string;
    company?: string;
    position?: string;
  }[];
  /** role ของผู้ใช้ปัจจุบัน — เฉพาะ 'admin' เท่านั้นที่เรียกดูทำเนียบรุ่น NAS ข้ามรุ่นได้ */
  currentUserRole?: string;
  /** รุ่นของผู้ใช้ปัจจุบัน (เช่น "รุ่น 43") — สมาชิกทั่วไปจะเห็นเฉพาะทำเนียบรุ่นของตัวเอง */
  currentUserGeneration?: string;
}

type FilterType = 'generation' | 'year';

/** "รุ่น 25 (ปี 2565)" — ไม่มีปี (เช่นข้อมูลรุ่นยังโหลดไม่เสร็จ) ไม่ต้องใส่วงเล็บว่าง "รุ่น 25 ()" */
function withYearLabel(label: string, yearLabel?: string | null) {
  return yearLabel ? `${label} (${yearLabel})` : label;
}

export function GalleryGrid({
  currentUserId,
  allUsers = [],
  currentUserRole,
  currentUserGeneration,
}: GalleryGridProps) {
  const isAdmin = currentUserRole === 'admin';

  // Dynamic NAS Catalog states
  const [catalogPhotos, setCatalogPhotos] = useState<ParsedNasPhoto[]>([]);
  const [generationsSummary, setGenerationsSummary] = useState<GenerationSummary[]>([]);
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(true);

  // Filters
  // สมาชิกเปิดหน้ามาเจอรุ่นของตัวเองก่อน (ถ้ามีในคลัง) แล้วเลือกดูรุ่นอื่นได้ทุกรุ่น — ทุกรุ่นต้องตอบคำถามปลดล็อก
  const [filterMode, setFilterMode] = useState<FilterType>('generation');
  const [selectedGen, setSelectedGen] = useState<string>(
    !isAdmin && currentUserGeneration ? currentUserGeneration : 'รุ่น 20'
  );
  const [selectedYear, setSelectedYear] = useState<number | 'all'>(57);
  const [selectedSubfolder, setSelectedSubfolder] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [codeFilter, setCodeFilter] = useState<string>('');

  // Tree expansion state
  const [expandedGens, setExpandedGens] = useState<Record<string, boolean>>({
    'รุ่น 20': true,
    'รุ่น 21': true,
    'รุ่น 22': true,
    'รุ่น 24': true,
  });

  // Generation Unlock Quiz State — ไม่มีรุ่นใดปลดล็อกให้ฟรี ทุกรุ่น (รวมรุ่นของตัวเอง) ต้องตอบคำถามก่อนเสมอ
  const [unlockedGenerations, setUnlockedGenerations] = useState<string[]>([]);
  const [genQuizAnswer, setGenQuizAnswer] = useState<string>('');
  const [genUnlocking, setGenUnlocking] = useState<boolean>(false);
  const [genUnlockSuccess, setGenUnlockSuccess] = useState<boolean>(false);
  // แต้มที่ได้จากการปลดล็อกครั้งล่าสุด — ได้เฉพาะรุ่นของตัวเอง รุ่นอื่นเป็น 0
  const [genUnlockPoints, setGenUnlockPoints] = useState<number>(0);
  // Head ของรุ่นที่กำลังดู / แอดมิน ตั้งคำถามปลดล็อกได้จากหน้านี้ — API ตอบ 403 ถ้าแก้รุ่นนี้ไม่ได้
  // (รุ่นที่ไม่มี Head หรือไม่มีใครเข้ามาใช้งาน แอดมินตั้งแทนได้)
  const [quizManage, setQuizManage] = useState<{ gen: string; count: number } | null>(null);
  const [quizEditorOpen, setQuizEditorOpen] = useState(false);
  const [catalogReload, setCatalogReload] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch(`/api/generation/unlock-question?generation=${encodeURIComponent(selectedGen)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive) setQuizManage(d ? { gen: selectedGen, count: d.questions?.length ?? 0 } : null);
      })
      .catch(() => alive && setQuizManage(null));
    return () => {
      alive = false;
    };
  }, [selectedGen]);
  const canManageQuiz = quizManage?.gen === selectedGen;

  // Lightbox
  const [lightbox, setLightbox] = useState<{
    title: string;
    image: string;
    subtitle?: string;
    filename?: string;
    code3?: string;
    year?: number;
    tags?: string[];
    /** path ใน NAS — ใช้แท็กคนในรูป (ไม่มี = รูปตัวอย่าง แท็กไม่ได้) */
    path?: string;
  } | null>(null);

  // Pagination state (20 photos per page)
  const PAGE_SIZE = 20;
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Load catalog and unlocked generations whenever selectedGen or selectedSubfolder changes
  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      try {
        setCatalogLoading(true);
        const subParam = selectedSubfolder ? `&sub=${encodeURIComponent(selectedSubfolder)}` : '';
        const [catalogRes, unlockedRes] = await Promise.allSettled([
          fetch(`/api/nas/catalog?gen=${encodeURIComponent(selectedGen)}${subParam}`).then((r) => r.json()),
          fetch('/api/gallery/unlocked-generations').then((r) => r.json()),
        ]);

        if (!isMounted) return;

        if (catalogRes.status === 'fulfilled' && catalogRes.value.success) {
          // รุ่นที่ขอไม่มีในคลัง NAS (เช่นรุ่นของผู้ใช้ใหม่กว่ารุ่น 32) — เปิดรุ่นแรกที่มีในคลังแทน แล้วโหลดใหม่
          const gens: GenerationSummary[] = catalogRes.value.generations || [];
          if (gens.length > 0 && !gens.some((g) => g.generationLabel === selectedGen)) {
            setGenerationsSummary(gens);
            setSelectedGen(gens[0].generationLabel);
            setSelectedYear(gens[0].year);
            setSelectedSubfolder('');
            return;
          }
          setCatalogPhotos(catalogRes.value.photos || []);
          setCurrentPage(1);
          if (catalogRes.value.generations) {
            setGenerationsSummary(catalogRes.value.generations);
          }
          if (catalogRes.value.availableYears) {
            setAvailableYears(catalogRes.value.availableYears);
          }
        }

        if (unlockedRes.status === 'fulfilled' && unlockedRes.value.success) {
          setUnlockedGenerations((prev) =>
            Array.from(new Set([...prev, ...(unlockedRes.value.unlockedGenerations || [])]))
          );
        }
      } catch (err) {
        console.error('Error loading NAS catalog:', err);
      } finally {
        if (isMounted) setCatalogLoading(false);
      }
    }

    loadData();
    return () => {
      isMounted = false;
    };
  }, [selectedGen, selectedSubfolder, catalogReload]);

  // Filtered photo list based on dynamic parsing (2-digit Year & 3-digit Code)
  const filteredPhotos = useMemo(() => {
    let list = catalogPhotos;

    if (filterMode === 'generation') {
      if (selectedGen !== 'all') {
        const genNum = parseInt(selectedGen.replace(/[^0-9]/g, ''), 10);
        list = list.filter((p) => p.generationNumber === genNum);
      }
    } else {
      if (selectedYear !== 'all') {
        list = list.filter((p) => p.year === selectedYear);
      }
    }

    if (codeFilter.trim()) {
      const c = codeFilter.replace(/[^0-9]/g, '');
      list = list.filter((p) => p.personCode.includes(c) || p.studentId.includes(c));
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.studentId.includes(q) ||
          p.personCode.includes(q) ||
          p.filename.toLowerCase().includes(q)
      );
    }

    return list;
  }, [catalogPhotos, filterMode, selectedGen, selectedYear, codeFilter, searchQuery]);

  // Paginated 20 photos
  const totalPhotosCount = filteredPhotos.length;
  const totalPages = Math.max(1, Math.ceil(totalPhotosCount / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedPhotos = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredPhotos.slice(start, start + PAGE_SIZE);
  }, [filteredPhotos, safePage]);

  const activeGenObj = generationsSummary.find((g) => g.generationLabel === selectedGen);
  // คำถามข้อที่ผู้ใช้คนนี้ได้จากที่ Head/แอดมินตั้งไว้ — รุ่นที่ยังไม่ตั้ง (hasQuestion = false) ปลดล็อกไม่ได้
  const activeQuiz = activeGenObj?.quiz || '';
  const activeHasQuestion = !!activeGenObj?.hasQuestion;
  const isCurrentGenUnlocked = isAdmin || unlockedGenerations.includes(selectedGen);
  // ได้แต้มเฉพาะตอนปลดล็อกรุ่นของตัวเอง (ตัดสินใจโดยทีม 14 ธ.ค. 2569)
  const isOwnGen = !!currentUserGeneration && currentUserGeneration === selectedGen;

  // ทุกคนเห็นทุกรุ่นที่มีในคลัง (เดิมสมาชิกเห็นเฉพาะรุ่นของตัวเอง)
  const visibleGenerations = generationsSummary;
  const archiveRangeLabel =
    generationsSummary.length > 0
      ? `ทำเนียบรุ่น ${generationsSummary[0].generationNumber}–${generationsSummary[generationsSummary.length - 1].generationNumber}`
      : 'ทำเนียบรุ่น';
  // รุ่นของสมาชิกไม่อยู่ในช่วงที่คลัง NAS มีข้อมูล — ยังดูรุ่นอื่นได้ แค่แจ้งไว้ใน sidebar
  const ownGenNotInArchive =
    !isAdmin && !!currentUserGeneration && generationsSummary.length > 0 &&
    !generationsSummary.some((g) => g.generationLabel === currentUserGeneration);
  // คลังยังไม่มีรุ่นใดเลย (เช่นต่อ NAS ไม่ได้และไม่มีข้อมูลตัวอย่าง)
  const ownGenerationNotArchived = !catalogLoading && generationsSummary.length === 0;

  // Handle generation unlock quiz submit
  async function handleUnlockGeneration() {
    if (!genQuizAnswer.trim()) return;
    setGenUnlocking(true);
    try {
      const res = await fetch('/api/gallery/unlock-generation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUserId, generation: selectedGen, answer: genQuizAnswer }),
      });
      const data = await res.json();

      if (data.success) {
        if (data.pointsEarned > 0) notifyPointsUpdated(data.pointsEarned);
        setGenUnlockPoints(data.pointsEarned || 0);
        setGenUnlockSuccess(true);
        setUnlockedGenerations((prev) => [...prev, selectedGen]);
        setTimeout(() => {
          setGenUnlocking(false);
          setGenUnlockSuccess(false);
          setGenQuizAnswer('');
        }, 1200);
      } else {
        alert(data.error || 'คำตอบไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
        setGenUnlocking(false);
      }
    } catch {
      // เดิมถือว่าปลดล็อกสำเร็จเมื่อเชื่อมต่อไม่ได้ — ทำให้ข้ามคำถามได้แค่ตัดเน็ต
      alert('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่อีกครั้ง');
      setGenUnlocking(false);
    }
  }

  return (
    <div className="space-y-6 animate-slide-up">
      {/* ─── ตั้งคำถามปลดล็อก (Head/แอดมิน) ─────────────────────────────────── */}
      {quizEditorOpen && canManageQuiz && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm animate-fade-in"
            onClick={() => setQuizEditorOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`ตั้งคำถามปลดล็อก${selectedGen}`}
              onClick={(e) => e.stopPropagation()}
              className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[28px] bg-white p-5 shadow-2xl sm:p-7"
            >
              <button
                type="button"
                onClick={() => setQuizEditorOpen(false)}
                aria-label="ปิด"
                className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
              <UnlockQuestionEditor
                bare
                isAdmin={isAdmin}
                leaderGeneration={null}
                fixedGenerationLabel={selectedGen}
                onSaved={(count) => {
                  setQuizManage({ gen: selectedGen, count });
                  setCatalogReload((n) => n + 1); // คำถามในการ์ดปลดล็อกเปลี่ยนตาม
                }}
              />
            </div>
          </div>
        </ModalPortal>
      )}

      {/* ─── Lightbox Modal ────────────────────────────────────────────── */}
      {lightbox && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4 animate-fade-in"
            onClick={() => setLightbox(null)}
          >
            <div
              className="relative flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-[32px] border border-white/10 bg-slate-900 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <button aria-label="ปิดรูป"
                onClick={() => setLightbox(null)}
                className="absolute top-4 right-4 z-10 rounded-full bg-black/50 p-2.5 text-white/80 hover:text-white hover:bg-black/80 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
              {/* เนื้อหาเลื่อนในกรอบ ปุ่มปิดจึงอยู่มุมบนตลอด และผลค้นหาแท็กเพื่อนไม่ล้นจอ */}
              <div className="overflow-y-auto overscroll-contain p-5">
                <div className="flex justify-center bg-slate-950/60 rounded-2xl p-3">
                  <img
                    src={lightbox.image}
                    alt={lightbox.title}
                    className="max-h-[60dvh] max-w-full object-contain rounded-xl shadow-lg"
                  />
                </div>
                <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 text-white">
                  <div>
                    <p className="text-lg font-bold">{lightbox.title}</p>
                    {lightbox.subtitle && <p className="text-xs text-indigo-300 font-semibold">{lightbox.subtitle}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    {lightbox.code3 && (
                      <span className="inline-flex items-center rounded-xl bg-white/10 px-3.5 py-1.5 text-xs font-bold tabular-nums text-white border border-white/20">
                        รหัส {lightbox.code3}
                      </span>
                    )}
                    {lightbox.year && (
                      <span className="inline-flex items-center gap-1 rounded-xl bg-indigo-500/30 px-3.5 py-1.5 text-xs font-bold text-indigo-300 border border-indigo-500/40">
                        <Calendar className="h-3.5 w-3.5" aria-hidden /> ปีการศึกษา 25{lightbox.year}
                      </span>
                    )}
                  </div>
                </div>
                {lightbox.path && currentUserId > 0 && <PhotoTagPanel path={lightbox.path} currentUserId={currentUserId} />}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* ─── Hero Header & Mode Switcher ───────────────────────────────── */}
      <section className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-7 sm:p-8 text-white shadow-hero">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-indigo-500/20 via-purple-500/10 to-transparent pointer-events-none" />
        
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-xs font-semibold backdrop-blur-md border border-white/15 text-indigo-200">
              <HardDrive className="h-3.5 w-3.5 text-indigo-300" />
              <span>Synology NAS: ทำเนียบรุ่น 20 - ปัจจุบัน (ปี 57 - 69)</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              ทำเนียบรุ่นและคลังภาพศิษย์เก่า
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              สแกนภาพอัตโนมัติจาก NAS สกัด <span className="font-bold text-amber-300">2 ตัวหน้า (ปีการศึกษา)</span> และ <span className="font-bold text-amber-300">3 ตัวท้าย (รหัสบุคคล 301..N)</span> พร้อมระบบตอบคำถามปลดล็อก
            </p>
          </div>
        </div>
      </section>

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* ─── ทำเนียบรุ่น: DYNAMIC PARSER & YEARBOOK GRID WITH LOCK QUIZ ── */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {(
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(260px,22%)_minmax(0,1fr)]">
          {/* ─── LEFT: Synology FileStation Folder Tree Sidebar ───────────── */}
          <div className="rounded-[28px] border border-slate-200/90 bg-white p-4 shadow-card h-fit space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 text-xs font-bold text-slate-700">
              <div className="flex items-center gap-2">
                <FolderTree className="h-4 w-4 text-indigo-600" />
                <span>{archiveRangeLabel}</span>
              </div>
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs text-indigo-600 font-extrabold">
                {catalogPhotos.length} รูป
              </span>
            </div>

            {isAdmin && generationsSummary.length > 0 && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <CircleAlert className="h-3.5 w-3.5 text-amber-500" aria-hidden /> ยังไม่มีคำถาม (
                  {generationsSummary.filter((g) => !g.hasQuestion).length} รุ่น)
                </span>
                <span className="inline-flex items-center gap-1">
                  <KeyRound className="h-3.5 w-3.5 text-emerald-500" aria-hidden /> ตั้งแล้ว
                </span>
              </p>
            )}

            {ownGenNotInArchive && (
              <p className="rounded-xl bg-slate-50 px-2.5 py-2 text-xs text-slate-500">
                คลังยังไม่มีภาพของ{currentUserGeneration} เลือกดูรุ่นอื่นด้านล่างได้ (ทุกรุ่นต้องตอบคำถามก่อน)
              </p>
            )}

            {ownGenerationNotArchived ? (
              <p className="text-xs text-slate-400 px-1 py-2">ยังไม่มีคลังภาพทำเนียบรุ่นในระบบ</p>
            ) : (
            <div className="space-y-1 max-h-[640px] overflow-y-auto pr-1 scrollbar-thin text-xs">
              {/* ยังไม่มีโฟลเดอร์ (กำลังโหลด/คลังว่าง) — เดิมเป็นกล่องขาวว่างเปล่า */}
              {visibleGenerations.length === 0 && (
                <p className="px-1 py-2 text-xs text-slate-400">
                  {catalogLoading ? 'กำลังโหลดโฟลเดอร์รูปภาพ…' : 'ยังไม่มีโฟลเดอร์รูปภาพ'}
                </p>
              )}
              {visibleGenerations.map((genInfo) => {
                const isSelected = selectedGen === genInfo.generationLabel;
                const isExpanded = !!expandedGens[genInfo.generationLabel];
                const isUnlocked = unlockedGenerations.includes(genInfo.generationLabel);

                return (
                  <div key={genInfo.generationLabel} className="space-y-0.5">
                    <div
                      onClick={() => {
                        setSelectedGen(genInfo.generationLabel);
                        setSelectedYear(genInfo.year);
                        // เปิดรุ่น = เห็นทุกรูปของรุ่นก่อน (เดิมเปิดโฟลเดอร์แรก รูปที่อยู่ชั้นแรกของรุ่นจึงไม่มีทางเห็น)
                        setSelectedSubfolder('');
                        setExpandedGens((prev) => ({
                          ...prev,
                          [genInfo.generationLabel]: !prev[genInfo.generationLabel],
                        }));
                      }}
                      className={`flex items-center justify-between rounded-xl px-2.5 py-2 cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-indigo-50 text-indigo-700 font-bold border border-indigo-100'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {genInfo.subfolders.length > 0 ? (
                          isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          )
                        ) : (
                          <span className="w-3.5" />
                        )}

                        {isExpanded ? (
                          <FolderOpen className="h-4 w-4 text-amber-500 shrink-0" />
                        ) : (
                          <Folder className="h-4 w-4 text-amber-500 shrink-0" />
                        )}

                        <span className="truncate">{withYearLabel(genInfo.generationLabel, genInfo.yearLabel)}</span>
                      </div>

                      {isAdmin ? (
                        // แอดมินดูได้ทุกรุ่นอยู่แล้ว — แสดงสถานะคำถามแทน จะได้เห็นว่ารุ่นไหนยังต้องตั้ง
                        // ไอคอนแทนป้ายข้อความ — ป้ายกว้างจนชื่อรุ่นถูกตัดเหลือ "รุ่น 20 (ปี 2…" (มีคำอธิบายไอคอนที่หัว sidebar)
                        genInfo.hasQuestion ? (
                          <KeyRound className="h-3.5 w-3.5 text-emerald-500 shrink-0" aria-label="ตั้งคำถามแล้ว">
                            <title>ตั้งคำถามแล้ว</title>
                          </KeyRound>
                        ) : (
                          <CircleAlert className="h-4 w-4 text-amber-500 shrink-0" aria-label="ยังไม่มีคำถาม">
                            <title>ยังไม่มีคำถาม</title>
                          </CircleAlert>
                        )
                      ) : isUnlocked ? (
                        <Unlock className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      )}
                    </div>

                    {/* Subfolders Tree Items */}
                    {isExpanded && genInfo.subfolders.length > 0 && (
                      <div className="pl-6 space-y-0.5 border-l border-slate-100 ml-4 py-0.5">
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedGen(genInfo.generationLabel);
                            setSelectedYear(genInfo.year);
                            setSelectedSubfolder('');
                          }}
                          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 cursor-pointer text-xs transition-colors ${
                            isSelected && selectedSubfolder === ''
                              ? 'bg-indigo-100/70 text-indigo-800 font-bold'
                              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          <ImageIcon className="h-3 w-3 text-slate-400" />
                          <span className="truncate">รูปทั้งหมด</span>
                        </div>
                        {genInfo.subfolders.map((sub) => {
                          const isSubActive = isSelected && selectedSubfolder === sub;
                          return (
                            <div
                              key={sub}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedGen(genInfo.generationLabel);
                                setSelectedYear(genInfo.year);
                                setSelectedSubfolder(sub);
                              }}
                              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 cursor-pointer text-xs transition-colors ${
                                isSubActive
                                  ? 'bg-indigo-100/70 text-indigo-800 font-bold'
                                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                              }`}
                            >
                              <ChevronRight className="h-3 w-3 text-slate-400" />
                              <span className="truncate">{sub}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            )}
          </div>

          {/* ─── RIGHT: Filter Controls & Dynamic Photos ─────────────────── */}
          <div className="space-y-5">
            {ownGenerationNotArchived ? (
              <div className="rounded-[28px] border border-slate-200/90 bg-white p-12 text-center">
                <ImageIcon className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-3 text-sm font-medium text-slate-500">ยังไม่มีคลังภาพทำเนียบรุ่นในระบบ</p>
                <p className="text-xs text-slate-400 mt-1">เชื่อมต่อคลังภาพ NAS ไม่ได้ หรือยังไม่มีรูปในคลัง ลองใหม่ภายหลัง</p>
              </div>
            ) : (
              <>
            {/* Filter Bar Header */}
            <div className="rounded-[28px] border border-slate-200/90 bg-white p-5 shadow-card space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-slate-400">โฟลเดอร์:</span>
                    <span className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                      <Folder className="h-3.5 w-3.5" aria-hidden /> {archiveRangeLabel}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    <span className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 px-2.5 py-1 text-xs font-extrabold text-indigo-700 border border-indigo-100">
                      <Folder className="h-3.5 w-3.5" aria-hidden /> {withYearLabel(selectedGen, activeGenObj?.yearLabel)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    พบภาพถ่าย: <span className="font-bold text-indigo-600">{filteredPhotos.length}</span> ภาพ · รหัส: <span className="font-mono font-bold text-slate-700">{activeGenObj?.year}04101301...</span> · สถานะ:{' '}
                    <span className="inline-flex items-center gap-1 align-top">
                      {isCurrentGenUnlocked ? (
                        <><Unlock className="h-3.5 w-3.5 text-emerald-500" aria-hidden /> ปลดล็อกแล้ว</>
                      ) : (
                        <><Lock className="h-3.5 w-3.5" aria-hidden /> {activeHasQuestion ? 'ล็อกอยู่ (ต้องตอบคำถาม)' : 'ล็อกอยู่ (ยังไม่มีคำถาม)'}</>
                      )}
                    </span>
                  </p>
                </div>

                {/* Filter Mode Switcher: By Gen / By Year — เฉพาะ admin (สมาชิกเลือกรุ่นจาก sidebar ซึ่งมีครบทุกรุ่นแล้ว) */}
                {isAdmin && (
                  <div className="flex items-center gap-2">
                    <div className="flex rounded-xl bg-slate-100 p-1 border border-slate-200/80">
                      <button
                        onClick={() => setFilterMode('generation')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          filterMode === 'generation' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-500'
                        }`}
                      >
                        กรองตามรุ่น
                      </button>
                      <button
                        onClick={() => setFilterMode('year')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          filterMode === 'year' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-500'
                        }`}
                      >
                        กรองตามปี พ.ศ.
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Search Inputs (Name, Full ID, 3-digit Code) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ค้นหาชื่อไฟล์ หรือรหัสนักศึกษา (5704101301)..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-xs text-slate-800 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 transition-all"
                  />
                </div>

                <div className="relative">
                  <UserCheck className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-purple-400" />
                  <input
                    type="text"
                    value={codeFilter}
                    onChange={(e) => setCodeFilter(e.target.value)}
                    placeholder="ค้นหาด้วยรหัส 3 ตัวท้าย (เช่น 301, 305)..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-xs text-slate-800 focus:border-purple-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-100 transition-all"
                  />
                </div>
              </div>

              {/* Quick Year Badges if filterMode === 'year' */}
              {filterMode === 'year' && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none pt-2 border-t border-slate-100">
                  <span className="text-xs font-bold text-slate-400 mr-1 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" /> เลือกปี:
                  </span>
                  <button
                    onClick={() => setSelectedYear('all')}
                    className={`shrink-0 rounded-xl px-3 py-1 text-xs font-bold transition-all cursor-pointer ${
                      selectedYear === 'all' ? 'bg-slate-900 text-white shadow-xs' : 'bg-slate-50 text-slate-600 border border-slate-200'
                    }`}
                  >
                    ทุกปี
                  </button>
                  {availableYears.map((yr) => (
                    <button
                      key={yr}
                      onClick={() => {
                        setSelectedYear(yr);
                        const matchedGen = generationsSummary.find((g) => g.year === yr);
                        if (matchedGen) setSelectedGen(matchedGen.generationLabel);
                      }}
                      className={`shrink-0 rounded-xl px-3 py-1 text-xs font-bold transition-all cursor-pointer ${
                        selectedYear === yr
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      ปี 25{yr} (รุ่น {yr - 37})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* ─── Head ของรุ่นนี้ / แอดมิน: ตั้งคำถามปลดล็อก ── รุ่นที่ไม่มี Head หรือไม่มีใครเข้ามาใช้งาน แอดมินตั้งแทนได้ */}
            {canManageQuiz && quizManage && (
              <div
                className={`flex flex-col gap-3 rounded-[24px] border p-4 sm:flex-row sm:items-center sm:justify-between ${
                  quizManage.count ? 'border-indigo-100 bg-indigo-50/60' : 'border-amber-200 bg-amber-50/70'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white shadow-2xs ${
                      quizManage.count ? 'text-indigo-600' : 'text-amber-600'
                    }`}
                  >
                    <KeyRound className="h-5 w-5" aria-hidden />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      คำถามปลดล็อก{selectedGen} · ตั้งแล้ว {quizManage.count}/5 ข้อ
                    </p>
                    <p className="text-xs text-slate-600">
                      {quizManage.count
                        ? `${isAdmin ? 'แอดมิน' : 'คุณเป็น Head'} — สมาชิกแต่ละคนได้สุ่ม 1 ข้อ ต้องตอบถูกก่อนดูภาพ`
                        : `ยังไม่มีคำถาม สมาชิกจึงเปิดดูรุ่นนี้ไม่ได้${
                            isAdmin ? ' — รุ่นที่ไม่มี Head หรือไม่มีใครเข้ามาใช้งาน แอดมินตั้งแทนได้ที่นี่' : ''
                          }`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQuizEditorOpen(true)}
                  className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-xs cursor-pointer ${
                    quizManage.count ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-amber-500 hover:bg-amber-600'
                  }`}
                >
                  <PencilLine className="h-4 w-4" aria-hidden />
                  {quizManage.count ? 'แก้คำถาม' : 'ตั้งคำถาม'}
                </button>
              </div>
            )}

            {/* ─── LOCKED STATE: Generation Unlock Quiz Card ───────────────── */}
            {!isCurrentGenUnlocked && activeGenObj && !activeHasQuestion && (
              // รุ่นที่ยังไม่มีคำถาม: ปลดล็อกไม่ได้จนกว่า Head/แอดมินจะตั้ง (ไม่มีช่องตอบ — ตอบไปก็ไม่มีคำตอบให้เทียบ)
              <div className="rounded-[32px] border-2 border-slate-200 bg-slate-50 p-6 sm:p-7 shadow-xs">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-slate-400 border border-slate-200">
                    <Lock className="h-6 w-6" aria-hidden />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900">
                      ทำเนียบ{withYearLabel(selectedGen, activeGenObj.yearLabel)} ยังเปิดดูไม่ได้
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                      {canManageQuiz
                        ? 'รุ่นนี้ยังไม่ได้ตั้งคำถามปลดล็อก กดปุ่ม "ตั้งคำถาม" ด้านบนได้เลย'
                        : 'รุ่นนี้ยังไม่ได้ตั้งคำถามปลดล็อก ต้องรอ Head ของรุ่นหรือผู้ดูแลระบบตั้งคำถามก่อน'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {!isCurrentGenUnlocked && activeGenObj && activeHasQuestion && (
              <div className="rounded-[32px] border-2 border-amber-200 bg-gradient-to-br from-amber-50/80 via-white to-amber-50/40 p-6 sm:p-7 shadow-md space-y-4">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 border border-amber-200 shadow-xs">
                    <KeyRound className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900">
                      ตอบคำถามเพื่อดูภาพทำเนียบ{withYearLabel(selectedGen, activeGenObj.yearLabel)}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                      ภาพทำเนียบเปิดให้คนที่ตอบคำถามประจำรุ่นถูกเท่านั้น
                      {/* 10 = OWN_GENERATION_UNLOCK_POINTS ใน gallery.service.ts (ไฟล์ฝั่ง server import มาที่นี่ไม่ได้) */}
                      {isOwnGen && ' ปลดล็อกรุ่นของคุณได้ +10 แต้ม'}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-amber-200/80 p-4 space-y-3 shadow-2xs">
                  <p className="text-sm font-bold text-amber-900 flex items-center gap-1.5">
                    <CircleHelp className="h-4 w-4 shrink-0" aria-hidden />
                    <span>คำถามประจำรุ่น:</span>
                    <span className="text-slate-800">{activeQuiz}</span>
                  </p>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={genQuizAnswer}
                      onChange={(e) => setGenQuizAnswer(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleUnlockGeneration()}
                      placeholder="พิมพ์คำตอบของคุณที่นี่..."
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs sm:text-sm text-slate-800 focus:border-amber-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-100"
                    />
                    <button
                      type="button"
                      disabled={!genQuizAnswer.trim() || genUnlocking}
                      onClick={handleUnlockGeneration}
                      className={`inline-flex items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xs transition-all cursor-pointer disabled:opacity-50 ${
                        genUnlockSuccess
                          ? 'bg-emerald-600'
                          : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-90 active:scale-95'
                      }`}
                    >
                      {genUnlocking ? (
                        <>
                          <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                          <span>กำลังตรวจสอบ...</span>
                        </>
                      ) : genUnlockSuccess ? (
                        <>
                          <CheckCircle2 className="h-4 w-4" />
                          <span>ปลดล็อกแล้ว{genUnlockPoints > 0 ? ` (+${genUnlockPoints} แต้ม)` : ''}</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="h-4 w-4" />
                          <span>ปลดล็อกทำเนียบรุ่น{isOwnGen ? ' (+10 แต้ม)' : ''}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ─── PHOTOS GRID (ครั้งละ 20 รูป) ── */}
            <div className="grid gap-5 grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
              {paginatedPhotos.length === 0 ? (
                <div className="col-span-full rounded-[28px] border border-slate-100 bg-white p-12 text-center">
                  <ImageIcon className="mx-auto h-10 w-10 text-slate-300" />
                  <p className="mt-3 text-sm font-medium text-slate-500">ไม่พบรูปภาพตามเงื่อนไขที่ค้นหา</p>
                  <p className="text-xs text-slate-400 mt-1">ลองล้างคำค้นหาหรือเลือกรุ่น/ปีอื่น</p>
                </div>
              ) : (
                paginatedPhotos.map((photo) => {
                  return (
                    <div
                      key={photo.id}
                      className="group rounded-[24px] border border-slate-200/90 bg-white p-3.5 shadow-card hover:shadow-lg hover:border-indigo-200 transition-all flex flex-col justify-between"
                    >
                      <div>
                        {/* Photo Display */}
                        <div
                          onClick={() => {
                            if (isCurrentGenUnlocked) {
                              setLightbox({
                                title: withYearLabel(photo.generationLabel, photo.yearLabel),
                                subtitle: `ทำเนียบรุ่นภาควิชาวิทยาการคอมพิวเตอร์ แม่โจ้`,
                                year: photo.year,
                                image: photo.photoUrl,
                                code3: photo.isPlaceholder ? undefined : photo.personCode || undefined,
                                path: photo.isPlaceholder ? undefined : photo.rawPath,
                              });
                            }
                          }}
                          className={`relative aspect-[3/4] w-full rounded-xl overflow-hidden bg-slate-100 ${
                            isCurrentGenUnlocked ? 'cursor-zoom-in group-hover:scale-[1.02] transition-transform' : ''
                          }`}
                        >
                          {/* รุ่นที่ยังไม่ปลดล็อก server ไม่ส่งรูปให้ (nas-access.service) — แสดงพื้นหลังแทน ไม่โหลดรูปจริงมาเบลอ */}
                          {isCurrentGenUnlocked ? (
                            <img
                              src={photo.photoUrl} loading="lazy" decoding="async"
                              alt={`${photo.generationLabel} ${photo.yearLabel}`}
                              className="h-full w-full object-cover transition-all duration-300 hover:scale-105"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                  photo.generationLabel
                                )}&background=6366f1&color=fff`;
                              }}
                            />
                          ) : (
                            <div className="h-full w-full bg-gradient-to-br from-slate-200 via-indigo-100 to-slate-300" />
                          )}

                          {/* Lock Overlay if not unlocked */}
                          {!isCurrentGenUnlocked && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-900/30 backdrop-blur-[2px]">
                              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 backdrop-blur-md border border-white/30 text-white shadow-md">
                                <Lock className="h-4 w-4" />
                              </div>
                              <span className="rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-semibold text-white">
                                {activeHasQuestion ? 'ตอบคำถามเพื่อดู' : 'ยังเปิดดูไม่ได้'}
                              </span>
                            </div>
                          )}

                          {/* Unlocked Eye Hover Icon */}
                          {isCurrentGenUnlocked && (
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                              <Eye className="h-6 w-6 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                            </div>
                          )}
                        </div>

                        {/* รุ่น · ปี + รหัส 3 หลักท้ายจากชื่อไฟล์ (ไม่มีรหัส = เว้นบรรทัดว่างไว้ ให้การ์ดสูงเท่ากัน) */}
                        <div className="mt-2.5 text-center">
                          <h4 className="font-bold text-slate-900 text-xs sm:text-sm">
                            {photo.generationLabel} · {photo.yearLabel}
                          </h4>
                          <p className="mt-0.5 h-4 text-xs font-semibold tabular-nums text-indigo-500">
                            {!photo.isPlaceholder && photo.personCode ? `รหัส ${photo.personCode}` : ''}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* ─── PAGINATION CONTROLS (ครั้งละ 20 รูป) ──────────────────── */}
            {totalPhotosCount > PAGE_SIZE && (
              <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl bg-white border border-slate-200/90 p-4 shadow-2xs">
                <p className="text-xs sm:text-sm font-medium text-slate-500">
                  แสดงรูปที่{' '}
                  <span className="font-bold text-indigo-600">
                    {(currentPage - 1) * PAGE_SIZE + 1} -{' '}
                    {Math.min(currentPage * PAGE_SIZE, totalPhotosCount)}
                  </span>{' '}
                  จากทั้งหมด <span className="font-bold text-slate-800">{totalPhotosCount}</span> รูป (ครั้งละ 20 รูป)
                </p>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => {
                      setCurrentPage((p) => Math.max(1, p - 1));
                      window.scrollTo({ top: 380, behavior: 'smooth' });
                    }}
                    className="rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                  >
                    ← ก่อนหน้า
                  </button>

                  <div className="flex items-center gap-1">
                    {Array.from({ length: totalPages }, (_, i) => i + 1)
                      .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 2)
                      .map((pageNum, idx, arr) => {
                        const prev = arr[idx - 1];
                        return (
                          <Fragment key={pageNum}>
                            {prev && pageNum - prev > 1 && (
                              <span className="px-1 text-slate-400 text-xs">...</span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setCurrentPage(pageNum);
                                window.scrollTo({ top: 380, behavior: 'smooth' });
                              }}
                              className={`h-8 w-8 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                                currentPage === pageNum
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {pageNum}
                            </button>
                          </Fragment>
                        );
                      })}
                  </div>

                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => {
                      setCurrentPage((p) => Math.min(totalPages, p + 1));
                      window.scrollTo({ top: 380, behavior: 'smooth' });
                    }}
                    className="rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                  >
                    ถัดไป →
                  </button>
                </div>
              </div>
            )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}