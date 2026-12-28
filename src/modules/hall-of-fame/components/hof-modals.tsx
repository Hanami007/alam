'use client';

import { useEffect, useId } from 'react';
import { Award, Briefcase, Building2, CircleCheck, Heart, MapPin, Ticket, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { Badge, IconTile, buttonClass, type TileTone } from '@/components/ui/primitives';
import { CandidateAvatar, VoteActionButton } from './hof-parts';
import { categoryOf, ticketsFor, TICKET_LABEL, voteButton, type HofCandidate, type HofMe, type VoteCategory } from '../hof-vote';

function Backdrop({ onClose, children, labelledBy }: { onClose: () => void; children: React.ReactNode; labelledBy: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={labelledBy}
          onClick={(e) => e.stopPropagation()}
          className="animate-fade-in relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-pop"
        >
          {children}
        </div>
      </div>
    </ModalPortal>
  );
}

function ticketTitle(cat: VoteCategory, me: HofMe | null) {
  if (cat === 'same_generation') return `${TICKET_LABEL.same_generation} ${me?.generationNumber ?? ''}`.trim();
  return ticketsFor(me).length === 1 ? 'ตั๋วโหวต' : TICKET_LABEL.other_generation;
}

/** ตั๋วใบเล็กในกล่องยืนยัน — หน้าตาเดียวกับตั๋วในแถบสิทธิ์โหวต (รอยปรุใช้สีพื้นของกล่อง = surface) */
function MiniTicket({ cat, me, sub }: { cat: VoteCategory; me: HofMe | null; sub: string }) {
  return (
    <div className="hof-ticket relative flex min-h-14 max-w-[300px] items-stretch rounded-control bg-brand text-left text-on-primary [--notch:var(--surface)] [--stub:48px]">
      <div className="flex w-12 shrink-0 items-center justify-center border-r-2 border-dashed border-white/50" aria-hidden="true">
        <Ticket className="h-5 w-5" aria-hidden />
      </div>
      <div className="min-w-0 px-3 py-2">
        <p className="text-sm font-semibold">{ticketTitle(cat, me)}</p>
        <p className="text-xs">{sub}</p>
      </div>
    </div>
  );
}

/** ยืนยันก่อนใช้ตั๋ว — มีแค่ 2 สิทธิ์ต่อรอบและโหวตแล้วแก้ไม่ได้ กันกดพลาด */
export function ConfirmVoteModal({
  candidate,
  me,
  busy,
  onCancel,
  onConfirm,
}: {
  candidate: HofCandidate;
  me: HofMe | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const cat = categoryOf(candidate, me);
  return (
    <Backdrop onClose={onCancel} labelledBy={titleId}>
      <h3 id={titleId} className="text-lg font-bold text-fg">
        ใช้ตั๋วโหวตใบนี้?
      </h3>
      <div className="mt-4">
        <MiniTicket cat={cat} me={me} sub="ใช้ได้ 1 ครั้งต่อรอบ" />
      </div>
      <div className="mt-4 flex items-center gap-3">
        <CandidateAvatar src={candidate.avatarUrl} name={candidate.name} className="h-14 w-14 shrink-0 rounded-full text-xl ring-4 ring-primary-soft" />
        <div className="min-w-0">
          <p className="font-semibold text-fg">{candidate.name}</p>
          <p className="text-sm text-fg-muted">{[candidate.generationLabel, candidate.position].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <p className="mt-4 text-sm text-fg-muted">
        โหวตแล้วเปลี่ยนใจไม่ได้ · คุณจะได้ <b className="font-semibold text-fg">+10 แต้มสะสม</b>
      </p>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={buttonClass('secondary', 'md')}>
          ยังก่อน
        </button>
        <button type="button" onClick={onConfirm} disabled={busy} className={buttonClass('primary', 'md')}>
          {busy ? (
            'กำลังโหวต...'
          ) : (
            <>
              <Heart className="h-4 w-4 fill-current" aria-hidden />
              โหวตเลย
            </>
          )}
        </button>
      </div>
    </Backdrop>
  );
}

/** โปรไฟล์ผู้ถูกเสนอชื่อ (หน้าตาแบบหนังสือรุ่น) พร้อมปุ่มโหวต */
export function CandidateProfileModal({
  candidate,
  me,
  isOpen,
  busy,
  onClose,
  onVoteIntent,
}: {
  candidate: HofCandidate;
  me: HofMe | null;
  isOpen: boolean;
  busy: boolean;
  onClose: () => void;
  onVoteIntent: () => void;
}) {
  const titleId = useId();
  const state = voteButton(candidate, me, isOpen);
  return (
    <Backdrop onClose={onClose} labelledBy={titleId}>
      {/* แถบออโรร่าด้านบน (ตกแต่งล้วน ไม่มีตัวหนังสือทับ) — รูปโปรไฟล์ซ้อนขอบแถบ */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-vivid opacity-90" aria-hidden />
      <button
        type="button"
        onClick={onClose}
        aria-label="ปิด"
        className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-surface/85 text-fg transition-colors hover:bg-surface"
      >
        <X className="h-5 w-5" aria-hidden />
      </button>
      <div className="relative space-y-5">
        <div className="space-y-3 pt-6 text-center">
          <CandidateAvatar
            src={candidate.avatarUrl}
            name={candidate.name}
            className="mx-auto h-28 w-28 rounded-full text-4xl shadow-card ring-4 ring-surface"
          />
          <div>
            {candidate.generationLabel && (
              <Badge tone="primary" className="mb-1.5 font-semibold">
                {candidate.generationLabel}
              </Badge>
            )}
            <h2 id={titleId} className="text-xl font-bold text-fg">
              {candidate.name}
            </h2>
            {candidate.studentId && <p className="mt-0.5 text-sm tabular-nums text-fg-muted">รหัส: {candidate.studentId}</p>}
          </div>
        </div>

        <div className="space-y-3">
          <InfoRow icon={Briefcase} tone="blue" label="ตำแหน่งงาน" value={candidate.position || 'ไม่ได้ระบุ'} />
          <InfoRow icon={Building2} tone="cyan" label="สถานที่ทำงาน / องค์กร" value={candidate.company || 'ไม่ได้ระบุ'} />
          {candidate.employmentType && <InfoRow icon={MapPin} tone="emerald" label="ประเภทสายงาน" value={candidate.employmentType} />}
        </div>

        {candidate.achievement && (
          <div className="rounded-control bg-surface-2 p-4">
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-warning-fg">
              <Award className="h-3.5 w-3.5" aria-hidden />
              ผลงานและคุณประโยชน์
            </p>
            <p className="text-sm leading-relaxed text-fg">{candidate.achievement}</p>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
          <div className="shrink-0">
            <span className="text-xs text-fg-muted">คะแนนโหวตปัจจุบัน</span>
            <p className="flex items-baseline gap-1 font-bold tabular-nums">
              <span className="text-2xl text-gradient">{candidate.votes}</span>
              <span className="text-xs font-normal text-fg-muted">โหวต</span>
            </p>
          </div>
          <div className="w-44">
            <VoteActionButton candidateId={candidate.id} candidateName={candidate.name} {...state} busy={busy} onClick={onVoteIntent} />
          </div>
        </div>
      </div>
    </Backdrop>
  );
}

function InfoRow({
  icon,
  tone,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  tone: TileTone;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <IconTile icon={icon} tone={tone} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-fg-muted">{label}</p>
        <p className="break-words text-sm font-medium text-fg">{value}</p>
      </div>
    </div>
  );
}

/** ใช้ตั๋วครบแล้ว — สรุปว่าโหวตให้ใคร ชวนกลับมาดูผล */
export function VoteDoneModal({
  me,
  candidates,
  periodEnd,
  onClose,
  onShowLeaders,
}: {
  me: HofMe;
  candidates: HofCandidate[];
  periodEnd: string | null;
  onClose: () => void;
  onShowLeaders: () => void;
}) {
  const titleId = useId();
  const cats = ticketsFor(me);
  return (
    <Backdrop onClose={onClose} labelledBy={titleId}>
      <div className="flex items-start gap-3">
        <IconTile icon={CircleCheck} tone="emerald" size="md" />
        <div className="min-w-0">
          <h3 id={titleId} className="text-lg font-bold text-fg">
            โหวตครบ {cats.length} สิทธิ์แล้ว!
          </h3>
          <p className="mt-1 text-sm text-fg-muted">
            ขอบคุณที่ร่วมส่งกำลังใจให้ศิษย์เก่า · ได้ <b className="font-semibold text-fg">+{cats.length * 10} แต้ม</b>
          </p>
        </div>
      </div>
      <div className="mt-4 space-y-2">
        {cats.map((cat) => {
          const c = candidates.find((x) => x.id === me.votes[cat]);
          if (!c) return null;
          return (
            <div key={cat} className="flex items-center gap-3 rounded-control bg-surface-2 px-3 py-2">
              <CandidateAvatar src={c.avatarUrl} name={c.name} className="h-10 w-10 shrink-0 rounded-full text-sm" />
              <div className="min-w-0">
                <p className="text-xs text-fg-muted">{ticketTitle(cat, me)}</p>
                <p className="text-sm font-medium text-fg">
                  {c.name}
                  {c.generationLabel ? ` · ${c.generationLabel}` : ''}
                </p>
              </div>
            </div>
          );
        })}
      </div>
      {periodEnd && (
        <p className="mt-4 text-sm text-fg-muted">
          ปิดโหวต {new Date(`${periodEnd}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })} —
          กลับมาลุ้นผลกันนะ
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={buttonClass('secondary', 'md')}>
          ปิด
        </button>
        <button type="button" onClick={onShowLeaders} className={buttonClass('primary', 'md')}>
          ดูผู้นำตอนนี้
        </button>
      </div>
    </Backdrop>
  );
}
