'use client';

import { Crown, Medal, Sparkles, Trophy } from 'lucide-react';
import { CandidateAvatar, VoteActionButton } from './hof-parts';
import {
  categoryOf,
  inScope,
  ranked,
  voteButton,
  type GenerationOption,
  type GenScope,
  type HofCandidate,
  type HofMe,
} from '../hof-vote';

/** สีไอคอนเหรียญ ทอง / เงิน / ทองแดง */
const MEDAL_TINT = ['text-amber-500', 'text-slate-400', 'text-orange-700'];
const RING = ['#fbbf24', '#cbd5e1', '#fdba74'];
const ORDER = ['order-2', 'order-1', 'order-3'];
const AVATAR = [
  'h-20 w-20 text-3xl sm:h-[104px] sm:w-[104px] sm:text-4xl xl:h-[124px] xl:w-[124px] xl:text-5xl',
  'h-[62px] w-[62px] text-2xl sm:h-[84px] sm:w-[84px] sm:text-3xl xl:h-[100px] xl:w-[100px] xl:text-4xl',
  'h-[62px] w-[62px] text-2xl sm:h-[84px] sm:w-[84px] sm:text-3xl xl:h-[100px] xl:w-[100px] xl:text-4xl',
];
const STEP = [
  'h-[92px] sm:h-[120px] xl:h-[150px] bg-gradient-to-b from-amber-300 to-amber-500',
  'h-[68px] sm:h-[88px] xl:h-[110px] bg-gradient-to-b from-slate-200 to-slate-400',
  'h-[50px] sm:h-16 xl:h-20 bg-gradient-to-b from-orange-200 to-orange-400',
];

export function scopeName(scope: GenScope, me: HofMe | null, gens: GenerationOption[]) {
  if (scope === 'all') return 'ทุกรุ่น';
  if (scope === 'mine') return `รุ่น ${me?.generationNumber ?? ''}`.trim();
  return gens.find((g) => g.id === scope)?.label ?? 'รุ่นที่เลือก';
}

interface Props {
  candidates: HofCandidate[];
  me: HofMe | null;
  isOpen: boolean;
  gens: GenerationOption[];
  scope: GenScope;
  onScope: (s: GenScope) => void;
  onOpen: (c: HofCandidate) => void;
  onVoteIntent: (c: HofCandidate) => void;
  onSeeAll: () => void;
  busyId: number | null;
  popId?: number;
}

/**
 * ผู้นำตอนนี้ — เวทีโพเดียม 1–3 (สูงเต็มคอลัมน์ เท่าลิสต์ข้างๆ) + อันดับ 4–10
 * ดูได้ทั้งทุกรุ่น รุ่นของฉัน หรือรุ่นที่เลือก · นับเฉพาะคนที่มีโหวตแล้ว
 */
