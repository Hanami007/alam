import ExcelJS from 'exceljs';
import { researchService, RESEARCH_PERIOD, VISIT_DEDUPE_MINUTES } from './research.service';

/**
 * ไฟล์ Excel ข้อมูลวิจัย (ไม่ระบุตัวตน) — 4 ชีต: คำอธิบาย · events · users · daily
 * ผู้ใช้ทุกคนเป็นรหัสสุ่มคงที่ ไม่มีชื่อ อีเมล วันเกิด หรือข้อความ
 */

/**
 * บทบาทแบบหยาบเท่านั้น — ไม่แยกอาจารย์/บุคลากร และไม่ใส่บทบาทที่สอง (เช่น "สมาชิก + อาจารย์")
 * เพราะแต่ละกลุ่มมีไม่กี่คน ใส่ร่วมกับรุ่น/วันสมัครแล้วชี้ตัวคนได้ (บัญชีอาจารย์ไม่มีรุ่นในไฟล์นี้ — research.service)
 */
const ROLE_LABEL: Record<string, string> = { alumni: 'สมาชิก', teacher: 'อาจารย์ / บุคลากร', admin: 'แอดมิน' };
const STATUS_LABEL: Record<string, string> = { alumni: 'ศิษย์เก่า', studying: 'นักศึกษาปัจจุบัน' };

/** รหัสอ้างอิงห้ามมี user id ดิบ — อวยพรวันเกิดเก็บเป็น "birthday:<ผู้รับ>:<วันที่>" ตัดผู้รับออก (มีในคอลัมน์ผู้รับแล้ว) */
function safeReference(ref: string | null): string {
  if (!ref) return '';
  if (ref.startsWith('birthday:')) return `birthday:${ref.split(':').slice(2).join(':')}`;
  return ref;
}

function styleHeader(ws: ExcelJS.Worksheet) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

