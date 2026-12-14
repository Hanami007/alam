import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import type { AdminStats, CountItem } from './stats.service';

/**
 * รายงานสถิติระบบเป็น Excel (ปุ่ม "ดาวน์โหลด Excel" ในแท็บสถิติระบบ — GET /api/admin/stats/export)
 *
 * แผ่นงาน: สรุปภาพรวม · สมาชิก · สมัครรายเดือน (มีกราฟแท่ง) · กิจกรรม · แต้มสะสม · ดูแลเนื้อหา · ข้อมูลดิบ
 * ฟอนต์ Tahoma ทั้งไฟล์ · ปิดเส้นตาราง · พิมพ์พอดีความกว้าง 1 หน้า
 * คอลัมน์ % และแถวรวมเป็นสูตร Excel (=SUM, =C7/$C$10) — ตัวหารของ % คุณสมบัติ/ผู้ใช้ active = สมาชิกอนุมัติแล้ว
 *
 * อ่านอย่างเดียวจาก AdminStats — ไม่แตะระบบบันทึกเหตุการณ์หรือตารางแต้ม (ช่วงเก็บข้อมูลวิจัย 15 ธ.ค. 2569 – 13 ม.ค. 2570)
 */

export interface StatsExportOptions {
  /** แผ่นแต้มสะสม/ข้อมูลดิบ แสดงรหัสผู้ใช้แทนชื่อจริง */
  hideNames?: boolean;
  /** user id → รหัสผู้ใช้ (รหัสเดียวกับไฟล์ข้อมูลวิจัย) — ใช้เมื่อ hideNames */
  codeFor?: (userId: number) => string;
}

