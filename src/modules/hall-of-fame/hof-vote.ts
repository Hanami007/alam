/**
 * กติกาและข้อมูลฝั่งหน้าเว็บของหน้าโหวต Hall of Fame (ฟังก์ชันล้วน — ไม่แตะ DOM/เครือข่าย)
 *
 * ผู้โหวตมี "ตั๋ว" 2 ใบต่อรอบ: ในรุ่นตัวเอง 1 ใบ + นอกรุ่น 1 ใบ (ไม่มีรุ่น เช่น อาจารย์ = นอกรุ่นใบเดียว)
 * การแบ่งหมวดต้องตรงกับ hofDbService.voteCandidate ฝั่งเซิร์ฟเวอร์เสมอ
 */

export type VoteCategory = 'same_generation' | 'other_generation';

export interface HofCandidate {
  id: number;
  userId: number;
  name: string;
  studentId?: string | null;
  avatarUrl?: string | null;
  position?: string | null;
  company?: string | null;
  employmentType?: string | null;
  generationId?: number | null;
  generationNumber?: number | null;
  generationLabel?: string | null;
  achievement?: string | null;
  votes: number;
}

export interface HofMe {
  userId: number;
  generationId: number | null;
  generationNumber: number | null;
  /** candidate id ที่ใช้ตั๋วแต่ละใบไปแล้ว (null = ยังไม่ใช้) */
  votes: Record<VoteCategory, number | null>;
}

export interface HofCampaignInfo {
  id: number;
  title: string;
  status: 'open' | 'closed';
  /** วันสุดท้ายของรอบ YYYY-MM-DD */
  periodEnd: string | null;
}

/** ขอบเขตอันดับ/ตัวกรอง: ทุกรุ่น · รุ่นของฉัน · id รุ่น (ms_generations.id) */
export type GenScope = 'all' | 'mine' | number;
export type SortMode = 'random' | 'score' | 'name' | 'gen';

/** แถวผู้ถูกเสนอชื่อจาก GET /api/hof (HofCandidateRecord ใน hof.service.ts) */
export interface HofCandidateApiRow {
  id: number;
  userId: number;
  name?: string | null;
  studentId?: string | null;
  avatarUrl?: string | null;
  position?: string | null;
  company?: string | null;
  employmentType?: string | null;
  generation?: string | null;
  generationOptionId?: number | null;
  generationNumber?: number | null;
  achievement?: string | null;
  hofPoints?: number | null;
}

/** แปลงแถวจาก GET /api/hof เป็นรูปที่หน้าเว็บใช้ */
export function toHofCandidate(r: HofCandidateApiRow): HofCandidate {
  return {
    id: r.id,
    userId: r.userId,
    name: r.name ?? '',
    studentId: r.studentId ?? null,
    avatarUrl: r.avatarUrl ?? null,
    position: r.position ?? null,
    company: r.company ?? null,
    employmentType: r.employmentType ?? null,
    generationId: r.generationOptionId ?? null,
    generationNumber: r.generationNumber ?? null,
    generationLabel: r.generation ?? null,
    achievement: r.achievement ?? null,
    votes: typeof r.hofPoints === 'number' ? r.hofPoints : 0,
  };
}

export const TICKET_LABEL: Record<VoteCategory, string> = {
  same_generation: 'ตั๋วในรุ่น',
  other_generation: 'ตั๋วนอกรุ่น',
};

export function categoryOf(c: HofCandidate, me: HofMe | null): VoteCategory {
  return me?.generationId && c.generationId && me.generationId === c.generationId ? 'same_generation' : 'other_generation';
}

export function ticketsFor(me: HofMe | null): VoteCategory[] {
  return me?.generationId ? ['same_generation', 'other_generation'] : ['other_generation'];
}

export function inScope(c: HofCandidate, scope: GenScope, me: HofMe | null): boolean {
  if (scope === 'all') return true;
  if (scope === 'mine') return !!me?.generationId && c.generationId === me.generationId;
  return c.generationId === scope;
}

