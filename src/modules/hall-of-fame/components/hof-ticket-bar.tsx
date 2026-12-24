'use client';

import { Ticket } from 'lucide-react';
import { ticketsFor, TICKET_LABEL, type HofCandidate, type HofMe, type VoteCategory } from '../hof-vote';

/**
 * แถบ "สิทธิ์โหวตของคุณ" — ตั๋ว 2 ใบ (ในรุ่น/นอกรุ่น) ติดด้านบนจอตอนเลื่อน
 * ใช้ตั๋วแล้วพลิกเป็น "ใช้แล้ว" พร้อมชื่อคนที่โหวตให้ — ผู้ใช้ไม่ต้องอ่านกติกาก็รู้ว่าเหลือสิทธิ์อะไร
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
    // top-[64px]: ใต้แถบหัวบนมือถือ (app-shell) · lg:pr-20: เว้นที่ให้ปุ่มแจ้งเตือนที่ลอยมุมขวาบน
    <div className="sticky top-[64px] lg:top-3 z-20 flex items-center gap-3 rounded-[20px] border border-violet-100 bg-white/90 p-2.5 shadow-[0_6px_20px_-12px_rgba(76,29,149,.35)] backdrop-blur-xl sm:p-3 lg:pr-20">
      <div className="hidden shrink-0 sm:block">
        <p className="text-sm font-bold text-slate-800">สิทธิ์โหวตของคุณ</p>
        <p className="text-xs text-slate-500">{left ? `เหลือ ${left} จาก ${cats.length} ใบ` : 'ใช้ครบแล้ว ขอบคุณ'}</p>
      </div>
      <div className="flex min-w-0 flex-1 gap-2 sm:gap-2.5">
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
              className={`hof-ticket relative flex min-h-[52px] min-w-0 max-w-[320px] flex-1 items-stretch rounded-[14px] [--stub:38px] sm:min-h-[58px] sm:[--stub:52px] ${
                usedName
                  ? 'bg-slate-50 text-slate-700 ring-1 ring-inset ring-slate-200'
                  : cat === 'same_generation'
                    ? 'bg-gradient-to-r from-violet-600 to-indigo-500 text-white'
                    : 'bg-gradient-to-r from-pink-500 to-amber-500 text-white'
              } ${flipCategory === cat ? 'animate-hof-flip' : ''}`}
            >
              <div
                className={`flex w-[38px] shrink-0 items-center justify-center border-r-2 border-dashed sm:w-[52px] ${
                  usedName ? 'border-slate-300 opacity-60 grayscale' : 'border-white/55'
                }`}
                aria-hidden="true"
              >
                <Ticket className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden />
              </div>
              <div className={`min-w-0 flex-1 px-2 py-1.5 sm:px-3 sm:py-2 ${usedName ? 'sm:pr-[72px]' : ''}`}>
                <p className="truncate text-[12.5px] font-bold sm:text-[13.5px]">{title}</p>
                {/* คำแนะนำต้องอ่านครบบนจอแคบ — ให้ขึ้น 2 บรรทัดแทนการตัด "…" */}
                <p className="line-clamp-2 break-words text-[11px] leading-snug opacity-90 sm:text-xs">{sub}</p>
              </div>
              {usedName && (
                <span className="absolute right-2.5 top-1/2 hidden -translate-y-1/2 -rotate-[10deg] rounded-md border-2 border-emerald-500 bg-white px-1.5 text-[11px] font-extrabold text-emerald-600 sm:block">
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