const FONT = 'Tahoma';
const C = {
  head: 'FF1B1E23',
  title: 'FF1F5FBF',
  zebra: 'FFF3F4F6',
  total: 'FFDCE6F5',
  warnFill: 'FFFCE6D4',
  warnText: 'FF8A4A0F',
  social: 'FFFFF2CC',
  line: 'FFD9DCE1',
  muted: 'FF6B7280',
  white: 'FFFFFFFF',
  ink: 'FF1B1E23',
};
const NUM = '#,##0';
const PCT = '0.0%';
const fill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const font = (o: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({ name: FONT, size: 10, color: { argb: C.ink }, ...o });
const thin = { style: 'thin' as const, color: { argb: C.line } };

type Val = string | number | null | { formula: string; result: number };
const formula = (f: string, result: number): Val => ({ formula: f, result: Number.isFinite(result) ? result : 0 });
const ratio = (a: number, b: number) => (b ? a / b : 0);

export const ENGAGEMENT_LABELS: Record<keyof AdminStats['engagement'], string> = {
  publishedPosts: 'โพสต์ที่เผยแพร่ (รวมโพล)',
  comments: 'ความคิดเห็น',
  postReactions: 'ถูกใจโพสต์',
  commentReactions: 'ถูกใจความคิดเห็น',
  pollVotes: 'โหวตโพล',
  yearbookStars: 'ดาวหนังสือรุ่น (ให้ดาวคำคม)',
  hofVotesCurrentCampaign: 'โหวตศิษย์เก่าดีเด่น (รอบปัจจุบัน)',
  photos: 'รูป NAS ที่มีการแท็ก',
  postsLast30Days: 'โพสต์ใหม่ใน 30 วัน',
  commentsLast30Days: 'ความคิดเห็นใหม่ใน 30 วัน',
};

/** กิจกรรมสะสม → เหตุการณ์ในงานวิจัย (social = รางวัลทางสังคม) */
const RESEARCH_MAP: Partial<Record<keyof AdminStats['engagement'], { event: string; social?: boolean }>> = {
  publishedPosts: { event: 'โพสต์ (post)' },
  comments: { event: 'ความคิดเห็น (comment)' },
  postReactions: { event: 'ถูกใจ (like)' },
  commentReactions: { event: 'ถูกใจ (like)' },
  pollVotes: { event: 'โหวตโพล (poll_vote)' },
  yearbookStars: { event: 'ให้ดาว (give_star) · รางวัลทางสังคม', social: true },
  hofVotesCurrentCampaign: { event: 'ลงคะแนนศิษย์เก่าดีเด่น (hof_vote) · นับเฉพาะรอบปัจจุบัน' },
  photos: { event: '— ไม่ใช่เหตุการณ์ในงานวิจัย' },
  postsLast30Days: { event: 'โพสต์ (post)' },
  commentsLast30Days: { event: 'ความคิดเห็น (comment)' },
};

/** เหตุการณ์ในงานวิจัยที่รายงานนี้ไม่ได้นับ — ดูได้จากไฟล์ข้อมูลวิจัย */
const EVENTS_NOT_IN_REPORT: { label: string; social?: boolean }[] = [
  { label: 'เข้าใช้ระบบ (visit)' },
  { label: 'อวยพรวันเกิด (birthday_wish)' },
  { label: 'ปลดล็อกคลังภาพ (unlock_gallery)' },
  { label: 'ตั้งฉายา (create_title)', social: true },
  { label: 'เห็นด้วยฉายา (agree_title)', social: true },
  { label: 'สุ่มสติกเกอร์ (draw_sticker)', social: true },
  { label: 'ส่งสติกเกอร์ (send_sticker)', social: true },
];

function thaiMonthShort(yyyyMm: string) {
  const [y, m] = yyyyMm.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  const month = new Intl.DateTimeFormat('th-TH', { month: 'short' }).format(d);
  const year = new Intl.DateTimeFormat('th-TH', { year: 'numeric' }).format(d).replace(/\D/g, '');
  return `${month} ${year}`;
}

// ─── ตัวช่วยวางตาราง ─────────────────────────────────────────────────────────

interface TableSpec {
  title: string;
  headers: string[];
  /** จำนวนแถวข้อมูล */
  count: number;
  /** ค่าของแถว i — ctx.r = เลขแถวใน Excel, ctx.total = เลขแถวรวม (null ถ้าไม่มี) */
  row: (i: number, ctx: { r: number; first: number; last: number; total: number | null }) => Val[];
  total?: (ctx: { r: number; first: number; last: number }) => Val[];
  formats?: (string | undefined)[];
  highlight?: (i: number) => boolean;
  note?: string;
  empty?: string;
}

class SheetWriter {
  r = 1;
  constructor(public ws: ExcelJS.Worksheet) {}

  heading(title: string, sub: string) {
    const t = this.ws.getRow(2);
    t.getCell(2).value = title;
    t.getCell(2).font = font({ bold: true, size: 16 });
    t.height = 28;
    const s = this.ws.getRow(3);
    s.getCell(2).value = sub;
    s.getCell(2).font = font({ size: 9, color: { argb: C.muted } });
    this.r = 5;
  }

  /** วางตารางที่แถวปัจจุบัน คืนเลขแถวข้อมูลแรก/สุดท้าย/แถวรวม */
  table(spec: TableSpec) {
    const ws = this.ws;
    const cols = spec.headers.length;
    const title = ws.getRow(this.r++);
    title.getCell(2).value = spec.title;
    title.getCell(2).font = font({ bold: true, size: 12, color: { argb: C.title } });
    title.height = 20;

    const head = ws.getRow(this.r++);
    spec.headers.forEach((h, i) => {
      const cell = head.getCell(2 + i);
      cell.value = h;
      cell.font = font({ bold: true, color: { argb: C.white } });
      cell.fill = fill(C.head);
      cell.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center', indent: i === 0 ? 1 : 0, wrapText: true };
    });
    head.height = 20;

    const count = spec.count || (spec.empty ? 1 : 0);
    const first = this.r;
    const last = first + count - 1;
    const total = spec.total && spec.count ? last + 1 : null;
    for (let i = 0; i < count; i++) {
      const r = this.r++;
      const values = spec.count ? spec.row(i, { r, first, last, total }) : [spec.empty!, ...Array(cols - 1).fill(null)];
      const row = ws.getRow(r);
      const tone = spec.count && spec.highlight?.(i) ? C.social : i % 2 === 1 ? C.zebra : null;
      values.forEach((v, j) => {
        const cell = row.getCell(2 + j);
        cell.value = v as ExcelJS.CellValue;
        cell.font = font(spec.count ? {} : { italic: true, color: { argb: C.muted } });
        cell.border = { bottom: thin };
        if (tone) cell.fill = fill(tone);
        const fmt = spec.formats?.[j];
        if (fmt) cell.numFmt = fmt;
        cell.alignment = { vertical: 'middle', horizontal: j === 0 ? 'left' : typeof v === 'string' ? 'left' : 'right', indent: j === 0 ? 1 : 0, wrapText: j > 0 && typeof v === 'string' };
      });
    }
    if (total && spec.total) {
      const r = this.r++;
      const row = ws.getRow(r);
      spec.total({ r, first, last }).forEach((v, j) => {
        const cell = row.getCell(2 + j);
        cell.value = v as ExcelJS.CellValue;
        cell.font = font({ bold: true });
        cell.fill = fill(C.total);
        cell.border = { top: { style: 'medium', color: { argb: C.title } }, bottom: thin };
        const fmt = spec.formats?.[j];
        if (fmt) cell.numFmt = fmt;
        cell.alignment = { vertical: 'middle', horizontal: j === 0 ? 'left' : 'right', indent: j === 0 ? 1 : 0 };
      });
    }
    if (spec.note) {
      const n = ws.getRow(this.r++);
      n.getCell(2).value = `หมายเหตุ: ${spec.note}`;
      n.getCell(2).font = font({ italic: true, size: 9, color: { argb: C.muted } });
    }
    this.r++;
    return { first, last, total };
  }
}

function setupSheet(wb: ExcelJS.Workbook, name: string, widths: number[], frozenHeader = false) {
  const ws = wb.addWorksheet(name, {
    views: [frozenHeader ? { state: 'frozen', ySplit: 1, showGridLines: false } : { showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 },
    },
    headerFooter: { oddFooter: `&L&"${FONT},Regular"&8รายงานสถิติระบบ AlumniConnect · ${name}&R&"${FONT},Regular"&8หน้า &P / &N` },
  });
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  return ws;
}

// ─── สร้างไฟล์ ────────────────────────────────────────────────────────────────

export async function buildStatsWorkbook(stats: AdminStats, opts: StatsExportOptions = {}) {
  const m = stats.members;
  const e = stats.engagement;
  const when = new Date(stats.generatedAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'long', timeStyle: 'short' });
  const SUB = `ข้อมูล ณ ${when} น. · ไม่นับบัญชีแอดมิน`;
  const nameOf = (c: AdminStats['topContributors'][number]) => (opts.hideNames && opts.codeFor ? opts.codeFor(c.id) : c.name);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'CS MJU AlumniConnect';
  wb.created = new Date(stats.generatedAt);
  wb.calcProperties = { fullCalcOnLoad: true };

  // สร้างแผ่นงานตามลำดับก่อน แล้วค่อยเติม (สรุปภาพรวมอ้างอิงเซลล์ในแผ่นอื่น)
  const wsSummary = setupSheet(wb, 'สรุปภาพรวม', [2, 13, 13, 13, 13, 13, 13, 13, 13]);
  const wsMembers = setupSheet(wb, 'สมาชิก', [2, 40, 14, 12, 34]);
  const wsMonthly = setupSheet(wb, 'สมัครรายเดือน', [2, 18, 14, 14, 10, 10, 10, 10]);
  const wsActivity = setupSheet(wb, 'กิจกรรม', [2, 36, 14, 50]);
  const wsPoints = setupSheet(wb, 'แต้มสะสม', [2, 10, 34, 14, 18]);
  const wsModeration = setupSheet(wb, 'ดูแลเนื้อหา', [2, 34, 14, 40]);
  const wsRaw = setupSheet(wb, 'ข้อมูลดิบ', [24, 44, 12], true);

  // ── สมาชิก ──
  const ms = new SheetWriter(wsMembers);
  ms.heading('สมาชิก', SUB);
  const status = ms.table({
    title: 'สถานะการสมัคร',
    headers: ['สถานะ', 'จำนวน (คน)', 'สัดส่วน', 'หมายเหตุ'],
    count: 3,
    row: (i, { r, total }) => {
      const rows: [string, number, string][] = [
        ['อนุมัติแล้ว', m.approved, ''],
        ['รออนุมัติ', m.pending, ''],
        ['ถูกปฏิเสธ', m.rejected, 'บัญชีเดิมก่อน 8 ธ.ค. 2569 — หลังจากนั้นปฏิเสธ = ลบบัญชี'],
      ];
      const sum = m.approved + m.pending + m.rejected;
      return [rows[i][0], rows[i][1], formula(`IFERROR(C${r}/$C$${total},0)`, ratio(rows[i][1], sum)), rows[i][2]];
    },
    total: ({ first, last, r }) => ['รวม', formula(`SUM(C${first}:C${last})`, m.approved + m.pending + m.rejected), formula(`IFERROR(C${r}/$C$${r},0)`, 1), ''],
    formats: [undefined, NUM, PCT],
  });
  const APPROVED = `$C$${status.first}`;
  const approvedRef = `'สมาชิก'!${APPROVED}`;

  const kind = ms.table({
    title: 'ประเภทสมาชิก (เฉพาะที่อนุมัติแล้ว)',
    headers: ['ประเภท', 'จำนวน (คน)', 'สัดส่วน', 'หมายเหตุ'],
    count: 2,
    row: (i, { r, total }) => {
      const v = i === 0 ? m.alumni : m.studying;
      return [i === 0 ? 'ศิษย์เก่า' : 'ศิษย์ปัจจุบัน', v, formula(`IFERROR(C${r}/$C$${total},0)`, ratio(v, m.alumni + m.studying)), ''];
    },
    total: ({ first, last, r }) => ['รวม', formula(`SUM(C${first}:C${last})`, m.alumni + m.studying), formula(`IFERROR(C${r}/$C$${r},0)`, 1), ''],
    formats: [undefined, NUM, PCT],
  });

  const traitsData: [string, number, string][] = [
    ['ยินดีให้คำแนะนำ (mentor)', m.mentors, ''],
    ['อยู่ในหนังสือรุ่น', m.inYearbook, ''],
    ['Head', m.generationLeaders, ''],
  ];
  const traits = ms.table({
    title: 'คุณสมบัติ',
    headers: ['คุณสมบัติ', 'จำนวน (คน)', 'สัดส่วน', 'หมายเหตุ'],
    count: traitsData.length,
    row: (i, { r }) => [traitsData[i][0], traitsData[i][1], formula(`IFERROR(C${r}/${APPROVED},0)`, ratio(traitsData[i][1], m.approved)), traitsData[i][2]],
    formats: [undefined, NUM, PCT],
    note: 'สัดส่วนคิดจากสมาชิกที่อนุมัติแล้ว',
  });

  const activeData: [string, number, string][] = [
    ['ออนไลน์ตอนนี้', m.activeNow, 'ใช้งานภายใน 10 นาที'],
    ['ใช้งานวันนี้', m.activeToday, ''],
    ['ใช้งานใน 7 วันล่าสุด', m.active7Days, ''],
    ['ใช้งานใน 30 วันล่าสุด', m.activeLast30Days, ''],
  ];
  const active = ms.table({
    title: 'ผู้ใช้ active',
    headers: ['ช่วงเวลา', 'จำนวน (คน)', 'สัดส่วน', 'หมายเหตุ'],
    count: activeData.length,
    row: (i, { r }) => [activeData[i][0], activeData[i][1], formula(`IFERROR(C${r}/${APPROVED},0)`, ratio(activeData[i][1], m.approved)), activeData[i][2]],
    formats: [undefined, NUM, PCT],
    note: 'สัดส่วนคิดจากสมาชิกที่อนุมัติแล้ว · นับจากการใช้งานจริง (last_active_at)',
  });

  const sumOf = (l: CountItem[]) => l.reduce((s, i) => s + i.count, 0);
  const listTable = (title: string, list: CountItem[], opt: { total?: boolean; ofApproved?: boolean; note?: string; head?: string }) =>
    ms.table({
      title,
      headers: [opt.head ?? 'รายการ', 'จำนวน (คน)', 'สัดส่วน', 'หมายเหตุ'],
      count: list.length,
      row: (i, { r, total }) => [
        list[i].label,
        list[i].count,
        opt.ofApproved
          ? formula(`IFERROR(C${r}/${APPROVED},0)`, ratio(list[i].count, m.approved))
          : total
            ? formula(`IFERROR(C${r}/$C$${total},0)`, ratio(list[i].count, sumOf(list)))
            : null,
        '',
      ],
      total: opt.total ? ({ first, last, r }) => ['รวม', formula(`SUM(C${first}:C${last})`, sumOf(list)), formula(`IFERROR(C${r}/$C$${r},0)`, 1), ''] : undefined,
      formats: [undefined, NUM, PCT],
      note: opt.note,
      empty: 'ยังไม่มีข้อมูล',
    });

  listTable('สมาชิกตามรุ่น', stats.byGeneration, { total: true, head: 'รุ่น' });
  const byCount = (l: CountItem[]) => [...l].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'th'));
  listTable('จังหวัดภูมิลำเนา (8 อันดับแรก)', byCount(stats.hometownProvinces), { ofApproved: true, head: 'จังหวัด', note: 'เรียงมากไปน้อย · สัดส่วนคิดจากสมาชิกที่อนุมัติแล้ว' });
  listTable('สถานที่ทำงาน (8 อันดับแรก รวมต่างประเทศ)', byCount(stats.workLocations), { ofApproved: true, head: 'สถานที่', note: 'เรียงมากไปน้อย · สัดส่วนคิดจากสมาชิกที่อนุมัติแล้ว' });

  const careers = byCount(stats.careerTypes);
  const careerKnown = sumOf(careers);
  ms.table({
    title: 'ประเภทสายงาน',
    headers: ['สายงาน', 'จำนวน (คน)', 'สัดส่วน', 'หมายเหตุ'],
    count: careers.length + 1,
    row: (i, { r, first, total }) =>
      i < careers.length
        ? [careers[i].label, careers[i].count, formula(`IFERROR(C${r}/$C$${total},0)`, ratio(careers[i].count, m.approved)), '']
        : [
            'ไม่ระบุ',
            formula(careers.length ? `MAX(${APPROVED}-SUM(C${first}:C${r - 1}),0)` : `MAX(${APPROVED},0)`, Math.max(m.approved - careerKnown, 0)),
            formula(`IFERROR(C${r}/$C$${total},0)`, ratio(Math.max(m.approved - careerKnown, 0), m.approved)),
            'ไม่ได้กรอกสายงานหรือที่ทำงาน',
          ],
    total: ({ first, last, r }) => ['รวม', formula(`SUM(C${first}:C${last})`, Math.max(m.approved, careerKnown)), formula(`IFERROR(C${r}/$C$${r},0)`, 1), ''],
    formats: [undefined, NUM, PCT],
    note: 'รวม = สมาชิกที่อนุมัติแล้ว',
  });
  listTable('บริษัท / องค์กร (5 อันดับแรก)', stats.topCompanies, { head: 'บริษัท / องค์กร' });

  // ── สมัครรายเดือน ──
  const mw = new SheetWriter(wsMonthly);
  mw.heading('ผู้สมัครรายเดือน (12 เดือนล่าสุด)', SUB);
  const months = stats.signupsByMonth;
  const monthly = mw.table({
    title: 'ผู้สมัครรายเดือน',
    headers: ['เดือน', 'ผู้สมัคร (คน)', 'สะสม (คน)'],
    count: months.length,
    row: (i, { r, first }) => [
      thaiMonthShort(months[i].label),
      months[i].count,
      formula(`SUM($C$${first}:C${r})`, sumOf(months.slice(0, i + 1))),
    ],
    total: ({ first, last }) => ['รวม 12 เดือน', formula(`SUM(C${first}:C${last})`, sumOf(months)), null],
    formats: [undefined, NUM, NUM],
    note: 'นับผู้สมัครทุกสถานะ (รวมรออนุมัติ) ตามเดือนเวลาไทย · สะสม = นับต่อเนื่องเฉพาะใน 12 เดือนนี้',
  });
  const chartRow = mw.r; // กราฟวางใต้ตาราง (แถวนี้ลงไป)

  // ── กิจกรรม ──
  const aw = new SheetWriter(wsActivity);
  aw.heading('กิจกรรม', SUB);
  const cumulativeKeys: (keyof AdminStats['engagement'])[] = [
    'publishedPosts', 'comments', 'postReactions', 'commentReactions', 'pollVotes', 'yearbookStars', 'hofVotesCurrentCampaign', 'photos',
  ];
  aw.table({
    title: 'จำนวนสะสมทั้งหมด',
    headers: ['กิจกรรม', 'จำนวน (ครั้ง)', 'ตรงกับเหตุการณ์ในงานวิจัย'],
    count: cumulativeKeys.length,
    row: (i) => [ENGAGEMENT_LABELS[cumulativeKeys[i]], e[cumulativeKeys[i]], RESEARCH_MAP[cumulativeKeys[i]]?.event ?? ''],
    highlight: (i) => !!RESEARCH_MAP[cumulativeKeys[i]]?.social,
    formats: [undefined, NUM],
    note: 'แถวไฮไลต์สีเหลือง = รางวัลทางสังคม · ตัวเลขสะสมตั้งแต่เปิดระบบ ไม่ใช่เฉพาะช่วงเก็บข้อมูลวิจัย',
  });
  const recentKeys: (keyof AdminStats['engagement'])[] = ['postsLast30Days', 'commentsLast30Days'];
  const recent = aw.table({
    title: 'ช่วง 30 วันล่าสุด',
    headers: ['กิจกรรม', 'จำนวน (ครั้ง)', 'ตรงกับเหตุการณ์ในงานวิจัย'],
    count: recentKeys.length,
    row: (i) => [ENGAGEMENT_LABELS[recentKeys[i]], e[recentKeys[i]], RESEARCH_MAP[recentKeys[i]]?.event ?? ''],
    formats: [undefined, NUM],
  });
  aw.table({
    title: 'เหตุการณ์ที่ยังไม่มีในไฟล์นี้',
    headers: ['เหตุการณ์ในงานวิจัย', 'รางวัลทางสังคม', 'ดูได้ที่'],
    count: EVENTS_NOT_IN_REPORT.length,
    row: (i) => [EVENTS_NOT_IN_REPORT[i].label, EVENTS_NOT_IN_REPORT[i].social ? 'ใช่' : '', 'ไฟล์ข้อมูลวิจัย (สถิติระบบ → ข้อมูลวิจัย → ส่งออก Excel)'],
    highlight: (i) => !!EVENTS_NOT_IN_REPORT[i].social,
  });

  // ── แต้มสะสม ──
  const pw = new SheetWriter(wsPoints);
  pw.heading('แต้มสะสมสูงสุด (5 อันดับแรก)', SUB);
  const top = stats.topContributors;
  const points = pw.table({
    title: 'อันดับแต้มสะสม',
    headers: ['อันดับ', opts.hideNames ? 'รหัสผู้ใช้' : 'ชื่อ', 'แต้ม', '% เทียบอันดับ 1'],
    count: top.length,
    row: (i, { r, first }) => [i + 1, nameOf(top[i]), top[i].points, formula(`IFERROR(D${r}/$D$${first},0)`, ratio(top[i].points, top[0]?.points ?? 0))],
    formats: [undefined, undefined, NUM, PCT],
    note: opts.hideNames ? 'ปิดชื่อจริง — แสดงเป็นรหัสผู้ใช้ (รหัสเดียวกับไฟล์ข้อมูลวิจัย)' : 'แสดงชื่อจริง — เลือก "ปิดชื่อจริง" ตอนดาวน์โหลดถ้าจะส่งต่อไฟล์',
    empty: 'ยังไม่มีข้อมูล',
  });
  if (top.length) {
    wsPoints.addConditionalFormatting({
      ref: `D${points.first}:D${points.last}`,
      rules: [
        {
          type: 'dataBar',
          priority: 1,
          minLength: 0,
          maxLength: 100,
          gradient: false,
          border: false,
          showValue: true,
          cfvo: [{ type: 'num', value: 0 }, { type: 'max' }],
          color: { argb: 'FF7AA3E0' },
        } as unknown as ExcelJS.ConditionalFormattingRule,
      ],
    });
  }

  // ── ดูแลเนื้อหา ──
  const dw = new SheetWriter(wsModeration);
  dw.heading('ดูแลเนื้อหา', SUB);
  const modData: [string, number, string][] = [
    ['รายงานรอตรวจ', stats.moderation.pendingReports, 'จัดการได้ที่ จัดการระบบ → รายงานเนื้อหา'],
    ['โพสต์ที่ซ่อนอยู่', stats.moderation.hiddenPosts, 'รวมโพล'],
    ['ความคิดเห็นที่ซ่อนอยู่', stats.moderation.hiddenComments, ''],
    ['คำต้องห้ามในระบบ', stats.moderation.bannedKeywords, ''],
  ];
  const mod = dw.table({
    title: 'สถานะการดูแลเนื้อหา',
    headers: ['รายการ', 'จำนวน', 'หมายเหตุ'],
    count: modData.length,
    row: (i) => modData[i],
    formats: [undefined, NUM],
  });

  // ── สรุปภาพรวม ──
  const sw = wsSummary;
  sw.getCell('B2').value = 'รายงานสถิติระบบ AlumniConnect';
  sw.getCell('B2').font = font({ bold: true, size: 18 });
  sw.getRow(2).height = 30;
  sw.getCell('B3').value = `สาขาวิทยาการคอมพิวเตอร์ มหาวิทยาลัยแม่โจ้ · ${SUB}`;
  sw.getCell('B3').font = font({ size: 9, color: { argb: C.muted } });

  const cards: [string, number, string][] = [
    ['สมาชิกอนุมัติแล้ว', m.approved, 'คน'],
    ['รออนุมัติ', m.pending, 'คน'],
    ['สมัครใหม่ 30 วัน', m.newLast30Days, 'คน'],
    ['Active 30 วัน', m.activeLast30Days, 'คน'],
  ];
  cards.forEach(([label, value, unit], i) => {
    const c1 = 2 + i * 2;
    const c2 = c1 + 1;
    sw.mergeCells(5, c1, 5, c2);
    sw.mergeCells(6, c1, 6, c2);
    sw.mergeCells(7, c1, 7, c2);
    const l = sw.getCell(5, c1);
    l.value = label;
    l.font = font({ size: 9, color: { argb: C.muted } });
    const v = sw.getCell(6, c1);
    v.value = value;
    v.numFmt = NUM;
    v.font = font({ bold: true, size: 22, color: { argb: C.title } });
    const u = sw.getCell(7, c1);
    u.value = unit;
    u.font = font({ size: 9, color: { argb: C.muted } });
    for (let r = 5; r <= 7; r++) {
      for (const c of [c1, c2]) {
        const cell = sw.getCell(r, c);
        cell.fill = fill(C.zebra);
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = {
          top: r === 5 ? thin : undefined,
          bottom: r === 7 ? thin : undefined,
          left: c === c1 ? thin : undefined,
          right: c === c2 ? thin : undefined,
        };
      }
    }
  });
  sw.getRow(5).height = 20;
  sw.getRow(6).height = 36;
  sw.getRow(7).height = 18;

  // ตารางตัวชี้วัดสำคัญ (ค่าเป็นสูตรอ้างอิงแผ่นงานอื่น)
  const activeRow = active.first + 3; // ใช้งานใน 30 วันล่าสุด
  const kpi: [string, Val, string, string][] = [
    ['% ผู้ใช้ active 30 วัน', formula(`IFERROR('สมาชิก'!C${activeRow}/${approvedRef},0)`, ratio(m.activeLast30Days, m.approved)), PCT, 'ตัวหาร = สมาชิกอนุมัติแล้ว'],
    ['% ศิษย์เก่า', formula(`IFERROR('สมาชิก'!C${kind.first}/${approvedRef},0)`, ratio(m.alumni, m.approved)), PCT, 'ตัวหาร = สมาชิกอนุมัติแล้ว'],
    ['% ยินดีให้คำแนะนำ', formula(`IFERROR('สมาชิก'!C${traits.first}/${approvedRef},0)`, ratio(m.mentors, m.approved)), PCT, 'ตัวหาร = สมาชิกอนุมัติแล้ว'],
    ['โพสต์ใหม่ใน 30 วัน', formula(`'กิจกรรม'!C${recent.first}`, e.postsLast30Days), NUM, 'รวมโพล'],
    ['ความคิดเห็นใหม่ใน 30 วัน', formula(`'กิจกรรม'!C${recent.first + 1}`, e.commentsLast30Days), NUM, ''],
    ['รายงานรอตรวจ', formula(`'ดูแลเนื้อหา'!C${mod.first}`, stats.moderation.pendingReports), NUM, ''],
  ];
  let r = 9;
  sw.getCell(r, 2).value = 'ตัวชี้วัดสำคัญ';
  sw.getCell(r, 2).font = font({ bold: true, size: 12, color: { argb: C.title } });
  r++;
  const headCells: [number, number, string][] = [[2, 5, 'ตัวชี้วัด'], [6, 7, 'ค่า'], [8, 9, 'ตัวหาร / หมายเหตุ']];
  for (const [a, b, h] of headCells) {
    sw.mergeCells(r, a, r, b);
    const cell = sw.getCell(r, a);
    cell.value = h;
    cell.font = font({ bold: true, color: { argb: C.white } });
    cell.alignment = { horizontal: a === 2 ? 'left' : 'center', vertical: 'middle', indent: a === 2 ? 1 : 0 };
    for (let c = a; c <= b; c++) sw.getCell(r, c).fill = fill(C.head);
  }
  sw.getRow(r).height = 20;
  r++;
  kpi.forEach(([label, value, fmt, note], i) => {
    const spans: [number, number, Val, string | undefined][] = [[2, 5, label, undefined], [6, 7, value, fmt], [8, 9, note, undefined]];
    for (const [a, b, v, f] of spans) {
      sw.mergeCells(r, a, r, b);
      const cell = sw.getCell(r, a);
      cell.value = v as ExcelJS.CellValue;
      cell.font = font(a === 8 ? { size: 9, color: { argb: C.muted } } : a === 6 ? { bold: true } : {});
      if (f) cell.numFmt = f;
      cell.alignment = { horizontal: a === 6 ? 'right' : 'left', vertical: 'middle', indent: a === 2 ? 1 : 0 };
      for (let c = a; c <= b; c++) {
        const x = sw.getCell(r, c);
        x.border = { bottom: thin };
        if (i % 2 === 1) x.fill = fill(C.zebra);
      }
    }
    r++;
  });

  // กล่องข้อควรระวังด้านคุณภาพข้อมูล
  r += 1;
  const cautions = [
    'ตัวเลขทั้งหมดเป็นยอดสะสมตั้งแต่เปิดระบบ ไม่ใช่เฉพาะช่วงเก็บข้อมูลวิจัย (15 ธ.ค. 2569 – 13 ม.ค. 2570) — วิเคราะห์งานวิจัยให้ใช้ไฟล์ข้อมูลวิจัย',
    'ไม่นับบัญชีแอดมินเป็นสมาชิก · ผู้ใช้ active นับจากเวลาใช้งานล่าสุด (อัปเดตไม่เกิน 5 นาทีครั้ง)',
    'ผู้สมัครรายเดือนนับทุกสถานะ (รวมรออนุมัติ) จึงอาจไม่เท่ากับจำนวนสมาชิกที่อนุมัติแล้ว',
    '"ถูกปฏิเสธ" คือบัญชีเดิมก่อน 8 ธ.ค. 2569 — หลังจากนั้นการปฏิเสธจะลบบัญชีออก',
    'จังหวัด/สถานที่ทำงานแสดง 8 อันดับแรก และบริษัทแสดง 5 อันดับแรก ไม่ใช่ทั้งหมด · สายงาน "ไม่ระบุ" = ไม่ได้กรอกสายงานหรือที่ทำงาน',
    'โหวตศิษย์เก่าดีเด่นนับเฉพาะรอบปัจจุบัน · โพสต์รวมโพล',
  ];
  sw.mergeCells(r, 2, r, 9);
  const ct = sw.getCell(r, 2);
  ct.value = '⚠ ข้อควรระวังด้านคุณภาพข้อมูล';
  ct.font = font({ bold: true, size: 11, color: { argb: C.warnText } });
  ct.alignment = { vertical: 'middle', indent: 1 };
  for (let c = 2; c <= 9; c++) sw.getCell(r, c).fill = fill(C.warnFill);
  sw.getRow(r).height = 22;
  r++;
  for (const text of cautions) {
    sw.mergeCells(r, 2, r, 9);
    const cell = sw.getCell(r, 2);
    cell.value = `•  ${text}`;
    cell.font = font({ size: 9, color: { argb: C.warnText } });
    cell.alignment = { vertical: 'top', wrapText: true, indent: 1 };
    for (let c = 2; c <= 9; c++) sw.getCell(r, c).fill = fill(C.warnFill);
    sw.getRow(r).height = text.length > 95 ? 30 : 18; // ข้อความยาวขึ้นบรรทัดที่สอง
    r++;
  }

  // ── ข้อมูลดิบ (รูปแบบเดิม 3 คอลัมน์) ──
  const raw: [string, string, number][] = [];
  const add = (section: string, label: string, value: number) => raw.push([section, label, value]);
  add('สมาชิก', 'อนุมัติแล้ว', m.approved);
  add('สมาชิก', 'รออนุมัติ', m.pending);
  add('สมาชิก', 'ถูกปฏิเสธ', m.rejected);
  add('สมาชิก', 'ศิษย์เก่า', m.alumni);
  add('สมาชิก', 'ศิษย์ปัจจุบัน', m.studying);
  add('สมาชิก', 'ยินดีให้คำแนะนำ', m.mentors);
  add('สมาชิก', 'อยู่ในหนังสือรุ่น', m.inYearbook);
  add('สมาชิก', 'สมัครใหม่ 30 วัน', m.newLast30Days);
  add('สมาชิก', 'Head', m.generationLeaders);
  add('ผู้ใช้ active', 'ออนไลน์ตอนนี้ (10 นาที)', m.activeNow);
  add('ผู้ใช้ active', 'วันนี้', m.activeToday);
  add('ผู้ใช้ active', '7 วันล่าสุด', m.active7Days);
  add('ผู้ใช้ active', '30 วันล่าสุด', m.activeLast30Days);
  stats.signupsByMonth.forEach((i) => add('สมัครรายเดือน', i.label, i.count));
  stats.byGeneration.forEach((i) => add('สมาชิกตามรุ่น', i.label, i.count));
  stats.hometownProvinces.forEach((i) => add('จังหวัดภูมิลำเนา', i.label, i.count));
  stats.workLocations.forEach((i) => add('สถานที่ทำงาน', i.label, i.count));
  stats.careerTypes.forEach((i) => add('ประเภทสายงาน', i.label, i.count));
  stats.topCompanies.forEach((i) => add('บริษัท/องค์กร', i.label, i.count));
  (Object.keys(ENGAGEMENT_LABELS) as (keyof AdminStats['engagement'])[]).forEach((k) => add('กิจกรรม', ENGAGEMENT_LABELS[k], e[k]));
  top.forEach((c) => add('แต้มสะสมสูงสุด', nameOf(c), c.points));
  add('ดูแลเนื้อหา', 'รายงานรอตรวจ', stats.moderation.pendingReports);
  add('ดูแลเนื้อหา', 'โพสต์ที่ซ่อน', stats.moderation.hiddenPosts);
  add('ดูแลเนื้อหา', 'ความคิดเห็นที่ซ่อน', stats.moderation.hiddenComments);
  add('ดูแลเนื้อหา', 'คำต้องห้าม', stats.moderation.bannedKeywords);
  const rh = wsRaw.getRow(1);
  ['หมวด', 'รายการ', 'จำนวน'].forEach((h, i) => {
    const cell = rh.getCell(i + 1);
    cell.value = h;
    cell.font = font({ bold: true, color: { argb: C.white } });
    cell.fill = fill(C.head);
  });
  raw.forEach((row, i) => {
    const x = wsRaw.getRow(i + 2);
    row.forEach((v, j) => {
      const cell = x.getCell(j + 1);
      cell.value = v;
      cell.font = font();
      if (j === 2) cell.numFmt = NUM;
      if (i % 2 === 1) cell.fill = fill(C.zebra);
    });
  });
  wsRaw.autoFilter = { from: 'A1', to: `C${raw.length + 1}` };

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  return finalizeXlsx(buffer, {
    sheetIndex: 3,
    sheetName: 'สมัครรายเดือน',
    title: 'ผู้สมัครรายเดือน (12 เดือนล่าสุด)',
    catRange: `$B$${monthly.first}:$B$${monthly.last}`,
    valRange: `$C$${monthly.first}:$C$${monthly.last}`,
    seriesName: `$C$${monthly.first - 1}`,
    from: { col: 1, row: chartRow }, // B (0-based) ใต้ตาราง
    to: { col: 8, row: chartRow + 18 },
  });
}