export function HofLeaderboard({ candidates, me, isOpen, gens, scope, onScope, onOpen, onVoteIntent, onSeeAll, busyId, popId }: Props) {
  const all = ranked(candidates, scope, me);
  const top = all.slice(0, 3);
  const rows = all.slice(3, 10);
  const name = scopeName(scope, me, gens);
  const zero = candidates.filter((c) => inScope(c, scope, me) && c.votes === 0 && c.userId !== me?.userId).length;
  const otherGens = gens.filter((g) => g.id !== me?.generationId);

  return (
    <section className="rounded-[28px] border border-slate-200/70 bg-white p-4 shadow-xs sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-1.5 text-lg font-black text-slate-800 sm:text-xl">
            <Trophy className="h-5 w-5 shrink-0 text-amber-500" aria-hidden />
            <span>
              ผู้นำตอนนี้ · {name}
              {scope === 'mine' && <span className="text-violet-600"> (รุ่นของคุณ)</span>}
            </span>
          </h2>
          <p className="text-xs text-slate-500 sm:text-[13px]">
            {isOpen ? 'อันดับ 1–10 จากคะแนนโหวตจริง · อัปเดตทันทีที่มีคนโหวต' : 'ผลโหวตล่าสุดของรอบนี้'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <ScopeChip active={scope === 'all'} onClick={() => onScope('all')}>
            ทุกรุ่น
          </ScopeChip>
          {me?.generationId && (
            <ScopeChip active={scope === 'mine'} mine onClick={() => onScope('mine')}>
              ● รุ่นของคุณ
            </ScopeChip>
          )}
          {otherGens.length > 0 && (
            <select
              aria-label="ดูอันดับในรุ่นอื่น"
              value={typeof scope === 'number' ? String(scope) : ''}
              onChange={(e) => e.target.value && onScope(Number(e.target.value))}
              className={`h-9 lg:h-[33px] cursor-pointer rounded-full border px-3 text-[13px] lg:text-[12.5px] font-semibold ${
                typeof scope === 'number' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              {/* ไม่ใส่ ▾ ในข้อความ — select มีลูกศรของตัวเองอยู่แล้ว (เคยขึ้นลูกศรซ้อน 2 อัน) */}
              <option value="">รุ่นอื่น</option>
              {otherGens.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] xl:gap-5">
        {/* เวทีโพเดียม */}
        <div className="flex min-w-0">
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 overflow-hidden rounded-3xl border border-violet-100 bg-[radial-gradient(120%_60%_at_50%_100%,#fdf2f8_0%,rgba(253,242,248,0)_65%),linear-gradient(180deg,#faf5ff_0%,#fff_60%)] px-2 pt-3 sm:px-4 sm:pt-4">
            {top.length ? (
              <div className="text-center">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-white px-3 py-1 text-xs font-bold text-amber-700">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden />
                  TOP 3 · {name}
                </span>
              </div>
            ) : (
              <div className="px-2 pt-2 text-center">
                <Trophy className="mx-auto h-10 w-10 text-slate-300" strokeWidth={1.5} aria-hidden />
                <h3 className="mt-1 text-base font-bold text-slate-700 sm:text-lg">
                  {scope === 'all' ? 'ยังไม่มีใครได้โหวตในรอบนี้' : `${name} ยังไม่มีใครได้โหวต`}
                </h3>
                {isOpen && <p className="text-[13px] text-slate-500">โหวตแรกของคุณจะพาเขาขึ้นโพเดียมทันที</p>}
              </div>
            )}
            <div className="mx-auto grid w-full max-w-[640px] grid-cols-3 items-end gap-1.5 sm:gap-3">
              {[0, 1, 2].map((i) => {
                const c = top[i];
                const step = (
                  <div
                    className={`flex w-full justify-center rounded-t-[14px] pt-1.5 text-2xl font-extrabold text-white/95 [text-shadow:0_2px_6px_rgba(0,0,0,.15)] sm:pt-2.5 sm:text-4xl ${STEP[i]} ${c ? '' : 'opacity-30'}`}
                  >
                    {i + 1}
                  </div>
                );
                if (!c) {
                  return (
                    <div key={`empty-${i}`} className={`flex min-w-0 flex-col items-center text-center ${ORDER[i]}`}>
                      <div className="flex w-full flex-col items-center pb-2.5 text-slate-400 sm:pb-3">
                        {i === 0 && (
                          <Crown className="-mb-1 h-5.5 w-5.5 fill-amber-400 text-amber-500 opacity-30 sm:h-7.5 sm:w-7.5" aria-hidden />
                        )}
                        <div
                          className={`my-2 flex items-center justify-center rounded-full border-2 border-dashed border-violet-200 bg-white text-violet-300 sm:my-2.5 ${AVATAR[i]}`}
                        >
                          ?
                        </div>
                        <p className="text-[12.5px] font-bold sm:text-sm">ที่ว่างอยู่</p>
                        <p className="text-[11.5px] sm:text-xs">ใครจะขึ้นมา?</p>
                      </div>
                      {step}
                    </div>
                  );
                }
                const state = voteButton(c, me, isOpen);
                return (
                  <div key={c.id} className={`flex min-w-0 flex-col items-center text-center ${ORDER[i]}`}>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpen(c)}
                      onKeyDown={(e) => e.key === 'Enter' && onOpen(c)}
                      className={`flex w-full min-w-0 cursor-pointer flex-col items-center px-0.5 pb-2.5 transition-transform hover:-translate-y-1 sm:pb-3 ${
                        popId === c.id ? 'animate-hof-pop' : ''
                      }`}
                    >
                      {i === 0 && (
                        <Crown
                          className="-mb-1 h-5.5 w-5.5 fill-amber-400 text-amber-500 drop-shadow-[0_2px_4px_rgba(245,158,11,.4)] sm:h-7.5 sm:w-7.5"
                          aria-hidden="true"
                        />
                      )}
                      <div className="relative my-2 sm:my-2.5">
                        <CandidateAvatar
                          src={c.avatarUrl}
                          name={c.name}
                          className={`rounded-full ${AVATAR[i]}`}
                          style={{ boxShadow: `0 0 0 4px #fff, 0 0 0 7px ${RING[i]}, 0 14px 26px -12px rgba(76,29,149,.5)` }}
                        />
                        <span
                          className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-xs sm:h-8 sm:w-8"
                          role="img"
                          aria-label={`อันดับ ${i + 1}`}
                        >
                          <Medal className={`h-4 w-4 sm:h-5 sm:w-5 ${MEDAL_TINT[i]}`} aria-hidden />
                        </span>
                      </div>
                      <p className="line-clamp-2 text-[12.5px] font-bold leading-snug text-slate-800 sm:text-[15px]">{c.name}</p>
                      <p className="text-[11.5px] text-slate-500 sm:text-[12.5px]">{c.generationLabel}</p>
                      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1 sm:gap-1.5">
                        <span className={`font-extrabold text-violet-600 ${i === 0 ? 'text-lg sm:text-2xl' : 'text-base sm:text-xl'}`}>
                          {c.votes}
                          <span className="ml-0.5 text-xs font-medium text-slate-500">โหวต</span>
                        </span>
                        <VoteActionButton
                          variant="icon"
                          candidateId={c.id}
                          candidateName={c.name}
                          {...state}
                          busy={busyId === c.id}
                          onClick={() => onVoteIntent(c)}
                          className="h-8 w-8 sm:h-9 sm:w-9"
                        />
                      </div>
                    </div>
                    {step}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* อันดับ 4–10 */}
        <div className="flex min-w-0">
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white">
            <div className="flex justify-between border-b border-slate-200/70 bg-violet-50/40 px-3.5 py-2.5 text-xs font-bold text-slate-500">
              <span>อันดับ 4–10 · {name}</span>
              <span>คะแนน</span>
            </div>
            {rows.length ? (
              rows.map((c, i) => {
                const state = voteButton(c, me, isOpen);
                const mine = me?.votes[categoryOf(c, me)] === c.id;
                return (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpen(c)}
                    onKeyDown={(e) => e.key === 'Enter' && onOpen(c)}
                    className={`flex cursor-pointer items-center gap-2.5 border-b border-slate-100 px-3 py-2 transition-colors hover:bg-violet-50/60 ${
                      mine ? 'bg-emerald-50' : ''
                    } ${popId === c.id ? 'animate-hof-row-flash' : ''}`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-extrabold text-slate-600">
                      {i + 4}
                    </span>
                    <CandidateAvatar src={c.avatarUrl} name={c.name} className="h-10 w-10 shrink-0 rounded-full text-sm ring-2 ring-violet-100" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-800">{c.name}</p>
                      <p className="text-xs text-slate-500">{c.generationLabel}</p>
                    </div>
                    <span className="whitespace-nowrap text-[15px] font-extrabold text-slate-800">
                      {c.votes} <span className="text-[11px] font-medium text-slate-500">โหวต</span>
                    </span>
                    <VoteActionButton
                      variant="icon"
                      candidateId={c.id}
                      candidateName={c.name}
                      {...state}
                      busy={busyId === c.id}
                      onClick={() => onVoteIntent(c)}
                    />
                  </div>
                );
              })
            ) : (
              <div className="flex flex-1 items-center justify-center border-b border-slate-100 px-4 py-6 text-center text-[13px] text-slate-500">
                {all.length ? 'ยังไม่มีใครถึงอันดับ 4–10' : 'ยังไม่มีอันดับ'}
                {isOpen ? ' — โหวตเพื่อดันคนที่คุณชื่นชมขึ้นมา' : ''}
              </div>
            )}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-slate-500">
              <span>{zero ? `อีก ${zero} คนยังไม่มีโหวต` : 'ทุกคนมีโหวตแล้ว'}</span>
              <button type="button" onClick={onSeeAll} className="-my-2.5 inline-flex min-h-[36px] cursor-pointer items-center px-1 font-bold text-violet-700 hover:underline">
                ดูทุกคนใน{name} →
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ScopeChip({ active, mine, onClick, children }: { active: boolean; mine?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`h-9 lg:h-[33px] cursor-pointer rounded-full border px-3 text-[12.5px] font-semibold transition-colors ${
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
    </button>
  );
}
