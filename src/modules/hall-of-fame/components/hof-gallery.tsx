'use client';

import { forwardRef } from 'react';
import { Heart, Search, Shuffle, Sparkles, X } from 'lucide-react';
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
  onShuffle: () => void;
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
 */
export const HofGallery = forwardRef<HTMLElement, Props>(function HofGallery(
  { list, totalCount, me, isOpen, gens, myGenCount, scope, onScope, query, onQuery, sort, onSort, onShuffle, shown, onMore, onOpen, onVoteIntent, busyId, bumpId },
  ref
) {
  const zero = list.filter((c) => c.votes === 0 && c.userId !== me?.userId).length;
  const rest = list.length - shown;

  return (
    <section ref={ref} className="scroll-mt-28 rounded-[28px] border border-slate-200/70 bg-white p-4 shadow-xs sm:p-6">
      <div className="mb-4">
        <h2 className="text-lg font-black text-slate-800 sm:text-xl">ผู้ได้รับการเสนอชื่อทั้งหมด</h2>
        <p className="text-xs text-slate-500 sm:text-[13px]">
          {list.length} คน{zero ? ` · ยังไม่มีโหวต ${zero} คน` : ''}
        </p>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <label className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="ค้นหาชื่อ รหัส อาชีพ หรือบริษัท..."
            aria-label="ค้นหาผู้ได้รับการเสนอชื่อ"
            className="h-10 w-full rounded-2xl border border-slate-200 bg-slate-50/70 pl-10 pr-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-100"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQuery('')}
              aria-label="ล้างคำค้นหา"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
        <select
          value={sort}
          onChange={(e) => onSort(e.target.value as SortMode)}
          aria-label="เรียงลำดับ"
          className="h-10 flex-1 cursor-pointer rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-700 sm:flex-none"
        >
          <option value="random">เรียงแบบสุ่ม</option>
          <option value="score">คะแนนมากสุด</option>
          <option value="name">ก–ฮ ตามชื่อ</option>
          <option value="gen">รุ่นล่าสุดก่อน</option>
        </select>
        {sort === 'random' && (
          <button
            type="button"
            onClick={onShuffle}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-600 hover:border-violet-300 hover:text-violet-700"
          >
            <Shuffle className="h-4 w-4" /> สุ่มใหม่
          </button>
        )}
      </div>

      <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1.5">
        {me?.generationId && (
          <Chip active={scope === 'mine'} mine onClick={() => onScope('mine')} count={myGenCount}>
            ● รุ่นของคุณ ({me.generationNumber})
          </Chip>
        )}
        <Chip active={scope === 'all'} onClick={() => onScope('all')} count={totalCount}>
          ทุกรุ่น
        </Chip>
        {gens
          .filter((g) => g.id !== me?.generationId)
          .map((g) => (
            <Chip key={g.id} active={scope === g.id} onClick={() => onScope(g.id)} count={g.count}>
              {g.label}
            </Chip>
          ))}
      </div>

      {list.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500">
          {query ? `ไม่พบรายชื่อที่ตรงกับ "${query}" ลองค้นหาด้วยคำอื่น` : 'ยังไม่มีผู้ได้รับการเสนอชื่อในรุ่นนี้'}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] sm:gap-3.5">
          {list.slice(0, shown).map((c) => {
            const state = voteButton(c, me, isOpen);
            const job = [c.position, c.company].filter(Boolean).join(' · ') || 'ศิษย์เก่า';
            return (
              <article
                key={c.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpen(c)}
                onKeyDown={(e) => e.key === 'Enter' && onOpen(c)}
                className={`relative flex cursor-pointer flex-col items-center rounded-[20px] border bg-white px-2.5 pb-2.5 pt-5 text-center transition duration-200 hover:-translate-y-1 hover:shadow-[0_14px_30px_-18px_rgba(76,29,149,.45)] sm:rounded-[22px] sm:px-3.5 sm:pb-3.5 ${
                  state.kind === 'voted' ? 'border-emerald-300 ring-[3px] ring-emerald-100' : 'border-slate-200/80'
                }`}
              >
                {c.generationLabel && (
                  <span
                    className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-bold sm:left-3 sm:top-3 ${
                      me?.generationId && c.generationId === me.generationId ? 'bg-violet-600 text-white' : 'bg-violet-50 text-violet-700'
                    }`}
                  >
                    {c.generationLabel}
                  </span>
                )}
                <CandidateAvatar
                  src={c.avatarUrl}
                  name={c.name}
                  className="mt-1 h-16 w-16 rounded-full text-2xl ring-4 ring-violet-50 sm:h-[72px] sm:w-[72px]"
                />
                <p className="mt-2.5 line-clamp-2 text-sm font-bold leading-snug text-slate-800 sm:text-[15px]">{c.name}</p>
                <p className="mt-0.5 line-clamp-2 min-h-[34px] text-xs text-slate-500 sm:text-[12.5px]">{job}</p>
                <div className="my-2 flex min-h-[27px] items-center justify-center gap-1 text-[13px] text-slate-500">
                  {state.kind === 'self' ? (
                    <span>คุณโหวตตัวเองไม่ได้นะ</span>
                  ) : c.votes ? (
                    <>
                      <Heart className="h-3.5 w-3.5 fill-pink-500 text-pink-500" />
                      <span className={`text-lg font-extrabold text-slate-800 ${bumpId === c.id ? 'animate-hof-bump' : ''}`}>{c.votes}</span>
                      <span>โหวต</span>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-100 to-amber-200 px-2.5 py-0.5 text-[11.5px] font-bold text-amber-800 sm:text-xs">
                      {isOpen ? (
                        <>
                          <Sparkles className="h-3.5 w-3.5" aria-hidden />
                          ยังไม่มีโหวต · เป็นคนแรกเลย!
                        </>
                      ) : (
                        'ยังไม่มีโหวต'
                      )}
                    </span>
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
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={onMore}
            className="cursor-pointer rounded-full border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-600 hover:border-violet-300 hover:text-violet-700"
          >
            ดูเพิ่มอีก {Math.min(GALLERY_PAGE, rest)} คน · เหลือ {rest} คน
          </button>
        </div>
      )}
    </section>
  );
});

function Chip({
  active,
  mine,
  count,
  onClick,
  children,
}: {
  active: boolean;
  mine?: boolean;
  count: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
        active
          ? mine
            ? 'border-violet-600 bg-violet-600 text-white'
            : 'border-slate-900 bg-slate-900 text-white'
          : mine
            ? 'border-violet-300 bg-white text-violet-700'
            : 'border-slate-200 bg-white text-slate-600 hover:border-violet-300'
      }`}
    >
      {children}
      <span className={`ml-1 font-medium ${active ? 'text-indigo-200' : 'text-slate-400'}`}>{count}</span>
    </button>
  );
}
