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
  Folder,
  FolderOpen,
  KeyRound,
  Filter,
  Calendar,
  UserCheck,
  CircleHelp,
  CircleAlert,
  PencilLine,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { UnlockQuestionEditor } from '@/modules/member/components/unlock-question-editor';
import { ParsedNasPhoto, GenerationSummary } from '@/services/nas/catalog.service';
import { ModalPortal } from '@/components/ui/modal-portal';
import {
  Badge,
  IconTile,
  PageHeader,
  SectionHeader,
  buttonClass,
  cardClass,
  cardInteractiveClass,
  cx,
  inputClass,
} from '@/components/ui/primitives';
import { PhotoTagPanel } from '@/modules/gallery/components/photo-tag-panel';

/** ชิป/แท็บที่เลือก = แคปซูลไล่สี + เรืองแสง · ไม่เลือก = ตัวหนังสือรอง (กติกาสถานะเลือกของระบบดีไซน์) */
function pillClass(active: boolean, extra?: string) {
  return cx(
    'inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-[background-color,box-shadow,color]',
    active ? 'bg-brand text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
    extra,
  );
}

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

/** รหัส 3 หลักท้ายจากชื่อไฟล์ใต้รูป — ไม่มีรหัส (รูปตัวอย่าง) = เว้นบรรทัดว่างไว้ ให้การ์ดสูงเท่ากัน */
function PersonCodeLine({ photo }: { photo: ParsedNasPhoto }) {
  return (
    <span className="block h-5 px-1 pb-0.5 text-center text-xs tabular-nums text-fg-muted">
      {!photo.isPlaceholder && photo.personCode ? `รหัส ${photo.personCode}` : ''}
    </span>
  );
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
  // โหลดครั้งแรก (ยังไม่เคยได้รายชื่อรุ่น) — NAS ตอบช้าได้หลายวินาที แสดงสถานะกำลังโหลดแทนพื้นที่ว่าง
  const firstCatalogLoad = catalogLoading && generationsSummary.length === 0;
  // ได้รายชื่อรุ่นว่าง = เชื่อม NAS ไม่ได้ (service คืนรูปตัวอย่าง 24 รูป + รายชื่อรุ่นว่าง) — ให้กดลองใหม่ได้
  const retryCatalog = () => setCatalogReload((n) => n + 1);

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
        <ModalPortal onClose={() => setQuizEditorOpen(false)}>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 animate-fade-in"
            onClick={() => setQuizEditorOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`ตั้งคำถามปลดล็อก${selectedGen}`}
              onClick={(e) => e.stopPropagation()}
              className="relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-surface p-5 shadow-pop sm:p-6"
            >
              <button
                type="button"
                onClick={() => setQuizEditorOpen(false)}
                aria-label="ปิด"
                className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                <X className="h-5 w-5" aria-hidden />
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

      {/* ─── Lightbox Modal — ตัวดูรูปเต็มจอคงพื้นมืดทั้งสองโหมด (ข้อยกเว้นสื่อ) ─── */}
      {lightbox && (
        <ModalPortal onClose={() => setLightbox(null)}>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 animate-fade-in"
            onClick={() => setLightbox(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={lightbox.title}
              className="relative flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white/5"
              onClick={(e) => e.stopPropagation()}
            >
              <button aria-label="ปิดรูป"
                onClick={() => setLightbox(null)}
                className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
              {/* เนื้อหาเลื่อนในกรอบ ปุ่มปิดจึงอยู่มุมบนตลอด และผลค้นหาแท็กเพื่อนไม่ล้นจอ */}
              <div className="overflow-y-auto overscroll-contain p-4 sm:p-5">
                <div className="flex justify-center">
                  <img
                    src={lightbox.image}
                    alt={lightbox.title}
                    className="max-h-[60dvh] max-w-full rounded-control object-contain"
                  />
                </div>
                <div className="mt-4 flex flex-col justify-between gap-2 px-1 text-white sm:flex-row sm:items-center">
                  <div>
                    <p className="text-lg font-bold">{lightbox.title}</p>
                    {lightbox.subtitle && <p className="text-sm text-white/80">{lightbox.subtitle}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {lightbox.code3 && (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium tabular-nums text-white">
                        รหัส {lightbox.code3}
                      </span>
                    )}
                    {lightbox.year && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-white">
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

      {/* ─── หัวหน้า: ชื่อหน้าตามเมนู (ไม่มีป้ายเล็ก/คำโปรย — วิธีค้นหาอยู่ในช่องค้นหา วิธีปลดล็อกอยู่ในการ์ดคำถาม) ─── */}
      <PageHeader title="คลังภาพเก่า" icon={ImageIcon} tone="pink" />

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* ─── ทำเนียบรุ่น: DYNAMIC PARSER & YEARBOOK GRID WITH LOCK QUIZ ── */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {(
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(272px,24%)_minmax(0,1fr)]">
          {/* ─── LEFT: Synology FileStation Folder Tree Sidebar ─────────────
              แต่ละรุ่น = แถวปุ่ม: กล่องไอคอน (ปลดล็อก = เขียวไล่สี / ล็อก = เส้นประ) + ข้อความสถานะ — ไม่พึ่งสีอย่างเดียว */}
          <nav aria-label="รุ่นในคลังภาพ" className={cx(cardClass, 'h-fit space-y-3 p-4')}>
            <SectionHeader
              as="h2"
              icon={FolderTree}
              tone="pink"
              title={archiveRangeLabel}
              action={
                !firstCatalogLoad && !ownGenerationNotArchived ? (
                  <Badge tone="primary" className="shrink-0 whitespace-nowrap font-semibold tabular-nums">
                    {catalogPhotos.length} รูป
                  </Badge>
                ) : undefined
              }
            />

            {isAdmin && generationsSummary.length > 0 && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-fg-muted">
                <span className="inline-flex items-center gap-1">
                  <CircleAlert className="h-3.5 w-3.5 text-warning-fg" aria-hidden /> ยังไม่มีคำถาม (
                  {generationsSummary.filter((g) => !g.hasQuestion).length} รุ่น)
                </span>
                <span className="inline-flex items-center gap-1">
                  <KeyRound className="h-3.5 w-3.5 text-success-fg" aria-hidden /> ตั้งแล้ว
                </span>
              </p>
            )}

            {ownGenNotInArchive && (
              <p className="rounded-control bg-surface-2 px-3 py-2 text-xs text-fg-muted">
                คลังยังไม่มีภาพของ{currentUserGeneration} เลือกดูรุ่นอื่นด้านล่างได้ (ทุกรุ่นต้องตอบคำถามก่อน)
              </p>
            )}

            {firstCatalogLoad ? (
              <p className="flex items-center justify-center gap-2 px-1 py-4 text-sm text-fg-muted" role="status">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                กำลังโหลดรายชื่อรุ่นจากคลัง NAS…
              </p>
            ) : ownGenerationNotArchived ? (
              <div className="flex flex-col items-center gap-2 px-1 py-4 text-center text-sm text-fg-muted">
                <FolderTree className="h-6 w-6" aria-hidden />
                <p>เชื่อมต่อคลังภาพ NAS ไม่ได้ตอนนี้</p>
                <button type="button" onClick={retryCatalog} className={buttonClass('secondary', 'sm')}>
                  <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden />
                  ลองใหม่
                </button>
              </div>
            ) : (
            <ul className="-mx-1 max-h-80 space-y-1 overflow-y-auto px-1 text-sm lg:max-h-[640px]">
              {visibleGenerations.map((genInfo) => {
                const isSelected = selectedGen === genInfo.generationLabel;
                const isExpanded = !!expandedGens[genInfo.generationLabel];
                const isUnlocked = unlockedGenerations.includes(genInfo.generationLabel);
                const hasSubfolders = genInfo.subfolders.length > 0;

                return (
                  <li key={genInfo.generationLabel} className="space-y-1">
                    <button
                      type="button"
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
                      aria-expanded={hasSubfolders ? isExpanded : undefined}
                      aria-current={isSelected ? 'true' : undefined}
                      className={cx(
                        'flex w-full items-center gap-2.5 rounded-control px-2 py-1.5 text-left transition-colors',
                        isSelected ? 'bg-primary-soft text-primary-soft-fg' : 'text-fg hover:bg-surface-2',
                      )}
                    >
                      {hasSubfolders ? (
                        <ChevronRight
                          className={cx('h-4 w-4 shrink-0 opacity-70 transition-transform duration-200', isExpanded && 'rotate-90')}
                          aria-hidden
                        />
                      ) : (
                        <span className="w-4 shrink-0" aria-hidden />
                      )}

                      {/* กล่องไอคอนสถานะ: แอดมิน = สถานะคำถาม · สมาชิก = ปลดล็อก/ล็อก */}
                      {isAdmin ? (
                        genInfo.hasQuestion ? (
                          <IconTile icon={KeyRound} tone="emerald" size="sm" />
                        ) : (
                          <IconTile icon={CircleAlert} tone="amber" size="sm" />
                        )
                      ) : isUnlocked ? (
                        <IconTile icon={isExpanded ? FolderOpen : Folder} tone="emerald" size="sm" />
                      ) : (
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-dashed border-control bg-surface text-fg-muted"
                          aria-hidden
                        >
                          <Lock className="h-4 w-4" />
                        </span>
                      )}

                      <span className="min-w-0 flex-1">
                        <span className={cx('block leading-snug', isSelected ? 'font-bold' : 'font-semibold')}>
                          {genInfo.generationLabel}
                          {genInfo.yearLabel && <span className="font-normal opacity-80"> ({genInfo.yearLabel})</span>}
                        </span>
                        {/* แอดมินดูได้ทุกรุ่นอยู่แล้ว — แสดงสถานะคำถามแทน จะได้เห็นว่ารุ่นไหนยังต้องตั้ง */}
                        <span className={cx('flex items-center gap-1 text-xs', isSelected ? '' : 'text-fg-muted')}>
                          {isAdmin ? (
                            genInfo.hasQuestion ? 'ตั้งคำถามแล้ว' : 'ยังไม่มีคำถาม'
                          ) : isUnlocked ? (
                            <>
                              <Unlock className={cx('h-3 w-3 shrink-0', !isSelected && 'text-success-fg')} aria-hidden />
                              ปลดล็อกแล้ว
                            </>
                          ) : (
                            <>
                              <Lock className="h-3 w-3 shrink-0" aria-hidden />
                              ล็อกอยู่
                            </>
                          )}
                        </span>
                      </span>
                    </button>

                    {/* Subfolders Tree Items */}
                    {isExpanded && hasSubfolders && (
                      <ul className="ml-[1.375rem] space-y-0.5 border-l-2 border-line py-0.5 pl-3">
                        {/* รูปทั้งหมดของรุ่น — รวมรูปชั้นแรกของรุ่นที่ไม่ได้อยู่ในโฟลเดอร์ย่อย */}
                        <li>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedGen(genInfo.generationLabel);
                              setSelectedYear(genInfo.year);
                              setSelectedSubfolder('');
                            }}
                            aria-current={isSelected && selectedSubfolder === '' ? 'true' : undefined}
                            className={cx(
                              'flex min-h-9 w-full items-center gap-2 rounded-full px-3 text-left text-sm transition-colors',
                              isSelected && selectedSubfolder === ''
                                ? 'bg-primary-soft font-semibold text-primary-soft-fg'
                                : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
                            )}
                          >
                            <ImageIcon className="h-4 w-4 shrink-0" aria-hidden />
                            <span className="min-w-0">รูปทั้งหมด</span>
                          </button>
                        </li>
                        {genInfo.subfolders.map((sub) => {
                          const isSubActive = isSelected && selectedSubfolder === sub;
                          return (
                            <li key={sub}>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedGen(genInfo.generationLabel);
                                  setSelectedYear(genInfo.year);
                                  setSelectedSubfolder(sub);
                                }}
                                aria-current={isSubActive ? 'true' : undefined}
                                className={cx(
                                  'flex min-h-9 w-full items-center gap-2 rounded-full px-3 text-left text-sm transition-colors',
                                  isSubActive
                                    ? 'bg-primary-soft font-semibold text-primary-soft-fg'
                                    : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
                                )}
                              >
                                {isSubActive ? (
                                  <FolderOpen className="h-4 w-4 shrink-0" aria-hidden />
                                ) : (
                                  <Folder className="h-4 w-4 shrink-0" aria-hidden />
                                )}
                                <span className="min-w-0">{sub}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
            )}
          </nav>

          {/* ─── RIGHT: Filter Controls & Dynamic Photos ─────────────────────
              @container: เลย์เอาต์ด้านในอิงความกว้างคอลัมน์นี้ (ที่ 1024px มีเมนูข้าง + sidebar เหลือ ~400px) */}
          <div className="@container min-w-0 space-y-5">
            {firstCatalogLoad ? (
              <div className={cx(cardClass, 'flex flex-col items-center gap-3 p-10 text-center')} role="status">
                <Loader2 className="h-7 w-7 animate-spin text-link" aria-hidden />
                <p className="text-base font-semibold text-fg">กำลังโหลดรูปจากคลัง NAS…</p>
                <p className="text-sm text-fg-muted">ครั้งแรกอาจใช้เวลาสักครู่</p>
              </div>
            ) : ownGenerationNotArchived ? (
              <div className={cx(cardClass, 'p-10 text-center')}>
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-fg-muted" aria-hidden>
                  <FolderTree className="h-6 w-6" />
                </span>
                <p className="mt-3 text-base font-bold text-fg">เชื่อมต่อคลังภาพ NAS ไม่ได้ตอนนี้</p>
                <p className="mt-1 text-sm text-fg-muted">คลังภาพทำเนียบรุ่นอยู่บน NAS ของสาขา ถ้าเชื่อมต่อไม่ได้ชั่วคราวจะยังไม่เห็นรายชื่อรุ่น</p>
                <button type="button" onClick={retryCatalog} className={cx(buttonClass('primary', 'md'), 'mt-4')}>
                  <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden />
                  ลองเชื่อมต่อใหม่
                </button>
              </div>
            ) : (
              <>
            {/* Filter Bar Header — ชื่อโฟลเดอร์ที่เปิดอยู่ + ป้ายสรุป (จำนวนภาพ / รหัส / สถานะล็อก) */}
            <div className={cx(cardClass, 'space-y-4 p-4 sm:p-5')}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3">
                  {isCurrentGenUnlocked ? (
                    <IconTile icon={FolderOpen} tone="emerald" size="lg" />
                  ) : (
                    <span
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-dashed border-control bg-surface-2 text-fg-muted"
                      aria-hidden
                    >
                      <Lock className="h-6 w-6" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1 text-xs text-fg-muted">
                      <span>โฟลเดอร์:</span>
                      <span>{archiveRangeLabel}</span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    </p>
                    <h2 className="text-lg font-bold leading-snug text-fg">
                      {selectedGen}
                      {activeGenObj?.yearLabel && <span className="font-semibold text-fg-muted"> ({activeGenObj.yearLabel})</span>}
                    </h2>
                  </div>
                </div>

                {/* Filter Mode Switcher: By Gen / By Year — เฉพาะ admin (สมาชิกเลือกรุ่นจาก sidebar ซึ่งมีครบทุกรุ่นแล้ว) */}
                {isAdmin && (
                  <div className="inline-flex shrink-0 gap-1 rounded-full border border-line bg-surface p-1" role="group" aria-label="โหมดกรอง">
                    <button
                      onClick={() => setFilterMode('generation')}
                      aria-pressed={filterMode === 'generation'}
                      className={pillClass(filterMode === 'generation')}
                    >
                      กรองตามรุ่น
                    </button>
                    <button
                      onClick={() => setFilterMode('year')}
                      aria-pressed={filterMode === 'year'}
                      className={pillClass(filterMode === 'year')}
                    >
                      กรองตามปี พ.ศ.
                    </button>
                  </div>
                )}
              </div>

              {/* ป้ายสรุป — สถานะบอกด้วยไอคอน + ข้อความ (ไม่ใช้สีอย่างเดียว) */}
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge className="whitespace-nowrap">
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden />
                  พบภาพถ่าย <span className="font-semibold tabular-nums text-fg">{filteredPhotos.length}</span> ภาพ
                </Badge>
                <Badge className="whitespace-nowrap">
                  รหัส: <span className="font-mono text-fg">{activeGenObj?.year}04101301...</span>
                </Badge>
                {isCurrentGenUnlocked ? (
                  <Badge tone="success" className="whitespace-nowrap font-semibold">
                    <Unlock className="h-3.5 w-3.5" aria-hidden /> ปลดล็อกแล้ว
                  </Badge>
                ) : (
                  <Badge tone="neutral" className="whitespace-nowrap font-semibold">
                    <Lock className="h-3.5 w-3.5" aria-hidden />
                    {activeHasQuestion ? 'ล็อกอยู่ (ต้องตอบคำถาม)' : 'ล็อกอยู่ (ยังไม่มีคำถาม)'}
                  </Badge>
                )}
              </div>

              {/* Search Inputs (Name, Full ID, 3-digit Code) — วางคู่กันเมื่อคอลัมน์กว้างพอ */}
              <div className="grid grid-cols-1 gap-3 border-t border-line pt-4 @2xl:grid-cols-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ค้นหาชื่อไฟล์ หรือรหัสนักศึกษา (5704101301)..."
                    className={`${inputClass} pl-10`}
                  />
                </div>

                <div className="relative">
                  <UserCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden />
                  <input
                    type="text"
                    value={codeFilter}
                    onChange={(e) => setCodeFilter(e.target.value)}
                    placeholder="ค้นหาด้วยรหัส 3 ตัวท้าย (เช่น 301, 305)..."
                    className={`${inputClass} pl-10`}
                  />
                </div>
              </div>

              {/* Quick Year Badges if filterMode === 'year' */}
              {filterMode === 'year' && (
                <div className="flex items-center gap-1.5 overflow-x-auto border-t border-line pb-1 pt-3">
                  <span className="mr-1 flex shrink-0 items-center gap-1 text-sm text-fg-muted">
                    <Calendar className="h-4 w-4" aria-hidden /> เลือกปี:
                  </span>
                  <button
                    onClick={() => setSelectedYear('all')}
                    aria-pressed={selectedYear === 'all'}
                    className={pillClass(selectedYear === 'all', selectedYear === 'all' ? undefined : 'border border-line')}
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
                      aria-pressed={selectedYear === yr}
                      className={pillClass(selectedYear === yr, selectedYear === yr ? undefined : 'border border-line')}
                    >
                      ปี 25{yr} (รุ่น {yr - 37})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* ─── Head ของรุ่นนี้ / แอดมิน: ตั้งคำถามปลดล็อก ── รุ่นที่ไม่มี Head หรือไม่มีใครเข้ามาใช้งาน แอดมินตั้งแทนได้ */}
            {canManageQuiz && quizManage && (
              <div className={cx(cardClass, 'flex flex-wrap items-center justify-between gap-3 p-4')}>
                <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
                  <IconTile icon={KeyRound} tone={quizManage.count ? 'brand' : 'amber'} size="md" />
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-fg">
                      <span>คำถามปลดล็อก{selectedGen}</span>
                      <Badge tone={quizManage.count ? 'primary' : 'warning'} className="tabular-nums">
                        ตั้งแล้ว {quizManage.count}/5 ข้อ
                      </Badge>
                    </p>
                    <p className="mt-0.5 text-sm text-fg-muted">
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
                  className={buttonClass('primary', 'md', 'shrink-0')}
                >
                  <PencilLine className="h-4 w-4" aria-hidden />
                  {quizManage.count ? 'แก้คำถาม' : 'ตั้งคำถาม'}
                </button>
              </div>
            )}

            {/* ─── LOCKED STATE: Generation Unlock Quiz Card ───────────────── */}
            {!isCurrentGenUnlocked && activeGenObj && !activeHasQuestion && (
              // รุ่นที่ยังไม่มีคำถาม: ปลดล็อกไม่ได้จนกว่า Head/แอดมินจะตั้ง (ไม่มีช่องตอบ — ตอบไปก็ไม่มีคำตอบให้เทียบ)
              <div className={cx(cardClass, 'p-5 sm:p-6')}>
                <div className="flex items-start gap-3">
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border-2 border-dashed border-control bg-surface-2 text-fg-muted"
                    aria-hidden
                  >
                    <Lock className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold text-fg">
                      ทำเนียบ{withYearLabel(selectedGen, activeGenObj.yearLabel)} ยังเปิดดูไม่ได้
                    </h3>
                    <p className="mt-1 text-sm text-fg-muted">
                      {canManageQuiz
                        ? 'รุ่นนี้ยังไม่ได้ตั้งคำถามปลดล็อก กดปุ่ม "ตั้งคำถาม" ด้านบนได้เลย'
                        : 'รุ่นนี้ยังไม่ได้ตั้งคำถามปลดล็อก ต้องรอ Head ของรุ่นหรือผู้ดูแลระบบตั้งคำถามก่อน'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {!isCurrentGenUnlocked && activeGenObj && activeHasQuestion && (
              <div className={cx(cardClass, 'relative isolate space-y-4 overflow-hidden p-5 sm:p-6')}>
                {/* แสงฟุ้งมุมการ์ด — ตกแต่งอย่างเดียว */}
                <span className="pointer-events-none absolute -right-14 -top-16 -z-10 h-44 w-44 rounded-full bg-[#D97706]/15 blur-2xl" aria-hidden />
                <div className="flex items-start gap-3">
                  <IconTile icon={KeyRound} tone="amber" size="md" />
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold text-fg">
                      ตอบคำถามเพื่อดูภาพทำเนียบ{withYearLabel(selectedGen, activeGenObj.yearLabel)}
                    </h3>
                    <p className="mt-1 text-sm text-fg-muted">
                      ภาพทำเนียบเปิดให้คนที่ตอบคำถามประจำรุ่นถูกเท่านั้น
                      {/* 10 = OWN_GENERATION_UNLOCK_POINTS ใน gallery.service.ts (ไฟล์ฝั่ง server import มาที่นี่ไม่ได้) */}
                      {isOwnGen && ' ปลดล็อกรุ่นของคุณได้ +10 แต้ม'}
                    </p>
                  </div>
                </div>

                {/* คำถาม + ช่องตอบ — คั่นด้วยเส้น ไม่ซ้อนกล่องในการ์ด */}
                <div className="space-y-3 border-t border-line pt-4">
                  <p className="flex items-start gap-2 text-base text-fg">
                    <CircleHelp className="mt-1 h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
                    <span>
                      <span className="text-fg-muted">คำถามประจำรุ่น:</span>{' '}
                      <span className="font-medium">{activeQuiz}</span>
                    </span>
                  </p>

                  <div className="flex flex-col gap-2 @lg:flex-row">
                    <input
                      type="text"
                      value={genQuizAnswer}
                      onChange={(e) => setGenQuizAnswer(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleUnlockGeneration()}
                      placeholder="พิมพ์คำตอบของคุณที่นี่..."
                      className={`${inputClass} @lg:flex-1`}
                    />
                    <button
                      type="button"
                      disabled={!genQuizAnswer.trim() || genUnlocking}
                      onClick={handleUnlockGeneration}
                      className={
                        genUnlockSuccess
                          ? 'inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-success px-5 text-sm font-semibold text-white disabled:cursor-not-allowed'
                          : buttonClass('primary', 'md', 'shrink-0')
                      }
                    >
                      {genUnlocking ? (
                        <>
                          <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white animate-spin" aria-hidden />
                          <span>กำลังตรวจสอบ...</span>
                        </>
                      ) : genUnlockSuccess ? (
                        <>
                          <CheckCircle2 className="h-4 w-4" aria-hidden />
                          <span>ปลดล็อกแล้ว{genUnlockPoints > 0 ? ` (+${genUnlockPoints} แต้ม)` : ''}</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="h-4 w-4" aria-hidden />
                          <span>ปลดล็อกทำเนียบรุ่น{isOwnGen ? ' (+10 แต้ม)' : ''}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ─── PHOTOS GRID (ครั้งละ 20 รูป) — จำนวนคอลัมน์ตามความกว้างคอลัมน์ขวา (@container) ── */}
            <div className="grid grid-cols-2 gap-4 @xl:grid-cols-3 @3xl:grid-cols-4 @5xl:grid-cols-5">
              {paginatedPhotos.length === 0 ? (
                <div className={cx(cardClass, 'col-span-full p-10 text-center')}>
                  <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-fg-muted" aria-hidden>
                    <Search className="h-6 w-6" />
                  </span>
                  <p className="mt-3 text-base font-bold text-fg">ไม่พบรูปภาพตามเงื่อนไขที่ค้นหา</p>
                  <p className="mt-1 text-sm text-fg-muted">ลองล้างคำค้นหาหรือเลือกรุ่น/ปีอื่น</p>
                </div>
              ) : (
                paginatedPhotos.map((photo) => {
                  // รุ่นที่ยังไม่ปลดล็อก server ไม่ส่งรูปให้ (nas-access.service) — แสดงพื้นหลังแทน ไม่โหลดรูปจริงมาเบลอ
                  if (!isCurrentGenUnlocked) {
                    return (
                      <div key={photo.id} className={cx(cardClass, 'flex flex-col p-2')}>
                        {/* Lock placeholder — อยู่บนพื้น surface-2 (ไม่มีรูป) บอกสถานะด้วยไอคอน + ข้อความ */}
                        <div className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-2 rounded-[10px] bg-surface-2 px-2 text-center text-fg-muted">
                          <span
                            className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-dashed border-control"
                            aria-hidden
                          >
                            <Lock className="h-5 w-5" />
                          </span>
                          <span className="text-xs font-medium">
                            {activeHasQuestion ? 'ตอบคำถามเพื่อดู' : 'ยังเปิดดูไม่ได้'}
                          </span>
                        </div>
                        <h4 className="px-1 pt-2 text-center text-sm font-semibold text-fg">
                          {photo.generationLabel} · {photo.yearLabel}
                        </h4>
                        <PersonCodeLine photo={photo} />
                      </div>
                    );
                  }
                  // ปลดล็อกแล้ว: ทั้งการ์ด (โพลารอยด์) เป็นปุ่มเปิดดูภาพใหญ่ — กดด้วยคีย์บอร์ดได้
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      aria-label={`ดูรูป ${withYearLabel(photo.generationLabel, photo.yearLabel)}${!photo.isPlaceholder && photo.personCode ? ` รหัส ${photo.personCode}` : ''}`}
                      onClick={() => {
                        setLightbox({
                          title: withYearLabel(photo.generationLabel, photo.yearLabel),
                          subtitle: `ทำเนียบรุ่นภาควิชาวิทยาการคอมพิวเตอร์ แม่โจ้`,
                          year: photo.year,
                          image: photo.photoUrl,
                          code3: photo.isPlaceholder ? undefined : photo.personCode || undefined,
                          path: photo.isPlaceholder ? undefined : photo.rawPath,
                        });
                      }}
                      className={cx(cardClass, cardInteractiveClass, 'group flex cursor-zoom-in flex-col p-2 text-left')}
                    >
                      <span className="relative block aspect-[3/4] w-full overflow-hidden rounded-[10px] bg-surface-2">
                        <img
                          src={photo.photoUrl}
                          loading="lazy"
                          decoding="async"
                          alt={`${photo.generationLabel} ${photo.yearLabel}`}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                              photo.generationLabel
                            )}&background=2563eb&color=fff`;
                          }}
                        />
                        {/* Eye Hover Icon (scrim บนรูป) */}
                        <span
                          className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/20 group-focus-visible:bg-black/20"
                          aria-hidden
                        >
                          <Eye className="h-6 w-6 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                        </span>
                      </span>
                      <span className="block px-1 pt-2 text-center text-sm font-semibold text-fg">
                        {photo.generationLabel} · {photo.yearLabel}
                      </span>
                      <PersonCodeLine photo={photo} />
                    </button>
                  );
                })
              )}
            </div>

            {/* ─── PAGINATION CONTROLS (ครั้งละ 20 รูป) ──────────────────── */}
            {totalPhotosCount > PAGE_SIZE && (
              <nav aria-label="เลือกหน้ารูปภาพ" className={cx(cardClass, 'flex flex-col items-center justify-between gap-3 p-4 @2xl:flex-row')}>
                <p className="text-sm text-fg-muted">
                  แสดงรูปที่{' '}
                  <span className="font-semibold tabular-nums text-fg">
                    {(currentPage - 1) * PAGE_SIZE + 1} -{' '}
                    {Math.min(currentPage * PAGE_SIZE, totalPhotosCount)}
                  </span>{' '}
                  จากทั้งหมด <span className="font-semibold tabular-nums text-fg">{totalPhotosCount}</span> รูป (ครั้งละ 20 รูป)
                </p>

                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => {
                      setCurrentPage((p) => Math.max(1, p - 1));
                      window.scrollTo({ top: 380, behavior: 'smooth' });
                    }}
                    className={buttonClass('secondary', 'sm', 'whitespace-nowrap')}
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
                              <span className="px-1 text-sm text-fg-muted" aria-hidden>...</span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setCurrentPage(pageNum);
                                window.scrollTo({ top: 380, behavior: 'smooth' });
                              }}
                              aria-current={currentPage === pageNum ? 'page' : undefined}
                              aria-label={`หน้า ${pageNum}`}
                              className={cx(
                                'h-9 min-w-9 rounded-full px-2 text-sm tabular-nums transition-[background-color,box-shadow,color]',
                                currentPage === pageNum
                                  ? 'bg-brand font-semibold text-on-primary shadow-glow-sm'
                                  : 'font-medium text-fg-muted hover:bg-surface-2 hover:text-fg',
                              )}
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
                    className={buttonClass('secondary', 'sm', 'whitespace-nowrap')}
                  >
                    ถัดไป →
                  </button>
                </div>
              </nav>
            )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}