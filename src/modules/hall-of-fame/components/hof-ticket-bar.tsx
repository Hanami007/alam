'use client';

import { Ticket } from 'lucide-react';
import { ticketsFor, TICKET_LABEL, type HofCandidate, type HofMe, type VoteCategory } from '../hof-vote';

/**
 * แถบ "สิทธิ์โหวตของคุณ" — ตั๋ว 2 ใบ (ในรุ่น/นอกรุ่น) ติดด้านบนจอตอนเลื่อน
 * ใช้ตั๋วแล้วพลิกเป็น "ใช้แล้ว" พร้อมชื่อคนที่โหวตให้ — ผู้ใช้ไม่ต้องอ่านกติกาก็รู้ว่าเหลือสิทธิ์อะไร
 * ตั๋วที่ยังไม่ใช้ = พื้นไล่สีแบรนด์ (ตัวหนังสือขาวผ่านทุกจุด) · ใช้แล้ว = surface-2 + ตราปั๊ม "ใช้แล้ว" เอียงๆ
 * รอยปรุ (.hof-ticket ใน globals.css) ระบายด้วย --notch = สีพื้นของแถบ (surface) จึงกลืนกับพื้นทั้งโหมดสว่างและมืด
 */
export function HofTicketBar({
  me,
  candidates,
  flipCategory,
}: {
  me: HofMe;
  candidates: HofCandidate[];
  flipCategory?: VoteCategory;
}) {
  const cats = ticketsFor(me);
  const single = cats.length === 1;
  const left = cats.filter((c) => !me.votes[c]).length;

  return (
    // top-[64px]: ใต้แถบหัวบนมือถือ (app-shell)
    <div className="sticky top-[64px] z-20 flex items-center gap-3 rounded-card border border-line bg-surface p-2.5 shadow-card sm:p-3 lg:top-3">
      <div className="hidden shrink-0 pl-1 sm:block">
        <p className="text-sm font-semibold text-fg">สิทธิ์โหวตของคุณ</p>
        <p className="text-xs text-fg-muted">
          {left ? (
            <>
              เหลือ <b className="font-semibold text-fg">{left}</b> จาก {cats.length} ใบ
            </>
          ) : (
            'ใช้ครบแล้ว ขอบคุณ'
          )}
        </p>
      </div>
      <div className="flex min-w-0 flex-1 gap-2 sm:gap-3">
        {cats.map((cat) => {
          const usedId = me.votes[cat];
          const usedName = usedId ? candidates.find((c) => c.id === usedId)?.name ?? 'ผู้ได้รับการเสนอชื่อ' : null;
          const title =
            cat === 'same_generation'
              ? `${TICKET_LABEL.same_generation} ${me.generationNumber ?? ''}`.trim()
              : single
                ? 'ตั๋วโหวต'
                : TICKET_LABEL.other_generation;
          const sub = usedName
            ? `โหวตให้ ${usedName}`
            : cat === 'same_generation'
              ? 'เลือกเพื่อนร่วมรุ่น 1 คน'
              : single
                ? 'เลือกศิษย์เก่า 1 คน'
                : 'เลือกศิษย์เก่ารุ่นอื่น 1 คน';
          return (
            <div
              key={cat}
              className={`hof-ticket relative flex min-h-13 min-w-0 max-w-[340px] flex-1 items-stretch rounded-control [--notch:var(--surface)] [--stub:38px] sm:min-h-14 sm:[--stub:52px] ${
                usedName ? 'bg-surface-2 text-fg' : 'bg-brand text-on-primary'
              } ${flipCategory === cat ? 'animate-hof-flip' : ''}`}
            >
              <div
                className={`flex w-[38px] shrink-0 items-center justify-center border-r-2 border-dashed sm:w-[52px] ${
                  usedName ? 'border-control/60 text-fg-muted' : 'border-white/50'
                }`}
                aria-hidden="true"
              >
                <Ticket className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden />
              </div>
              <div className={`flex min-w-0 flex-1 items-center px-2.5 py-2 sm:px-3 ${usedName ? 'sm:pr-[76px]' : ''}`}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{title}</p>
                  {/* คำแนะนำต้องอ่านครบบนจอแคบ — ให้ขึ้นบรรทัดใหม่ ไม่ตัด "…" */}
                  <p className={`break-words text-xs ${usedName ? 'text-fg-muted' : ''}`}>{sub}</p>
                </div>
              </div>
              {/* ตราปั๊ม "ใช้แล้ว" เอียงๆ แบบตั๋วจริง (มือถือแคบ: ข้อความ "โหวตให้ …" บอกอยู่แล้ว) */}
              {usedName && (
                <span className="absolute right-2.5 top-1/2 hidden -translate-y-1/2 -rotate-[10deg] rounded-[6px] border-2 border-success bg-surface px-1.5 py-0.5 text-xs font-bold text-success-fg sm:block">
                  ใช้แล้ว
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
