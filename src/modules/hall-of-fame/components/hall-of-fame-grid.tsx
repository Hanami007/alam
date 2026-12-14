'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Award, CalendarClock, Crown, Hourglass, Sparkles, Sprout, Star, Users } from 'lucide-react';
import { notifyPointsUpdated } from '@/lib/events';
import { HofTicketBar } from './hof-ticket-bar';
import { HofLeaderboard } from './hof-leaderboard';
import { GALLERY_PAGE, HofGallery } from './hof-gallery';
import { CandidateProfileModal, ConfirmVoteModal, VoteDoneModal } from './hof-modals';
import { celebrateVote } from './hof-effects';
import {
  categoryOf,
  filterSort,
  generationsOf,
  inScope,
  ranked,
  shuffledOrder,
  ticketsFor,
  TICKET_LABEL,
  voteButton,
  type GenScope,
  type HofCampaignInfo,
  type HofCandidate,
  type HofMe,
  type SortMode,
  type VoteCategory,
} from '../hof-vote';

export interface HofPageData {
  candidates: HofCandidate[];
  campaign: HofCampaignInfo | null;
  me: HofMe | null;
  voterCount: number;
}

/**
 * หน้าโหวตศิษย์เก่าดีเด่น (Hall of Fame)
 *   ตั๋วโหวต 2 ใบ (ในรุ่น/นอกรุ่น) → ผู้นำตอนนี้ (โพเดียม 1–3 + อันดับ 4–10 เลือกดูทุกรุ่น/รุ่นของฉัน/รุ่นอื่นได้)
 *   → ผู้ได้รับการเสนอชื่อทั้งหมด (รวมคนที่ยังไม่มีโหวต เรียงสุ่มเป็นค่าเริ่มต้น)
 * กติกา/การบันทึกโหวตจริงอยู่ที่ hofDbService.voteCandidate — ฝั่งนี้แค่สะท้อนผลให้ผู้ใช้เห็นทันที
 */
