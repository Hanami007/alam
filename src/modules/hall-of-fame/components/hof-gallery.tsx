'use client';

import { forwardRef } from 'react';
import { Heart, Search, Sparkles, Users, X } from 'lucide-react';
import { Badge, SectionHeader, buttonClass, cardClass, cardInteractiveClass, cx, inputClass } from '@/components/ui/primitives';
import { SelectMenu } from '@/components/ui/select-menu';
import { CandidateAvatar, VoteActionButton } from './hof-parts';
import { voteButton, type GenerationOption, type GenScope, type HofCandidate, type HofMe, type SortMode } from '../hof-vote';

export const GALLERY_PAGE = 12;

interface Props {
  list: HofCandidate[];
  totalCount: number;
  me: HofMe | null;
  isOpen: boolean;
  gens: GenerationOption[];
  myGenCount: number;
  scope: GenScope;
  onScope: (s: GenScope) => void;
  query: string;
  onQuery: (q: string) => void;
  sort: SortMode;
  onSort: (s: SortMode) => void;
  shown: number;
  onMore: () => void;
  onOpen: (c: HofCandidate) => void;
  onVoteIntent: (c: HofCandidate) => void;
  busyId: number | null;
  bumpId?: number;
}

/**
 * ผู้ได้รับการเสนอชื่อทั้งหมด — การ์ดทุกคน รวมคนที่ยังไม่มีโหวต (ป้าย "เป็นคนแรกเลย!")
 * ค่าเริ่มต้นเรียงแบบสุ่ม ทุกคนมีโอกาสถูกเห็นเท่ากัน · แสดงทีละ GALLERY_PAGE คน
 * หัวส่วน/ตัวกรองอยู่บนพื้นหน้า การ์ดผู้เข้าชิงวางบนพื้นหน้าตรง ๆ (การ์ดชั้นเดียว)
 * ทั้งการ์ดกดดูโปรไฟล์ได้ผ่านปุ่มชื่อ (ขยายพื้นที่กดเต็มการ์ดด้วย ::after) · ปุ่มโหวตอยู่ชั้นบน ไม่ซ้อนปุ่มในปุ่ม
 */