// ─── หลังเขียนไฟล์: ฟอนต์ตั้งต้น Tahoma + กราฟแท่ง (exceljs สร้างกราฟเองไม่ได้) ───────────

interface ChartSpec {
  sheetIndex: number;
  sheetName: string;
  title: string;
  catRange: string;
  valRange: string;
  seriesName: string;
  from: { col: number; row: number };
  to: { col: number; row: number };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function chartXml(spec: ChartSpec) {
  const ref = (range: string) => `'${esc(spec.sheetName)}'!${range}`;
  const txt = (sz: number, bold = false) =>
    `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="${bold ? 1 : 0}"><a:solidFill><a:srgbClr val="1B1E23"/></a:solidFill><a:latin typeface="${FONT}"/><a:cs typeface="${FONT}"/></a:defRPr></a:pPr><a:endParaRPr lang="th-TH"/></a:p></c:txPr>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<c:roundedCorners val="0"/>
<c:chart>
<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1200" b="1"/></a:pPr><a:r><a:rPr lang="th-TH" sz="1200" b="1"><a:solidFill><a:srgbClr val="1F5FBF"/></a:solidFill><a:latin typeface="${FONT}"/><a:cs typeface="${FONT}"/></a:rPr><a:t>${esc(spec.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>
<c:autoTitleDeleted val="0"/>
<c:plotArea><c:layout/>
<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>
<c:ser><c:idx val="0"/><c:order val="0"/>
<c:tx><c:strRef><c:f>${ref(spec.seriesName)}</c:f></c:strRef></c:tx>
<c:spPr><a:solidFill><a:srgbClr val="1F5FBF"/></a:solidFill></c:spPr>
<c:invertIfNegative val="0"/>
<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txt(900)}<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>
<c:cat><c:strRef><c:f>${ref(spec.catRange)}</c:f></c:strRef></c:cat>
<c:val><c:numRef><c:f>${ref(spec.valRange)}</c:f></c:numRef></c:val>
</c:ser>
<c:gapWidth val="60"/><c:axId val="50010001"/><c:axId val="50010002"/>
</c:barChart>
<c:catAx><c:axId val="50010001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="BFC5CE"/></a:solidFill></a:ln></c:spPr>${txt(800)}<c:crossAx val="50010002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>
<c:valAx><c:axId val="50010002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E5E7EB"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="#,##0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${txt(800)}<c:crossAx val="50010001"/><c:crosses val="autoZero"/><c:crossBetween val="between"/><c:majorUnit val="1"/></c:valAx>
<c:spPr><a:noFill/></c:spPr>
</c:plotArea>
<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/>
</c:chart>
<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="D9DCE1"/></a:solidFill></a:ln></c:spPr>
</c:chartSpace>`;
}

function drawingXml(spec: ChartSpec) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
<xdr:twoCellAnchor editAs="oneCell">
<xdr:from><xdr:col>${spec.from.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${spec.from.row - 1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
<xdr:to><xdr:col>${spec.to.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${spec.to.row - 1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="${esc(spec.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame>
<xdr:clientData/>
</xdr:twoCellAnchor>
</xdr:wsDr>`;
}

async function finalizeXlsx(buffer: Buffer, chart: ChartSpec): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);

  // ฟอนต์ตั้งต้นของทั้งไฟล์ (รวมเซลล์ว่าง) = Tahoma — scheme="minor" จะบังคับใช้ฟอนต์ธีม (Calibri) ต้องเอาออก
  const stylesPath = 'xl/styles.xml';
  const styles = await zip.file(stylesPath)!.async('string');
  zip.file(stylesPath, styles.replace(/<name val="[^"]*"\/>/g, `<name val="${FONT}"/>`).replace(/<scheme val="minor"\/>/g, ''));

  // กราฟแท่ง: chart + drawing + ความสัมพันธ์กับแผ่นงาน + content types
  const sheetPath = `xl/worksheets/sheet${chart.sheetIndex}.xml`;
  const relsPath = `xl/worksheets/_rels/sheet${chart.sheetIndex}.xml.rels`;
  zip.file('xl/charts/chart1.xml', chartXml(chart));
  zip.file('xl/drawings/drawing1.xml', drawingXml(chart));
  zip.file(
    'xl/drawings/_rels/drawing1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/></Relationships>`
  );
  const relId = 'rIdHofChart1';
  const rel = `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>`;
  const existingRels = await zip.file(relsPath)?.async('string');
  zip.file(
    relsPath,
    existingRels
      ? existingRels.replace('</Relationships>', `${rel}</Relationships>`)
      : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel}</Relationships>`
  );
  let sheet = await zip.file(sheetPath)!.async('string');
  if (!sheet.includes(`name="${chart.sheetName}"`) && !(await zip.file('xl/workbook.xml')!.async('string')).includes(`name="${chart.sheetName}"`)) {
    throw new Error(`ไม่พบแผ่นงาน ${chart.sheetName}`);
  }
  if (!/<worksheet[^>]*xmlns:r=/.test(sheet)) {
    sheet = sheet.replace('<worksheet ', '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ');
  }
  // ลำดับใน schema: drawing ต้องอยู่หลัง headerFooter/rowBreaks และก่อน legacyDrawing/tableParts/extLst
  const tag = `<drawing r:id="${relId}"/>`;
  const before = ['<legacyDrawing', '<legacyDrawingHF', '<picture', '<oleObjects', '<controls', '<webPublishItems', '<tableParts', '<extLst']
    .map((t) => sheet.indexOf(t))
    .filter((i) => i >= 0);
  sheet = before.length ? sheet.slice(0, Math.min(...before)) + tag + sheet.slice(Math.min(...before)) : sheet.replace('</worksheet>', `${tag}</worksheet>`);
  zip.file(sheetPath, sheet);

  const typesPath = '[Content_Types].xml';
  const types = await zip.file(typesPath)!.async('string');
  zip.file(
    typesPath,
    types.replace(
      '</Types>',
      '<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>' +
        '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>'
    )
  );

  return Buffer.from(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
}