export function HallOfFameGrid({ data }: { data: HofPageData }) {
  const isOpen = data.campaign?.status === 'open';
  const [candidates, setCandidates] = useState(data.candidates);
  const [me, setMe] = useState(data.me);
  const [voterCount, setVoterCount] = useState(data.voterCount);
  const gens = useMemo(() => generationsOf(candidates), [candidates]);

  const [lbScope, setLbScope] = useState<GenScope>('all');
  const [scope, setScope] = useState<GenScope>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortMode>('random');
  const [order, setOrder] = useState(() => shuffledOrder(data.candidates.map((c) => c.id)));
  const [shown, setShown] = useState(GALLERY_PAGE);

  const [profileId, setProfileId] = useState<number | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [fx, setFx] = useState<{ flipCategory?: VoteCategory; popId?: number }>({});
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaderboardRef = useRef<HTMLDivElement>(null);
  const galleryRef = useRef<HTMLElement>(null);

  const byId = (id: number | null) => (id == null ? undefined : candidates.find((c) => c.id === id));
  const list = useMemo(() => filterSort(candidates, { scope, query, sort, order }, me), [candidates, scope, query, sort, order, me]);
  const myGenCount = useMemo(() => candidates.filter((c) => inScope(c, 'mine', me)).length, [candidates, me]);

  // ฉลองหลัง DOM อัปเดตแล้ว (ปุ่มของคนที่เพิ่งโหวตอยู่ตำแหน่งใหม่)
  useEffect(() => {
    if (fx.popId) celebrateVote(fx.popId);
  }, [fx.popId]);
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  function showToast(text: string, tone: 'ok' | 'error') {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ text, tone });
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }

  function onVoteIntent(c: HofCandidate) {
    const state = voteButton(c, me, isOpen);
    if (state.kind === 'vote') {
      setConfirmId(c.id);
      return;
    }
    if (state.kind === 'used' && me) {
      const cat = categoryOf(c, me);
      const other = ticketsFor(me).find((t) => t !== cat);
      showToast(
        !other || me.votes[other]
          ? 'คุณใช้ตั๋วโหวตครบแล้วในรอบนี้'
          : `ใช้${TICKET_LABEL[cat]}ไปแล้ว — ตั๋วที่เหลือใช้โหวต${other === 'same_generation' ? `เพื่อนรุ่น ${me.generationNumber}` : 'ศิษย์เก่ารุ่นอื่น'}ได้`,
        'error'
      );
    }
  }

  async function doVote(id: number) {
    const c = byId(id);
    if (!c || busyId) return;
    setBusyId(id);
    const wasTop = ranked(candidates, lbScope, me).slice(0, 3).some((x) => x.id === id);
    try {
      const res = await fetch('/api/hof/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidateId: id }),
      });
      const body = await res.json().catch(() => null);
      setConfirmId(null);
      if (!body?.success) {
        showToast(body?.error || 'โหวตไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', 'error');
        return;
      }
      const cat: VoteCategory = body.voteCategory ?? categoryOf(c, me);
      const nextCandidates = candidates.map((x) => (x.id === id ? { ...x, votes: x.votes + 1 } : x));
      const nextMe = me ? { ...me, votes: { ...me.votes, [cat]: id } } : me;
      if (me && !me.votes.same_generation && !me.votes.other_generation) setVoterCount((n) => n + 1);
      setCandidates(nextCandidates);
      setMe(nextMe);
      setProfileId(null);
      setFx({ flipCategory: cat, popId: id });
      setTimeout(() => setFx({}), 1500);
      notifyPointsUpdated(body.pointsAwarded || 10);

      const nowTop = ranked(nextCandidates, lbScope, nextMe).slice(0, 3).some((x) => x.id === id);
      showToast(`โหวตให้ ${c.name} แล้ว · +${body.pointsAwarded ?? 10} แต้ม${!wasTop && nowTop ? ' · ขึ้นโพเดียมแล้ว!' : ''}`, 'ok');
      if (nextMe && ticketsFor(nextMe).every((t) => nextMe.votes[t])) setTimeout(() => setDoneOpen(true), 1100);
    } catch {
      setConfirmId(null);
      showToast('โหวตไม่สำเร็จ กรุณาลองใหม่อีกครั้ง', 'error');
    } finally {
      setBusyId(null);
    }
  }

  function seeAllInScope() {
    setScope(lbScope);
    setSort('score');
    setQuery('');
    setShown(GALLERY_PAGE);
    galleryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const profile = byId(profileId);
  const confirming = byId(confirmId);

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-2 py-2 sm:space-y-6 sm:px-4 lg:group-data-[sidebar=collapsed]/shell:max-w-[1600px]">
      <HofHero campaign={data.campaign} isOpen={isOpen} voterCount={voterCount} />

      {candidates.length === 0 ? (
        <div className="rounded-[32px] border border-slate-100 bg-white p-12 text-center shadow-xs sm:p-16">
          <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-3xl bg-violet-50 text-violet-500">
            <CalendarClock className="h-8 w-8" />
          </div>
          <h3 className="text-lg font-black text-slate-800 sm:text-xl">
            {isOpen ? 'ยังไม่มีผู้ได้รับการเสนอชื่อในรอบนี้' : 'ยังไม่เปิดโหวตในขณะนี้'}
          </h3>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
            {isOpen
              ? 'ศิษย์เก่าที่ได้รับอนุมัติแล้วจะขึ้นเป็นผู้ได้รับการเสนอชื่อที่หน้านี้โดยอัตโนมัติ'
              : 'รอแอดมินประกาศเปิดโหวตศิษย์เก่าดีเด่นก่อนนะครับ เมื่อเปิดโหวตแล้วรายชื่อผู้ได้รับการเสนอชื่อจะขึ้นแสดงที่หน้านี้ทันที'}
          </p>
        </div>
      ) : (
        <>
          {!isOpen && (
            <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-200/70 text-slate-500">
                <CalendarClock className="h-4.5 w-4.5" />
              </div>
              <p className="text-xs font-bold text-slate-600 sm:text-sm">ขณะนี้ปิดรับโหวตแล้ว — รายชื่อด้านล่างคือผลการโหวตล่าสุด</p>
            </div>
          )}

          {isOpen && me && <HofTicketBar me={me} candidates={candidates} flipCategory={fx.flipCategory} />}

          <div ref={leaderboardRef} className="scroll-mt-28">
            <HofLeaderboard
              candidates={candidates}
              me={me}
              isOpen={isOpen}
              gens={gens}
              scope={lbScope}
              onScope={setLbScope}
              onOpen={(c) => setProfileId(c.id)}
              onVoteIntent={onVoteIntent}
              onSeeAll={seeAllInScope}
              busyId={busyId}
              popId={fx.popId}
            />
          </div>

          <HofGallery
            ref={galleryRef}
            list={list}
            totalCount={candidates.length}
            me={me}
            isOpen={isOpen}
            gens={gens}
            myGenCount={myGenCount}
            scope={scope}
            onScope={(s) => {
              setScope(s);
              setShown(GALLERY_PAGE);
            }}
            query={query}
            onQuery={(q) => {
              setQuery(q);
              setShown(GALLERY_PAGE);
            }}
            sort={sort}
            onSort={setSort}
            onShuffle={() => {
              setOrder(shuffledOrder(candidates.map((c) => c.id)));
              showToast('สุ่มลำดับใหม่แล้ว', 'ok');
            }}
            shown={shown}
            onMore={() => setShown((n) => n + GALLERY_PAGE)}
            onOpen={(c) => setProfileId(c.id)}
            onVoteIntent={onVoteIntent}
            busyId={busyId}
            bumpId={fx.popId}
          />
        </>
      )}

      {profile && !confirming && (
        <CandidateProfileModal
          candidate={profile}
          me={me}
          isOpen={isOpen}
          busy={busyId === profile.id}
          onClose={() => setProfileId(null)}
          onVoteIntent={() => onVoteIntent(profile)}
        />
      )}
      {confirming && (
        <ConfirmVoteModal
          candidate={confirming}
          me={me}
          busy={busyId === confirming.id}
          onCancel={() => setConfirmId(null)}
          onConfirm={() => doVote(confirming.id)}
        />
      )}
      {doneOpen && me && (
        <VoteDoneModal
          me={me}
          candidates={candidates}
          periodEnd={data.campaign?.periodEnd ?? null}
          onClose={() => setDoneOpen(false)}
          onShowLeaders={() => {
            setDoneOpen(false);
            leaderboardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`animate-fade-in fixed bottom-20 left-1/2 z-[60] max-w-[calc(100vw-32px)] -translate-x-1/2 rounded-full px-5 py-2.5 text-center text-sm font-semibold shadow-hero lg:bottom-6 ${
            toast.tone === 'ok' ? 'bg-slate-900 text-white' : 'border border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

function HofHero({ campaign, isOpen, voterCount }: { campaign: HofCampaignInfo | null; isOpen: boolean; voterCount: number }) {
  // เวลาตอนเปิดหน้า (คงที่ทั้งรอบ render) — ใช้นับวันที่เหลือก่อนปิดโหวต
  const [now] = useState(() => Date.now());
  const end = campaign?.periodEnd ? new Date(`${campaign.periodEnd}T23:59:59`) : null;
  const daysLeft = end ? Math.ceil((end.getTime() - now) / 86_400_000) : null;
  const endText = end?.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <div className="relative overflow-hidden rounded-[28px] border border-pink-200/60 bg-gradient-to-br from-violet-100 via-pink-50 to-amber-100 p-5 shadow-sm sm:rounded-[32px] sm:p-8">
      <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-rose-200/40 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-12 left-1/4 h-48 w-48 rounded-full bg-violet-200/40 blur-2xl" />
      <div className="pointer-events-none absolute left-0 top-0 h-40 w-40 rounded-full bg-amber-200/30 blur-2xl" />
      <div className="absolute right-8 top-5 hidden animate-pulse text-pink-300 sm:block">
        <Sparkles className="h-6 w-6" />
      </div>
      <div className="absolute bottom-5 left-1/3 hidden text-amber-300/80 sm:block">
        <Star className="h-4 w-4 fill-amber-200" />
      </div>

      <div className="relative z-10 max-w-3xl space-y-2">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-violet-200/70 bg-white/80 px-3.5 py-1 text-xs font-bold text-violet-700 shadow-2xs backdrop-blur-sm">
          <Crown className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
          <span>ทำเนียบเกียรติยศ • CS แม่โจ้</span>
        </div>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-black leading-tight tracking-tight text-slate-800 sm:text-3xl md:text-4xl">
          <span>ศิษย์เก่าดีเด่น</span>
          <span className="bg-gradient-to-r from-violet-600 via-pink-500 to-amber-500 bg-clip-text font-extrabold text-transparent">Hall of Fame</span>
        </h1>
        <p className="text-xs font-medium leading-relaxed text-slate-600 sm:text-sm">
          ร่วมส่งกำลังใจและโหวตสนับสนุนศิษย์เก่าคนเก่ง ผู้สร้างแรงบันดาลใจและคุณประโยชน์แก่สังคม
        </p>
        {campaign && (
          <div className="flex flex-wrap gap-2 pt-2">
            <HeroPill>
              <Award className="h-3.5 w-3.5" aria-hidden />
              {campaign.title}
            </HeroPill>
            {isOpen && endText && daysLeft !== null && daysLeft >= 0 && (
              <HeroPill>
                <Hourglass className="h-3.5 w-3.5" aria-hidden />
                ปิดโหวต{daysLeft > 0 ? <> อีก <b className="text-violet-600">{daysLeft} วัน</b></> : <b className="text-rose-600"> วันนี้</b>} · {endText}
              </HeroPill>
            )}
            {isOpen && (
              <HeroPill>
                {voterCount ? (
                  <>
                    <Users className="h-3.5 w-3.5" aria-hidden />
                    ร่วมโหวตแล้ว <b className="text-violet-600">{voterCount}</b> คน
                  </>
                ) : (
                  <>
                    <Sprout className="h-3.5 w-3.5" aria-hidden />
                    เพิ่งเปิดรอบ · ยังไม่มีผู้โหวต
                  </>
                )}
              </HeroPill>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function HeroPill({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-white/80 bg-white/85 px-3 py-1 text-xs font-semibold text-slate-600 shadow-2xs">
      {children}
    </span>
  );
}