const byName = (a: HofCandidate, b: HofCandidate) => a.name.localeCompare(b.name, 'th');

/** อันดับ = เฉพาะคนที่มีโหวตแล้ว เรียงคะแนนมาก→น้อย คะแนนเท่ากันเรียงตามชื่อ */
export function ranked(list: HofCandidate[], scope: GenScope, me: HofMe | null): HofCandidate[] {
  return list.filter((c) => c.votes > 0 && inScope(c, scope, me)).sort((a, b) => b.votes - a.votes || byName(a, b));
}

export type VoteButtonKind = 'vote' | 'voted' | 'used' | 'self' | 'closed';

export function voteButton(c: HofCandidate, me: HofMe | null, isOpen: boolean): { kind: VoteButtonKind; label: string } {
  if (!isOpen) return { kind: 'closed', label: 'ปิดโหวตแล้ว' };
  if (me && c.userId === me.userId) return { kind: 'self', label: 'นี่คือคุณ 😊' };
  // เช็กทั้ง 2 ใบ — ถ้ารุ่นของใครเปลี่ยนหลังโหวต หมวดที่คำนวณตอนนี้อาจไม่ตรงกับที่บันทึกไว้
  if (me && (me.votes.same_generation === c.id || me.votes.other_generation === c.id)) {
    return { kind: 'voted', label: '✓ คุณโหวตแล้ว' };
  }
  const cat = categoryOf(c, me);
  if (me?.votes[cat]) {
    return { kind: 'used', label: cat === 'same_generation' ? 'ใช้ตั๋วในรุ่นไปแล้ว' : 'ใช้ตั๋วนอกรุ่นไปแล้ว' };
  }
  return { kind: 'vote', label: '♥ โหวต' };
}

/** ลำดับสุ่มต่อผู้เข้าชม (คงที่จนกด "สุ่มใหม่") — คนคะแนนเท่ากันจะได้ไม่ขึ้นก่อนเสมอตามลำดับในฐานข้อมูล */
export function shuffledOrder(ids: number[], rand: () => number = Math.random): Map<number, number> {
  const a = [...ids];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return new Map(a.map((id, i) => [id, i]));
}

export function filterSort(
  list: HofCandidate[],
  opts: { scope: GenScope; query: string; sort: SortMode; order: Map<number, number> },
  me: HofMe | null
): HofCandidate[] {
  const q = opts.query.trim().toLowerCase();
  const pos = (c: HofCandidate) => opts.order.get(c.id) ?? 0;
  const out = list.filter(
    (c) =>
      inScope(c, opts.scope, me) &&
      (!q ||
        [c.name, c.position, c.company, c.generationLabel, c.studentId].some((v) => v?.toLowerCase().includes(q)))
  );
  const cmp: Record<SortMode, (a: HofCandidate, b: HofCandidate) => number> = {
    random: (a, b) => pos(a) - pos(b),
    score: (a, b) => b.votes - a.votes || pos(a) - pos(b),
    name: byName,
    gen: (a, b) => (b.generationNumber ?? -1) - (a.generationNumber ?? -1) || byName(a, b),
  };
  return out.sort(cmp[opts.sort]);
}

export interface GenerationOption {
  id: number;
  number: number | null;
  label: string;
  count: number;
}

/** รุ่นที่มีผู้ถูกเสนอชื่อ (สำหรับชิป/ตัวเลือก) เรียงรุ่นใหม่→เก่า */
export function generationsOf(list: HofCandidate[]): GenerationOption[] {
  const map = new Map<number, GenerationOption>();
  for (const c of list) {
    if (!c.generationId) continue;
    const g = map.get(c.generationId);
    if (g) g.count++;
    else map.set(c.generationId, { id: c.generationId, number: c.generationNumber ?? null, label: c.generationLabel || `รุ่น ${c.generationNumber ?? ''}`, count: 1 });
  }
  return [...map.values()].sort((a, b) => (b.number ?? -1) - (a.number ?? -1));
}
