'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Award, CalendarClock, CheckCircle2, Hourglass, Sprout, Users } from 'lucide-react';
import { notifyPointsUpdated } from '@/lib/events';
import { IconTile, PageHeader, cardClass, cx } from '@/components/ui/primitives';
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
  const [order] = useState(() => shuffledOrder(data.candidates.map((c) => c.id)));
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
    <div className="mx-auto max-w-6xl space-y-6 px-2 py-2 sm:px-4 lg:group-data-[sidebar=collapsed]/shell:max-w-[1600px]">
      {/* h1 สำหรับโปรแกรมอ่านหน้าจอ (ไม่มีแถวหัวหน้าที่มองเห็น) — ชื่อรอบ/วันปิด/จำนวนผู้โหวต อยู่ในหัวการ์ดโพเดียม */}
      <PageHeader title="ศิษย์เก่าดีเด่น" />

      {candidates.length === 0 ? (
        <div className={cx(cardClass, 'p-10 text-center sm:p-12')}>
          {data.campaign && (
            <RoundInfo campaign={data.campaign} isOpen={isOpen} voterCount={voterCount} className="mb-6 justify-center text-center" />
          )}
          <IconTile icon={CalendarClock} tone="amber" size="lg" className="mb-4" />
          <h3 className="text-lg font-bold text-fg">
            {isOpen ? 'ยังไม่มีผู้ได้รับการเสนอชื่อในรอบนี้' : 'ยังไม่เปิดโหวตในขณะนี้'}
          </h3>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-fg-muted">
            {isOpen
              ? 'ศิษย์เก่าที่ได้รับอนุมัติแล้วจะขึ้นเป็นผู้ได้รับการเสนอชื่อที่หน้านี้โดยอัตโนมัติ'
              : 'รอแอดมินประกาศเปิดโหวตศิษย์เก่าดีเด่นก่อนนะครับ เมื่อเปิดโหวตแล้วรายชื่อผู้ได้รับการเสนอชื่อจะขึ้นแสดงที่หน้านี้ทันที'}
          </p>
        </div>
      ) : (
        <>
          {!isOpen && (
            <p className="flex items-start gap-2 rounded-card bg-primary-soft px-4 py-3 text-sm text-primary-soft-fg">
              <CalendarClock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              ขณะนี้ปิดรับโหวตแล้ว — รายชื่อด้านล่างคือผลการโหวตล่าสุด
            </p>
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
              roundInfo={data.campaign ? <RoundInfo campaign={data.campaign} isOpen={isOpen} voterCount={voterCount} /> : null}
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
          className="animate-fade-in fixed bottom-20 left-1/2 z-[60] flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-start gap-2 rounded-card border border-line bg-surface px-4 py-3 text-sm font-medium text-fg shadow-pop lg:bottom-6"
        >
          {toast.tone === 'ok' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-fg" aria-hidden />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-fg" aria-hidden />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}

/**
 * ข้อมูลรอบโหวต (ชื่อรอบ · วันปิดโหวต · จำนวนผู้โหวต) — บรรทัดเงียบๆ ในหัวการ์ดโพเดียม (เดิมเป็นชิปใต้หัวหน้า)
 * แสดงผลอย่างเดียว ไม่ใช่ปุ่ม
 */
function RoundInfo({
  campaign,
  isOpen,
  voterCount,
  className,
}: {
  campaign: HofCampaignInfo;
  isOpen: boolean;
  voterCount: number;
  className?: string;
}) {
  // เวลาตอนเปิดหน้า (คงที่ทั้งรอบ render) — ใช้นับวันที่เหลือก่อนปิดโหวต
  const [now] = useState(() => Date.now());
  const end = campaign.periodEnd ? new Date(`${campaign.periodEnd}T23:59:59`) : null;
  const daysLeft = end ? Math.ceil((end.getTime() - now) / 86_400_000) : null;
  const endText = end?.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <div className={cx('flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-fg-muted', className)}>
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <Award className="h-4 w-4 shrink-0 text-warning-fg" aria-hidden />
        <span className="font-semibold text-fg">{campaign.title}</span>
      </span>
      {isOpen && endText && daysLeft !== null && daysLeft >= 0 && (
        <span className="inline-flex items-center gap-1.5">
          <Hourglass className="h-4 w-4 shrink-0" aria-hidden />
          <span>
            ปิดโหวต
            {daysLeft > 0 ? (
              <>
                {' '}อีก <b className="font-semibold text-fg">{daysLeft} วัน</b>
              </>
            ) : (
              <b className="font-semibold text-warning-fg"> วันนี้</b>
            )}{' '}
            · {endText}
          </span>
        </span>
      )}
      {isOpen && (
        <span className="inline-flex items-center gap-1.5">
          {voterCount ? (
            <>
              <Users className="h-4 w-4 shrink-0" aria-hidden />
              <span>
                ร่วมโหวตแล้ว <b className="font-semibold text-fg">{voterCount}</b> คน
              </span>
            </>
          ) : (
            <>
              <Sprout className="h-4 w-4 shrink-0" aria-hidden />
              เพิ่งเปิดรอบ · ยังไม่มีผู้โหวต
            </>
          )}
        </span>
      )}
    </div>
  );
}