export async function buildResearchWorkbook(from: string, to: string) {
  const { events, users, types, code } = await researchService.getExportRows(from, to);
  const typeOf = new Map(types.map((t) => [t.code, t]));
  const userOf = new Map(users.map((u) => [u.id, u]));

  // ตัวชี้วัดเบื้องต้นต่อคน (ช่วยตรวจไฟล์ — คำนวณจริงทำใน Python)
  const perUser = new Map<number, { events: number; days: Set<string>; partners: Set<number> }>();
  const stat = (id: number) => {
    if (!perUser.has(id)) perUser.set(id, { events: 0, days: new Set(), partners: new Set() });
    return perUser.get(id)!;
  };
  for (const e of events) {
    if (!e.actor_id) continue;
    const s = stat(e.actor_id);
    s.events++;
    s.days.add(e.day);
    if (e.recipient_id) {
      s.partners.add(e.recipient_id);
      stat(e.recipient_id).partners.add(e.actor_id);
    }
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'CSMJUConnect';
  wb.created = new Date();

  // ── คำอธิบาย ──
  const info = wb.addWorksheet('คำอธิบาย');
  info.columns = [{ width: 26 }, { width: 90 }];
  const lines: [string, string][] = [
    ['ข้อมูลการใช้งานเพื่อการวิจัย', 'CSMJUConnect — ข้อมูลไม่ระบุตัวตน'],
    ['ช่วงข้อมูลในไฟล์นี้', `${from} ถึง ${to} (เวลาประเทศไทย UTC+7)`],
    ['ช่วงเก็บข้อมูลของงานวิจัย', `${RESEARCH_PERIOD.start} ถึง ${RESEARCH_PERIOD.end}`],
    ['ส่งออกเมื่อ', new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })],
    ['จำนวนเหตุการณ์', String(events.length)],
    ['', ''],
    ['หมายเหตุ', 'ผู้ใช้ทุกคนเป็นรหัสสุ่มคงที่ (คนเดิมได้รหัสเดิมทุกครั้งที่ส่งออก) ไม่มีชื่อ อีเมล วันเกิด หรือข้อความ'],
    ['', 'เวลาทั้งหมดเป็นเวลาประเทศไทย'],
    ['', `เข้าใช้ระบบ: บันทึกทุกครั้งที่เปิดระบบ — เปิดซ้ำภายใน ${VISIT_DEDUPE_MINUTES} นาทีนับเป็นครั้งเดียว`],
    ['', 'ผู้รับว่าง = เหตุการณ์ที่ไม่มีผู้รับ (เช่น โพสต์ สุ่มสติกเกอร์) หรือทำกับตัวเอง (เช่น ตอบความคิดเห็นในโพสต์ตัวเอง)'],
    ['', 'บันทึกแบบเขียนเพิ่มอย่างเดียว — ยกเลิกถูกใจหรือลบภายหลัง เหตุการณ์เดิมยังอยู่'],
    ['', 'ผู้ใช้ที่ถูกลบบัญชี รหัสผู้กระทำ/ผู้รับจะว่าง'],
    ['', ''],
    ['ชีต events', 'หนึ่งแถว = หนึ่งเหตุการณ์ (ใคร ทำอะไร กับใคร เมื่อไร)'],
    ['ชีต users', 'ผู้ใช้ที่อนุมัติแล้วทุกคน (ตัวหารของอัตราการใช้กลไก) + ตัวชี้วัดเบื้องต้นในช่วงนี้'],
    ['ชีต daily', 'จำนวนเหตุการณ์ต่อวันแยกประเภท + จำนวนผู้ใช้ที่มีเหตุการณ์ในวันนั้น'],
    ['', ''],
    ['ประเภทเหตุการณ์', 'รหัส · มีผู้รับ · รางวัลทางสังคม'],
    ...types.map((t): [string, string] => [t.label, `${t.code} · ${t.hasRecipient ? 'มีผู้รับ' : 'ไม่มีผู้รับ'}${t.isSocialReward ? ' · รางวัลทางสังคม' : ''}`]),
  ];
  lines.forEach((l) => info.addRow(l));
  info.getRow(1).font = { bold: true, size: 14 };
  info.getColumn(1).font = { bold: true };

  // ── events ──
  const ev = wb.addWorksheet('events');
  ev.columns = [
    { header: 'event_id', key: 'id', width: 10 },
    { header: 'date', key: 'date', width: 12 },
    { header: 'time', key: 'time', width: 10 },
    { header: 'actor_code', key: 'actor', width: 12 },
    { header: 'actor_generation', key: 'actorGen', width: 9 },
    { header: 'actor_status', key: 'actorStatus', width: 16 },
    { header: 'event_type', key: 'type', width: 15 },
    { header: 'event_label', key: 'label', width: 22 },
    { header: 'is_social_reward', key: 'social', width: 9 },
    { header: 'recipient_code', key: 'recipient', width: 13 },
    { header: 'recipient_generation', key: 'recGen', width: 9 },
    { header: 'recipient_status', key: 'recStatus', width: 16 },
    { header: 'cross_generation', key: 'cross', width: 9 },
    { header: 'reference_id', key: 'ref', width: 22 },
  ];
  for (const e of events) {
    const a = e.actor_id ? userOf.get(e.actor_id) : undefined;
    const r = e.recipient_id ? userOf.get(e.recipient_id) : undefined;
    const t = typeOf.get(e.event_type);
    ev.addRow({
      id: Number(e.id),
      date: e.day,
      time: e.time,
      actor: code(e.actor_id),
      actorGen: a?.gen_number ?? '',
      actorStatus: a ? STATUS_LABEL[a.student_status] ?? a.student_status : '',
      type: e.event_type,
      label: t?.label ?? e.event_type,
      social: t?.isSocialReward ? 1 : 0,
      recipient: code(e.recipient_id),
      recGen: r?.gen_number ?? '',
      recStatus: r ? STATUS_LABEL[r.student_status] ?? r.student_status : '',
      cross: a?.gen_number != null && r?.gen_number != null ? (a.gen_number !== r.gen_number ? 1 : 0) : '',
      ref: safeReference(e.reference_id),
    });
  }
  styleHeader(ev);
  ev.autoFilter = { from: 'A1', to: 'N1' };

  // ── users ──
  const us = wb.addWorksheet('users');
  us.columns = [
    { header: 'user_code', key: 'code', width: 12 },
    { header: 'role', key: 'role', width: 18 },
    { header: 'student_status', key: 'status', width: 16 },
    { header: 'generation', key: 'gen', width: 10 },
    { header: 'registered_date', key: 'registered', width: 14 },
    { header: 'events_in_range', key: 'events', width: 14 },
    { header: 'active_days', key: 'days', width: 11 },
    { header: 'unique_partners', key: 'partners', width: 14 },
  ];
  for (const u of users) {
    const s = perUser.get(u.id);
    us.addRow({
      code: code(u.id),
      role: ROLE_LABEL[u.role] ?? u.role,
      status: STATUS_LABEL[u.student_status] ?? u.student_status,
      gen: u.gen_number ?? '',
      registered: u.registered,
      events: s?.events ?? 0,
      days: s?.days.size ?? 0,
      partners: s?.partners.size ?? 0,
    });
  }
  styleHeader(us);

  // ── daily ──
  const daily = await researchService.getDailyCounts(from, to);
  const dy = wb.addWorksheet('daily');
  dy.columns = [
    { header: 'date', key: 'date', width: 12 },
    { header: 'active_users', key: 'active', width: 12 },
    ...types.map((t) => ({ header: t.code, key: t.code, width: Math.max(10, t.code.length + 2) })),
  ];
  for (const d of daily) dy.addRow({ date: d.date, active: d.activeUsers, ...Object.fromEntries(types.map((t) => [t.code, d.counts[t.code] ?? 0])) });
  styleHeader(dy);

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  return { buffer, eventCount: events.length };
}
