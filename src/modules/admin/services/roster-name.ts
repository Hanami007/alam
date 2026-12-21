/**
 * เทียบชื่อผู้สมัครกับชื่อในรายชื่อนักศึกษาทางการ (ms_student_roster.full_name) — ใช้แสดงป้ายในหน้าอนุมัติเท่านั้น
 * ไม่ตัดสินแทนแอดมิน: ชื่อไม่ตรงอาจเป็นเพราะเปลี่ยนชื่อ/นามสกุล (เช่น หลังแต่งงาน) หรือสะกดต่างกัน
 *
 * ทำไมต้องปรับข้อความก่อนเทียบ: ข้อความที่ดึงจาก PDF ทำสระบน/ล่างและวรรณยุกต์หายบางตัว (เช่น "ขาดการติดตอ")
 * และตัวการันต์บางตัวกลายเป็นอักษรแปลก → ตัดเครื่องหมายเหล่านี้ทิ้งทั้งสองฝั่ง เหลือพยัญชนะ + สระในบรรทัด
 * คำนำหน้า (นาย/นาง/นางสาว) ก็ตัดทิ้ง เพราะเปลี่ยนได้เมื่อแต่งงานและผู้สมัครมักไม่ได้กรอก
 */

export type RosterNameMatch = 'match' | 'surname_diff' | 'first_diff' | 'mismatch';

/** คำนำหน้า (หลังตัดเครื่องหมายแล้ว) — นางสาว ต้องมาก่อน นาง */
const PREFIX_RE = /^(?:นางสาว|นาย|นาง|น\.?\s?ส\.|ด\.?\s?ช\.|ด\.?\s?ญ\.|mrs\.?|mr\.?|ms\.?|miss)\s*/;

/** ตัดสระบน/ล่าง วรรณยุกต์ การันต์ ฯลฯ · ำ → า (PDF บางไฟล์แยกเป็น ํ + า) · ตัวพิมพ์เล็ก */
function stripMarks(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(/ำ/g, 'า')
    .replace(/[ัิ-ฺ็-๎]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** เหลือแต่พยัญชนะ/สระในบรรทัดไทย และ a-z (ตัดจุด ขีด อักษรแปลกจาก PDF) */
function lettersOnly(s: string): string {
  return s.replace(/[^ก-ะาเ-ๆa-z]/g, '');
}

interface NameParts {
  first: string;
  last: string;
  full: string;
}

function toParts(s: string): NameParts {
  const tokens = s.split(' ').map(lettersOnly).filter(Boolean);
  const first = tokens[0] ?? '';
  const last = tokens.slice(1).join('');
  return { first, last, full: first + last };
}

/** รูปแบบชื่อที่ใช้เทียบ — ถ้ามีคำนำหน้า คืนทั้งแบบตัดและไม่ตัด (กันชื่อจริงที่ขึ้นต้นด้วย "นาง" เช่น นางนวล) */
function candidates(name: string, alwaysStripPrefix: boolean): NameParts[] {
  const base = stripMarks(name);
  const stripped = base.replace(PREFIX_RE, '');
  const forms = alwaysStripPrefix || stripped === base ? [stripped] : [stripped, base];
  return forms.map(toParts).filter((p) => p.full.length > 0);
}

/** ต่างกันไม่เกิน 1 ตัวอักษร (แทน/เพิ่ม/ลบ) — เผื่ออักษรเพี้ยนจาก PDF · ชื่อสั้นกว่า 4 ตัวต้องตรงเป๊ะ */
function similar(a: string, b: string): boolean {
  if (a === b) return true;
  if (!a || !b || Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let ja = a.length - 1;
  let jb = b.length - 1;
  while (ja >= i && jb >= i && a[ja] === b[jb]) {
    ja--;
    jb--;
  }
  return ja - i < 1 && jb - i < 1;
}

const RANK: Record<RosterNameMatch, number> = { match: 3, surname_diff: 2, first_diff: 2, mismatch: 0 };

function compareParts(reg: NameParts, ros: NameParts): RosterNameMatch {
  if (similar(reg.full, ros.full)) return 'match'; // ช่องว่างเพี้ยน (ชื่อ-นามสกุลติดกัน/แยกผิดที่)
  const firstOk = similar(reg.first, ros.first);
  const lastOk = reg.last !== '' && ros.last !== '' && similar(reg.last, ros.last);
  if (firstOk && lastOk) return 'match';
  if (firstOk) return 'surname_diff';
  if (lastOk) return 'first_diff';
  return 'mismatch';
}

/** ผลเทียบชื่อ · null = ไม่มีชื่อให้เทียบ (รายชื่อนำเข้าก่อนเริ่มเก็บชื่อ หรืออ่านชื่อจาก PDF ไม่ได้) */
export function compareRosterName(registeredName: string | null | undefined, rosterName: string | null | undefined): RosterNameMatch | null {
  if (!registeredName || !rosterName) return null;
  const ros = candidates(rosterName, true);
  const reg = candidates(registeredName, false);
  if (ros.length === 0 || reg.length === 0) return null;
  let best: RosterNameMatch = 'mismatch';
  for (const a of reg) {
    for (const b of ros) {
      const r = compareParts(a, b);
      if (RANK[r] > RANK[best]) best = r;
    }
  }
  return best;
}
