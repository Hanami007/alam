import ExcelJS from 'exceljs';
import type { MemberDetail } from './member-detail.service';

/**
 * รายชื่อสมาชิกเป็น Excel (ปุ่ม "Excel" ในหน้ารายชื่อสมาชิกของแอดมิน — POST /api/admin/users/export)
 * แทนไฟล์ CSV เดิม (เจ้าของเว็บสั่งเอา CSV ออก 28 ธ.ค. 2569)
 *
 * - เรียงตามลำดับที่แอดมินกรอง/เรียงอยู่บนจอ (ส่ง ids มาตามลำดับ)
 * - รหัสนักศึกษา/เบอร์โทร/LINE เป็นข้อความ (ไม่กลายเป็นเลขยกกำลัง ไม่หาย 0 นำหน้า)
 * - วันที่เป็นวันที่จริงของ Excel ตามเวลาไทย (กรอง/เรียงใน Excel ได้)
 * - มีข้อมูลส่วนบุคคล (เบอร์โทร อีเมล วันเกิด) — ใช้ภายในแอดมินเท่านั้น ไม่มีรหัสผ่าน/session
 * - ไม่มีแต้ม/สถิติกิจกรรม/ใช้งานล่าสุด — กันการประเมินพฤติกรรมผู้ใช้ (ดู member-detail.service.ts)
 */

const FONT = 'Tahoma';
const HEAD_FILL = 'FF5B21B6';
const ZEBRA = 'FFF5F3FF';
const LINE = 'FFE4E4E7';
const MUTED = 'FF6B7280';

const ROLE_LABEL: Record<string, string> = { admin: 'แอดมิน', teacher: 'อาจารย์', alumni: 'สมาชิก' };
const STATUS_LABEL: Record<string, string> = { approved: 'อนุมัติแล้ว', pending: 'รออนุมัติ', rejected: 'ปฏิเสธแล้ว' };

const yes = (v: boolean) => (v ? 'ใช่' : '');
const shown = (v: boolean) => (v ? 'แสดง' : 'ซ่อน');

/** เวลา UTC → ค่าวันที่ที่ Excel แสดงเป็นเวลาไทย (exceljs เขียนวันที่ตาม UTC) */
function bangkok(iso: string | null): Date | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? new Date(t + 7 * 3600_000) : null;
}

