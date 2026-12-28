'use client';

import { ChevronDown, Sprout, Trophy } from 'lucide-react';
import { SelectMenu } from '@/components/ui/select-menu';
import { IconTile, SectionHeader, cardClass, cx } from '@/components/ui/primitives';
import { CandidateAvatar, MEDAL, MedalDisc, VoteActionButton } from './hof-parts';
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

const ORDER = ['order-2', 'order-1', 'order-3'];
const AVATAR = [
  'h-20 w-20 text-3xl sm:h-[104px] sm:w-[104px] sm:text-4xl xl:h-[124px] xl:w-[124px] xl:text-5xl',
  'h-[62px] w-[62px] text-2xl sm:h-[84px] sm:w-[84px] sm:text-3xl xl:h-[100px] xl:w-[100px] xl:text-4xl',
  'h-[62px] w-[62px] text-2xl sm:h-[84px] sm:w-[84px] sm:text-3xl xl:h-[100px] xl:w-[100px] xl:text-4xl',
];
/**
 * ความสูงขั้นโพเดียม 1 / 2 / 3 — ที่ 1 สูงกว่าเล็กน้อยและอยู่กลาง
 * พื้นขั้นเป็นพื้นเรียบ (surface-2) + สีเหรียญจางๆ ไล่ลง + แถบสีเหรียญหนา 3px ด้านบน · เลขอันดับสีตัวหนังสือปกติ
 */
const STEP = ['h-[76px] sm:h-24 xl:h-28', 'h-14 sm:h-[72px] xl:h-20', 'h-10 sm:h-14 xl:h-16'];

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
  /** ข้อมูลรอบโหวต (ชื่อรอบ · วันปิด · จำนวนผู้โหวต) — แสดงที่หัวการ์ดโพเดียม */
  roundInfo?: React.ReactNode;
}

/** ชิปเลือกอยู่ = ไล่สีแบรนด์ + แสงเรือง · ไม่ได้เลือก = ขอบบาง ข้อความรอง (ตามกติกาสถานะเลือกของระบบดีไซน์) */
const CHIP = 'min-h-9 cursor-pointer rounded-full px-3.5 text-sm font-medium transition-[background-color,box-shadow,color]';
const CHIP_ON = 'bg-brand text-on-primary shadow-glow-sm';
const CHIP_OFF = 'border border-line bg-surface text-fg-muted hover:bg-surface-2 hover:text-fg';

/**
 * ผู้นำตอนนี้ — เวทีโพเดียม 1–3 (สูงเต็มคอลัมน์ เท่าลิสต์ข้างๆ) + อันดับ 4–10
 * ดูได้ทั้งทุกรุ่น รุ่นของฉัน หรือรุ่นที่เลือก · นับเฉพาะคนที่มีโหวตแล้ว
 * หัวส่วนอยู่บนพื้นหน้า แล้วโพเดียมกับลิสต์เป็นการ์ดคู่กัน (ไม่ซ้อนการ์ดในการ์ด)
 * ส่วนที่กดดูโปรไฟล์เป็น <button> จริง (ปุ่มโหวตอยู่ข้างกัน ไม่ซ้อนปุ่มในปุ่ม)
 */
