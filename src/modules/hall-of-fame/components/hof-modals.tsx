'use client';

import { useEffect } from 'react';
import { Award, Briefcase, Building2, CircleCheck, Heart, MapPin, Ticket, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { CandidateAvatar, VoteActionButton } from './hof-parts';
import { categoryOf, ticketsFor, TICKET_LABEL, voteButton, type HofCandidate, type HofMe, type VoteCategory } from '../hof-vote';

function Backdrop({ onClose, children, label }: { onClose: () => void; children: React.ReactNode; label: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={label}
          onClick={(e) => e.stopPropagation()}
          className="animate-fade-in relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[28px] border border-slate-100 bg-white p-6 shadow-2xl sm:p-7"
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

function MiniTicket({ cat, me, sub }: { cat: VoteCategory; me: HofMe | null; sub: string }) {
  return (
    <div
      className={`hof-ticket relative mx-auto flex min-h-[56px] max-w-[300px] items-stretch rounded-[14px] text-left text-white [--stub:48px] ${
        cat === 'same_generation' ? 'bg-gradient-to-r from-violet-600 to-indigo-500' : 'bg-gradient-to-r from-pink-500 to-amber-500'
      }`}
    >
      <div className="flex w-12 shrink-0 items-center justify-center border-r-2 border-dashed border-white/55" aria-hidden="true">
        <Ticket className="h-5 w-5" aria-hidden />
      </div>
      <div className="min-w-0 px-3 py-2">
        <p className="text-[13.5px] font-bold">{ticketTitle(cat, me)}</p>
        <p className="text-xs opacity-90">{sub}</p>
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
  const cat = categoryOf(candidate, me);
  return (
    <Backdrop onClose={onCancel} label="ยืนยันการโหวต">
      <div className="text-center">
        <Ticket className="mx-auto h-10 w-10 text-violet-500" strokeWidth={1.5} aria-hidden />
        <h3 className="mt-2 text-xl font-black text-slate-800">ใช้ตั๋วโหวตใบนี้?</h3>
        <div className="mt-4">
          <MiniTicket cat={cat} me={me} sub="ใช้ได้ 1 ครั้งต่อรอบ" />
        </div>
        <div className="mt-4 flex items-center justify-center gap-3 text-left">
          <CandidateAvatar src={candidate.avatarUrl} name={candidate.name} className="h-14 w-14 shrink-0 rounded-full text-xl ring-4 ring-violet-50" />
          <div className="min-w-0">
            <p className="font-bold text-slate-800">{candidate.name}</p>
            <p className="text-xs text-slate-500">
              {[candidate.generationLabel, candidate.position].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        <p className="mt-4 text-xs text-slate-500">โหวตแล้วเปลี่ยนใจไม่ได้ · คุณจะได้ +10 แต้มสะสม</p>
        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="h-11 flex-1 cursor-pointer rounded-full border border-slate-200 bg-white text-sm font-bold text-slate-600 hover:bg-slate-50"
          >
            ยังก่อน
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-violet-600 to-pink-500 text-sm font-bold text-white shadow-[0_6px_16px_-8px_rgba(236,72,153,.7)] disabled:opacity-70"
          >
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
  const state = voteButton(candidate, me, isOpen);
  return (
    <Backdrop onClose={onClose} label={`โปรไฟล์ ${candidate.name}`}>
      <button
        type="button"
        onClick={onClose}
        aria-label="ปิด"
        className="absolute right-4 top-4 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
      >
        <X className="h-4 w-4" />
      </button>
      <div className="space-y-4">
        <div className="space-y-3 text-center">
          <CandidateAvatar
            src={candidate.avatarUrl}
            name={candidate.name}
            className="mx-auto h-32 w-32 rounded-3xl text-4xl shadow-md ring-4 ring-indigo-100"
          />
          <div>
            {candidate.generationLabel && (
              <span className="mb-1.5 inline-block rounded-full border border-indigo-100 bg-indigo-50 px-3 py-0.5 text-xs font-extrabold text-indigo-700">
                {candidate.generationLabel}
              </span>
            )}
            <h2 className="text-xl font-bold text-slate-900">{candidate.name}</h2>
            {candidate.studentId && <p className="mt-0.5 font-mono text-xs text-slate-500">รหัส: {candidate.studentId}</p>}
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-4 text-left">
          <InfoRow icon={<Briefcase className="h-4 w-4" />} tone="bg-indigo-100 text-indigo-600" label="ตำแหน่งงาน" value={candidate.position || 'ไม่ได้ระบุ'} />
          <InfoRow
            icon={<Building2 className="h-4 w-4" />}
            tone="bg-purple-100 text-purple-600"
            label="สถานที่ทำงาน / องค์กร"
            value={candidate.company || 'ไม่ได้ระบุ'}
          />
          {candidate.employmentType && (
            <InfoRow icon={<MapPin className="h-4 w-4" />} tone="bg-emerald-100 text-emerald-600" label="ประเภทสายงาน" value={candidate.employmentType} />
          )}
        </div>

        {candidate.achievement && (
          <div className="rounded-2xl border border-violet-200/60 bg-violet-50/80 p-4 text-left">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-violet-700">
              <Award className="h-3.5 w-3.5" />
              ผลงานและคุณประโยชน์
            </p>
            <p className="text-sm leading-relaxed text-slate-700">{candidate.achievement}</p>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="shrink-0 text-left">
            <span className="text-[11px] font-medium text-slate-400">คะแนนโหวตปัจจุบัน</span>
            <p className="text-lg font-black text-violet-600">
              {candidate.votes} <span className="text-xs font-normal text-slate-400">โหวต</span>
            </p>
          </div>
          <div className="w-44">
            <VoteActionButton
              candidateId={candidate.id}
              candidateName={candidate.name}
              {...state}
              busy={busy}
              onClick={onVoteIntent}
              className="h-11"
            />
          </div>
        </div>
      </div>
    </Backdrop>
  );
}

function InfoRow({ icon, tone, label, value }: { icon: React.ReactNode; tone: string; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${tone}`}>{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{label}</p>
        <p className="break-words text-sm font-bold text-slate-800">{value}</p>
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
  const cats = ticketsFor(me);
  return (
    <Backdrop onClose={onClose} label="โหวตครบแล้ว">
      <div className="text-center">
        <CircleCheck className="mx-auto h-12 w-12 text-emerald-500" strokeWidth={1.5} aria-hidden />
        <h3 className="mt-2 text-xl font-black text-slate-800">โหวตครบ {cats.length} สิทธิ์แล้ว!</h3>
        <p className="mt-1 text-sm text-slate-600">
          ขอบคุณที่ร่วมส่งกำลังใจให้ศิษย์เก่า · ได้ <b className="text-violet-600">+{cats.length * 10} แต้ม</b>
        </p>
        <div className="mt-4 space-y-2">
          {cats.map((cat) => {
            const c = candidates.find((x) => x.id === me.votes[cat]);
            if (!c) return null;
            return (
              <div key={cat} className="flex items-center gap-3 rounded-2xl border border-slate-200/80 px-3 py-2 text-left">
                <CandidateAvatar src={c.avatarUrl} name={c.name} className="h-10 w-10 shrink-0 rounded-full text-sm" />
                <div className="min-w-0">
                  <p className="text-[11.5px] text-slate-500">{ticketTitle(cat, me)}</p>
                  <p className="truncate text-sm font-bold text-slate-800">
                    {c.name}
                    {c.generationLabel ? ` · ${c.generationLabel}` : ''}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
        {periodEnd && (
          <p className="mt-4 text-xs text-slate-500">
            ปิดโหวต {new Date(`${periodEnd}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })} —
            กลับมาลุ้นผลกันนะ
          </p>
        )}
        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-11 flex-1 cursor-pointer rounded-full border border-slate-200 bg-white text-sm font-bold text-slate-600 hover:bg-slate-50"
          >
            ปิด
          </button>
          <button
            type="button"
            onClick={onShowLeaders}
            className="h-11 flex-1 cursor-pointer rounded-full bg-gradient-to-r from-violet-600 to-pink-500 text-sm font-bold text-white"
          >
            ดูผู้นำตอนนี้
          </button>
        </div>
      </div>
    </Backdrop>
  );
}