export const HofGallery = forwardRef<HTMLElement, Props>(function HofGallery(
  { list, totalCount, me, isOpen, gens, myGenCount, scope, onScope, query, onQuery, sort, onSort, shown, onMore, onOpen, onVoteIntent, busyId, bumpId },
  ref
) {
  const zero = list.filter((c) => c.votes === 0 && c.userId !== me?.userId).length;
  const rest = list.length - shown;

  return (
    <section ref={ref} className="scroll-mt-28 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <SectionHeader as="h2" icon={Users} tone="blue" title="ผู้ได้รับการเสนอชื่อทั้งหมด" />
        <p className="text-sm text-fg-muted">
          <b className="font-semibold text-fg tabular-nums">{list.length}</b> คน{zero ? ` · ยังไม่มีโหวต ${zero} คน` : ''}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="ค้นหาชื่อ รหัส อาชีพ หรือบริษัท..."
            aria-label="ค้นหาผู้ได้รับการเสนอชื่อ"
            className={cx(inputClass, 'rounded-full pl-10 pr-10')}
          />
          {query && (
            <button
              type="button"
              onClick={() => onQuery('')}
              aria-label="ล้างคำค้นหา"
              className="absolute right-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-fg-muted hover:bg-surface-2 hover:text-fg"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </label>
        {/* ตัวกรองรุ่นเป็นดรอปดาวน์เดียว (เดิมเป็นชิปทุกรุ่นเรียงยาว รุ่นเยอะแล้วล้น — เจ้าของเว็บขอ 28 ธ.ค. 2569) */}
        <SelectMenu
          aria-label="กรองตามรุ่น"
          className="min-w-40! flex-1 sm:w-56 sm:flex-none"
          triggerClassName={cx(inputClass, 'rounded-full pl-4')}
          value={typeof scope === 'number' ? String(scope) : scope}
          onChange={(v) => onScope(v === 'all' || v === 'mine' ? v : Number(v))}
          options={[
            { value: 'all', label: `ทุกรุ่น (${totalCount})` },
            ...(me?.generationId ? [{ value: 'mine', label: `รุ่นของคุณ · รุ่น ${me.generationNumber} (${myGenCount})` }] : []),
            ...gens.filter((g) => g.id !== me?.generationId).map((g) => ({ value: String(g.id), label: `${g.label} (${g.count})` })),
          ]}
        />
        <SelectMenu
          aria-label="เรียงลำดับ"
          className="min-w-40! flex-1 sm:w-48 sm:flex-none"
          triggerClassName={cx(inputClass, 'rounded-full pl-4')}
          value={sort}
          onChange={(v) => onSort(v as SortMode)}
          options={[
            { value: 'random', label: 'เรียงแบบสุ่ม' },
            { value: 'score', label: 'คะแนนมากสุด' },
            { value: 'name', label: 'ก–ฮ ตามชื่อ' },
            { value: 'gen', label: 'รุ่นล่าสุดก่อน' },
          ]}
        />
      </div>

      {list.length === 0 ? (
        <div className={cx(cardClass, 'px-4 py-10 text-center text-sm text-fg-muted')}>
          <Search className="mx-auto mb-2 h-6 w-6 text-fg-subtle" aria-hidden />
          {query ? `ไม่พบรายชื่อที่ตรงกับ "${query}" ลองค้นหาด้วยคำอื่น` : 'ยังไม่มีผู้ได้รับการเสนอชื่อในรุ่นนี้'}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] sm:gap-4">
          {list.slice(0, shown).map((c) => {
            const state = voteButton(c, me, isOpen);
            const job = [c.position, c.company].filter(Boolean).join(' · ') || 'ศิษย์เก่า';
            const myGen = Boolean(me?.generationId && c.generationId === me.generationId);
            return (
              <article
                key={c.id}
                className={cx(
                  cardClass,
                  cardInteractiveClass,
                  'relative flex flex-col items-center px-3 pb-3 pt-6 text-center sm:px-4 sm:pb-4',
                  state.kind === 'voted' && 'border-success ring-2 ring-success/25',
                )}
              >
                {c.generationLabel && (
                  <Badge tone={myGen ? 'brand' : 'primary'} className="absolute left-2 top-2 font-semibold sm:left-3 sm:top-3">
                    {c.generationLabel}
                  </Badge>
                )}
                <CandidateAvatar
                  src={c.avatarUrl}
                  name={c.name}
                  className="mt-1 h-16 w-16 rounded-full text-2xl ring-4 ring-primary-soft sm:h-18 sm:w-18"
                />
                <button
                  type="button"
                  onClick={() => onOpen(c)}
                  className="mt-3 cursor-pointer text-sm font-semibold leading-snug text-fg after:absolute after:inset-0 after:rounded-card hover:underline sm:text-base"
                >
                  <span className="line-clamp-2">{c.name}</span>
                </button>
                <p className="mt-0.5 line-clamp-2 min-h-8 text-xs text-fg-muted sm:min-h-10 sm:text-sm">{job}</p>
                <div className="my-2 flex min-h-7 items-center justify-center gap-1 text-sm text-fg-muted">
                  {state.kind === 'self' ? (
                    <span>คุณโหวตตัวเองไม่ได้นะ</span>
                  ) : c.votes ? (
                    <>
                      <Heart className="h-4 w-4 fill-current text-fg-subtle" aria-hidden />
                      <span className={`text-lg font-bold tabular-nums ${bumpId === c.id ? 'animate-hof-bump' : ''}`}>
                        <span className="text-gradient">{c.votes}</span>
                      </span>
                      <span>โหวต</span>
                    </>
                  ) : (
                    <Badge tone="warning" className="font-semibold">
                      {isOpen ? (
                        <>
                          <Sparkles className="h-3.5 w-3.5" aria-hidden />
                          ยังไม่มีโหวต · เป็นคนแรกเลย!
                        </>
                      ) : (
                        'ยังไม่มีโหวต'
                      )}
                    </Badge>
                  )}
                </div>
                <VoteActionButton
                  candidateId={c.id}
                  candidateName={c.name}
                  {...state}
                  busy={busyId === c.id}
                  onClick={() => onVoteIntent(c)}
                  className="mt-auto"
                />
              </article>
            );
          })}
        </div>
      )}

      {rest > 0 && (
        <div className="flex justify-center pt-1">
          <button type="button" onClick={onMore} className={buttonClass('secondary', 'md')}>
            ดูเพิ่มอีก {Math.min(GALLERY_PAGE, rest)} คน · เหลือ {rest} คน
          </button>
        </div>
      )}
    </section>
  );
});