export function HofLeaderboard({ candidates, me, isOpen, gens, scope, onScope, onOpen, onVoteIntent, onSeeAll, busyId, popId, roundInfo }: Props) {
  const all = ranked(candidates, scope, me);
  const top = all.slice(0, 3);
  const rows = all.slice(3, 10);
  const name = scopeName(scope, me, gens);
  const zero = candidates.filter((c) => inScope(c, scope, me) && c.votes === 0 && c.userId !== me?.userId).length;
  const otherGens = gens.filter((g) => g.id !== me?.generationId);
  const pickedOther = typeof scope === 'number';

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <SectionHeader
            as="h2"
            icon={Trophy}
            tone="amber"
            title={
              <>
                ผู้นำตอนนี้ · {name}
                {scope === 'mine' && <span className="font-normal text-fg-muted"> (รุ่นของคุณ)</span>}
              </>
            }
          />
          <p className="mt-1 text-sm text-fg-muted sm:pl-[42px]">
            {isOpen ? 'อันดับ 1–10 จากคะแนนโหวตจริง · อัปเดตทันทีที่มีคนโหวต' : 'ผลโหวตล่าสุดของรอบนี้'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => onScope('all')} aria-pressed={scope === 'all'} className={cx(CHIP, scope === 'all' ? CHIP_ON : CHIP_OFF)}>
            ทุกรุ่น
          </button>
          {me?.generationId && (
            <button
              type="button"
              onClick={() => onScope('mine')}
              aria-pressed={scope === 'mine'}
              className={cx(CHIP, 'inline-flex items-center gap-1.5', scope === 'mine' ? CHIP_ON : CHIP_OFF)}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
              รุ่นของคุณ
            </button>
          )}
          {otherGens.length > 0 && (
            // ดรอปดาวน์ของเว็บ (รายการเข้าธีม ลอยเหนือแถวชิปที่เลื่อนแนวนอนได้) — ยังไม่เลือก = ชิปชื่อ "รุ่นอื่น"
            <SelectMenu
              aria-label="ดูอันดับในรุ่นอื่น"
              className="shrink-0"
              placeholder="รุ่นอื่น"
              placeholderMuted={false}
              menuMinWidth={150}
              value={pickedOther ? String(scope) : ''}
              onChange={(v) => v && onScope(Number(v))}
              options={otherGens.map((g) => ({ value: String(g.id), label: g.label }))}
              triggerClassName={cx(
                CHIP,
                'w-auto! gap-1.5! focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/15 [&>svg]:text-current',
                pickedOther ? cx(CHIP_ON, 'border border-transparent') : CHIP_OFF,
              )}
            />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        {/* ───── เวทีโพเดียม (เรียบ สุภาพ: สีเหรียญแค่วงรอบรูป + แผ่นเลขอันดับ + แถบบนขั้น) ───── */}
        <div className={cx(cardClass, 'flex min-w-0 flex-col justify-between gap-4 overflow-hidden px-2 pt-4 sm:px-5 sm:pt-5')}>
          {roundInfo && <div className="border-b border-line px-2 pb-3 sm:px-0">{roundInfo}</div>}
          {!top.length && (
            <div className="px-2 pt-2 text-center">
              <IconTile icon={Trophy} tone="amber" className="mx-auto" />
              <h3 className="mt-2 text-base font-semibold text-fg">
                {scope === 'all' ? 'ยังไม่มีใครได้โหวตในรอบนี้' : `${name} ยังไม่มีใครได้โหวต`}
              </h3>
              {isOpen && <p className="mt-1 text-sm text-fg-muted">โหวตแรกของคุณจะพาเขาขึ้นโพเดียมทันที</p>}
            </div>
          )}
          <div className="mx-auto grid w-full max-w-[600px] grid-cols-3 items-end gap-2 sm:gap-4">
            {[0, 1, 2].map((i) => {
              const c = top[i];
              const step = (
                <div
                  className={cx(
                    'relative flex w-full justify-center overflow-hidden rounded-t-control bg-surface-2 pt-2.5 text-xl font-bold tabular-nums sm:pt-3 sm:text-2xl',
                    STEP[i],
                    c ? 'text-fg' : 'text-fg-subtle'
                  )}
                  aria-hidden
                >
                  {c && <span className={cx('absolute inset-0 bg-linear-to-b to-transparent', MEDAL[i].tint)} />}
                  <span className={cx('absolute inset-x-0 top-0 h-[3px]', c ? MEDAL[i].bar : 'bg-line')} />
                  <span className="relative">{i + 1}</span>
                </div>
              );
              if (!c) {
                return (
                  <div key={`empty-${i}`} className={`flex min-w-0 flex-col items-center text-center ${ORDER[i]}`}>
                    <div className="flex w-full flex-col items-center pb-3 text-fg-muted">
                      <div
                        className={`mb-2 flex items-center justify-center rounded-full border-2 border-dashed border-control bg-surface text-fg-subtle sm:mb-2.5 ${AVATAR[i]}`}
                      >
                        ?
                      </div>
                      <p className="text-sm font-medium">ที่ว่างอยู่</p>
                      <p className="text-xs">ใครจะขึ้นมา?</p>
                    </div>
                    {step}
                  </div>
                );
              }
              const state = voteButton(c, me, isOpen);
              return (
                <div key={c.id} className={`flex min-w-0 flex-col items-center text-center ${ORDER[i]}`}>
                  <div className={`flex w-full min-w-0 flex-col items-center px-0.5 pb-3 ${popId === c.id ? 'animate-hof-pop' : ''}`}>
                    <button
                      type="button"
                      onClick={() => onOpen(c)}
                      aria-label={`ดูโปรไฟล์ ${c.name} (อันดับ ${i + 1})`}
                      className="group flex w-full min-w-0 cursor-pointer flex-col items-center rounded-control transition-transform duration-200 hover:-translate-y-0.5"
                    >
                      <span className="relative mb-2 sm:mb-2.5">
                        <CandidateAvatar
                          src={c.avatarUrl}
                          name={c.name}
                          className={`rounded-full shadow-card ring-2 ring-offset-2 ring-offset-surface ${MEDAL[i].ring} ${AVATAR[i]}`}
                        />
                        <MedalDisc
                          rank={(i + 1) as 1 | 2 | 3}
                          className="absolute -bottom-1 -right-1 h-7 w-7 text-sm sm:h-8 sm:w-8 sm:text-base"
                        />
                      </span>
                      <span className="line-clamp-2 text-sm font-semibold leading-snug text-fg group-hover:underline sm:text-base">{c.name}</span>
                      <span className="text-xs text-fg-muted sm:text-sm">{c.generationLabel}</span>
                    </button>
                    <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1 sm:gap-1.5">
                      <span className="inline-flex items-baseline font-bold tabular-nums">
                        <span className={`text-gradient ${i === 0 ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'}`}>{c.votes}</span>
                        <span className="ml-1 text-xs font-normal text-fg-muted">โหวต</span>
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
                  </div>
                  {step}
                </div>
              );
            })}
          </div>
        </div>

        {/* ───── อันดับ 4–10 ───── */}
        <div className={cx(cardClass, 'flex min-w-0 flex-col overflow-hidden')}>
          <div className="flex justify-between border-b border-line px-4 py-2.5 text-xs font-medium text-fg-muted">
            <span>อันดับ 4–10 · {name}</span>
            <span>คะแนน</span>
          </div>
          {rows.length ? (
            rows.map((c, i) => {
              const state = voteButton(c, me, isOpen);
              const mine = me?.votes[categoryOf(c, me)] === c.id;
              return (
                // ทั้งแถวกดดูโปรไฟล์ได้ (ปุ่มชื่อขยายพื้นที่กดเต็มแถวด้วย ::after) · ปุ่มโหวตอยู่ชั้นบน
                <div
                  key={c.id}
                  className={`relative flex items-center gap-3 border-b border-line px-4 py-2 transition-colors hover:bg-surface-2 ${
                    mine ? 'bg-success-soft' : ''
                  } ${popId === c.id ? 'animate-hof-row-flash' : ''}`}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold tabular-nums text-primary-soft-fg">
                    {i + 4}
                  </span>
                  <CandidateAvatar src={c.avatarUrl} name={c.name} className="h-10 w-10 shrink-0 rounded-full text-sm" />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onOpen(c)}
                      className="block w-full cursor-pointer text-left text-sm font-semibold text-fg after:absolute after:inset-0 hover:underline"
                    >
                      <span className="line-clamp-2">{c.name}</span>
                    </button>
                    <p className="text-xs text-fg-muted">{c.generationLabel}</p>
                  </div>
                  <span className="whitespace-nowrap text-base font-bold tabular-nums text-fg">
                    {c.votes} <span className="text-xs font-normal text-fg-muted">โหวต</span>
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
            <div className="flex flex-1 flex-col items-center justify-center gap-1 border-b border-line px-4 py-8 text-center text-sm text-fg-muted">
              <Sprout className="h-6 w-6 text-fg-subtle" aria-hidden />
              <span>
                {all.length ? 'ยังไม่มีใครถึงอันดับ 4–10' : 'ยังไม่มีอันดับ'}
                {isOpen ? ' — โหวตเพื่อดันคนที่คุณชื่นชมขึ้นมา' : ''}
              </span>
            </div>
          )}
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm text-fg-muted">
            <span>{zero ? `อีก ${zero} คนยังไม่มีโหวต` : 'ทุกคนมีโหวตแล้ว'}</span>
            <button type="button" onClick={onSeeAll} className="-my-2 inline-flex min-h-10 cursor-pointer items-center font-semibold text-link hover:underline">
              ดูทุกคนใน{name} →
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