/** YYYY-MM-DD → วันที่ (เที่ยงคืน UTC = วันเดียวกันใน Excel) */
function dateOnly(ymd: string | null): Date | null {
  if (!ymd) return null;
  const d = new Date(`${ymd}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function memberType(m: MemberDetail): string {
  if (m.role === 'admin') return 'แอดมิน';
  if (m.role === 'teacher') return 'อาจารย์';
  return m.studentStatus === 'studying' ? 'ศิษย์ปัจจุบัน' : 'ศิษย์เก่า';
}

type Kind = 'text' | 'num' | 'date' | 'datetime';
interface Col {
  header: string;
  width: number;
  kind?: Kind;
  get: (m: MemberDetail) => string | number | Date | null;
}

export const MEMBER_EXPORT_COLUMNS: Col[] = [
  { header: 'ID ระบบ', width: 9, kind: 'num', get: (m) => m.id },
  { header: 'รหัสนักศึกษา', width: 15, kind: 'text', get: (m) => m.studentId },
  { header: 'ชื่อ-นามสกุล', width: 26, get: (m) => m.name },
  { header: 'ชื่อเล่น', width: 12, get: (m) => m.nickname },
  { header: 'ประเภทสมาชิก', width: 14, get: memberType },
  { header: 'บทบาทในระบบ', width: 12, get: (m) => ROLE_LABEL[m.role] ?? m.role },
  { header: 'สถานะบัญชี', width: 12, get: (m) => STATUS_LABEL[m.status] ?? m.status },
  { header: 'รุ่น', width: 10, get: (m) => m.generation },
  { header: 'Head รุ่น', width: 9, get: (m) => yes(m.isGenerationLeader) },
  { header: 'ปีที่เข้าศึกษา', width: 12, kind: 'num', get: (m) => m.admissionYear },
  { header: 'ปีที่คาดว่าจบ', width: 12, kind: 'num', get: (m) => m.expectedGraduationYear },
  { header: 'อีเมล', width: 28, get: (m) => m.email },
  { header: 'เบอร์โทร', width: 14, kind: 'text', get: (m) => m.phone },
  { header: 'Facebook', width: 28, get: (m) => m.facebookUrl },
  { header: 'LINE ID', width: 16, kind: 'text', get: (m) => m.lineId },
  { header: 'วันเกิด', width: 12, kind: 'date', get: (m) => dateOnly(m.birthDate) },
  { header: 'จังหวัดบ้านเกิด', width: 16, get: (m) => m.hometown },
  { header: 'ภาค', width: 12, get: (m) => m.hometownRegion },
  { header: 'ที่ทำงาน (จังหวัด/เมือง)', width: 20, get: (m) => m.workLocation },
  { header: 'ประเทศที่ทำงาน', width: 14, get: (m) => m.workCountry },
  { header: 'บริษัท / หน่วยงาน', width: 26, get: (m) => m.company },
  { header: 'ตำแหน่ง', width: 22, get: (m) => m.position },
  { header: 'สายงาน', width: 18, get: (m) => m.careerType },
  { header: 'ยินดีให้คำแนะนำ', width: 13, get: (m) => yes(m.mentorship) },
  { header: 'เผยแพร่หนังสือรุ่น', width: 14, get: (m) => yes(m.yearbookPublished) },
  { header: 'แสดงอีเมล', width: 10, get: (m) => shown(m.privacy.showEmail) },
  { header: 'แสดงวันเกิด', width: 10, get: (m) => shown(m.privacy.showBirthDate) },
  { header: 'แสดงรหัส นศ.', width: 11, get: (m) => shown(m.privacy.showStudentId) },
  { header: 'แสดง Facebook', width: 12, get: (m) => shown(m.privacy.showFacebook) },
  { header: 'แสดง LINE', width: 10, get: (m) => shown(m.privacy.showLineId) },
  { header: 'หมุดบ้านเกิดบนแผนที่', width: 15, get: (m) => shown(m.privacy.showHometownOnMap) },
  { header: 'หมุดที่ทำงานบนแผนที่', width: 15, get: (m) => shown(m.privacy.showWorkplaceOnMap) },
  { header: 'ช่องทางติดต่อบนแผนที่', width: 15, get: (m) => shown(m.privacy.showContactOnMap) },
  { header: 'เชื่อม MJU SSO', width: 12, get: (m) => yes(m.ssoLinked) },
  { header: 'ผลยืนยันตัวตนล่าสุด', width: 15, get: (m) => (m.verification ? STATUS_LABEL[m.verification.status] ?? m.verification.status : null) },
  { header: 'สมัครเมื่อ', width: 17, kind: 'datetime', get: (m) => bangkok(m.createdAt) },
];

export async function buildMembersWorkbook(
  members: MemberDetail[],
  meta: { exportedBy: string; exportedAt: Date }
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'CSMJU Connect';
  wb.created = meta.exportedAt;

  const ws = wb.addWorksheet('สมาชิก', { views: [{ state: 'frozen', xSplit: 3, ySplit: 1 }] });
  ws.columns = MEMBER_EXPORT_COLUMNS.map((c, i) => ({
    key: `c${i}`,
    width: c.width,
    style: {
      font: { name: FONT, size: 10 },
      numFmt: c.kind === 'text' ? '@' : c.kind === 'date' ? 'dd/mm/yyyy' : c.kind === 'datetime' ? 'dd/mm/yyyy hh:mm' : c.kind === 'num' ? '#,##0' : undefined,
    },
  }));

  const header = ws.addRow(MEMBER_EXPORT_COLUMNS.map((c) => c.header));
  header.height = 30;
  header.eachCell((cell) => {
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD_FILL } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  members.forEach((m, idx) => {
    const row = ws.addRow(
      MEMBER_EXPORT_COLUMNS.map((c) => {
        const v = c.get(m);
        if (v === null || v === undefined || v === '') return null;
        // ช่องข้อความ: บังคับเป็น string เสมอ (รหัส/เบอร์ที่เป็นตัวเลขล้วนต้องไม่กลายเป็นตัวเลข)
        return c.kind === 'text' ? String(v) : v;
      })
    );
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.border = { bottom: { style: 'thin', color: { argb: LINE } } };
      if (idx % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA } };
      cell.alignment = { vertical: 'top' };
    });
  });

  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: MEMBER_EXPORT_COLUMNS.length } };

  // แผ่นข้อมูลไฟล์: ใครส่งออก เมื่อไร กี่คน + คำเตือนข้อมูลส่วนบุคคล
  const info = wb.addWorksheet('เกี่ยวกับไฟล์');
  info.columns = [{ width: 24 }, { width: 60 }];
  const when = bangkok(meta.exportedAt.toISOString());
  const rows: [string, string | number | Date | null][] = [
    ['รายชื่อสมาชิก CSMJU Connect', null],
    ['ส่งออกเมื่อ (เวลาไทย)', when],
    ['ส่งออกโดย', meta.exportedBy],
    ['จำนวนสมาชิกในไฟล์', members.length],
    ['ลำดับ', 'ตามตัวกรองและการเรียงบนหน้าจอตอนกดส่งออก'],
    ['หมายเหตุ', 'มีข้อมูลส่วนบุคคล (เบอร์โทร อีเมล วันเกิด ช่องทางติดต่อ) — ใช้ภายในผู้ดูแลระบบเท่านั้น ห้ามเผยแพร่ต่อ (PDPA)'],
  ];
  rows.forEach(([k, v], i) => {
    const r = info.addRow([k, v]);
    r.getCell(1).font = { name: FONT, size: i === 0 ? 13 : 10, bold: true };
    r.getCell(2).font = { name: FONT, size: 10, color: i === rows.length - 1 ? { argb: 'FFB91C1C' } : undefined };
    r.getCell(2).alignment = { wrapText: true, vertical: 'top' };
    if (v instanceof Date) r.getCell(2).numFmt = 'dd/mm/yyyy hh:mm';
  });
  info.getCell('A1').font = { name: FONT, size: 13, bold: true };
  info.getRow(1).getCell(2).font = { name: FONT, size: 10, color: { argb: MUTED } };

  return Buffer.from(await wb.xlsx.writeBuffer());
}
