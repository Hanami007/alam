/**
 * กติการหัสนักศึกษา สาขาวิทยาการคอมพิวเตอร์ (คณะวิทยาศาสตร์) แม่โจ้ — ใช้ร่วมกันทั้งหน้าสมัคร (client) และ API (server)
 *
 * ตรวจกับรายชื่อจริงที่ edu.mju.ac.th/www/StudentList.aspx (ปีเข้า 2537–2569 ราว 2,600 รหัส) เมื่อ 15 ธ.ค. 2569:
 *   - 10 หลัก (ปีเข้า 2549 เป็นต้นไป):  YY 04101 NNN  เช่น 66 04101 313
 *       YY = 2 หลักท้ายของปี พ.ศ. ที่เข้า · 04101 = คณะวิทยาศาสตร์ (04) + สาขา CS (101) ตรงทุกรหัสทุกปี · NNN = ลำดับ
 *   - 8 หลัก  (ระบบเดิม ปีเข้า 2537–2548):  YY 401 NNN   เช่น 45 401 0xx
 *       YY = ปีเข้าเหมือนกัน · หลักกลางเกือบทุกรหัสเป็น 401 แต่มีศิษย์เก่าจริง 1 คน (ปีเข้า 2544) เป็น 302 จึงไม่บังคับหลักกลาง
 * รุ่น = 2 หลักแรก − 37 ทั้ง 2 แบบ (รุ่น 1 เข้าปี 2538)
 * เดิมโค้ดใช้ −17 กับรหัส 8 หลัก (ผิด — 45xxxxxx ได้รุ่น 28 แทนรุ่น 8) แก้ข้อมูลเก่าใน migration 055
 */

export const STUDENT_ID_LENGTHS = [8, 10] as const;
export type StudentIdLength = (typeof STUDENT_ID_LENGTHS)[number];

/** ปี พ.ศ. ที่รุ่น 1 เข้าศึกษา */
export const FIRST_GENERATION_ENTRY_YEAR_BE = 2538;
/** ปีเข้าแรกที่ใช้รหัส 10 หลัก (ปีเข้า 2548 ลงไปเป็นรหัส 8 หลัก) */
export const TEN_DIGIT_SINCE_YEAR_BE = 2549;
/** หลัก 3–7 ของรหัส 10 หลักสาขาวิทยาการคอมพิวเตอร์ */
export const CS_PROGRAM_CODE_10 = '04101';

export const STUDY_DURATION_YEARS = 4;

export interface ParsedStudentId {
  studentId: string;
  length: StudentIdLength;
  prefix: string;
  generationNumber: number;
  entryYearBE: number;
  expectedGraduationYearBE: number;
}

/**
 * ผลตรวจรหัสนักศึกษา — ไม่ผ่านจะมีเหตุผลภาษาไทยไว้โชว์ผู้ใช้
 * typing = รหัสที่อาจกำลังพิมพ์ไม่ครบ (เช่นพิมพ์รหัส 10 หลักได้ 8 หลัก) หน้าสมัครโชว์เป็นคำแนะนำ ไม่ใช่คำเตือน
 */
export type StudentIdCheck = { ok: true; parsed: ParsedStudentId } | { ok: false; reason: string; typing?: boolean };

export function checkStudentId(raw: string, now = new Date()): StudentIdCheck {
  const studentId = raw.trim();
  if (!/^\d+$/.test(studentId)) return { ok: false, reason: 'รหัสนักศึกษาต้องเป็นตัวเลขเท่านั้น' };
  if (studentId.length !== 8 && studentId.length !== 10) {
    return {
      ok: false,
      reason: `รหัสนักศึกษาต้องมี 8 หลัก (รหัสระบบเดิม) หรือ 10 หลัก — ตอนนี้ใส่ ${studentId.length} หลัก`,
      typing: studentId.length < 10,
    };
  }

  const prefix = studentId.slice(0, 2);
  const entryYearBE = 2500 + parseInt(prefix, 10);
  const generationNumber = entryYearBE - FIRST_GENERATION_ENTRY_YEAR_BE + 1;

  if (studentId.length === 10) {
    if (studentId.slice(2, 7) !== CS_PROGRAM_CODE_10) {
      return {
        ok: false,
        reason: `รหัสนี้ไม่ใช่สาขาวิทยาการคอมพิวเตอร์ — รหัส 10 หลักของสาขาต้องเป็นรูปแบบ ${prefix}${CS_PROGRAM_CODE_10}xxx`,
      };
    }
    if (entryYearBE < TEN_DIGIT_SINCE_YEAR_BE) {
      return { ok: false, reason: 'รหัส 10 หลักเริ่มใช้ตั้งแต่ปีเข้า 2549 — ผู้เข้าศึกษาก่อนหน้านั้นใช้รหัส 8 หลัก' };
    }
  } else if (entryYearBE >= TEN_DIGIT_SINCE_YEAR_BE) {
    // ส่วนใหญ่คือกำลังพิมพ์รหัส 10 หลักได้ 8 หลัก
    return {
      ok: false,
      reason: 'รหัส 8 หลักใช้กับผู้เข้าศึกษาปี 2537–2548 เท่านั้น ถ้ารหัสของคุณมี 10 หลัก พิมพ์ต่อได้เลย',
      typing: true,
    };
  }

  if (entryYearBE > currentYearBE(now)) {
    return { ok: false, reason: `ปีที่เข้าศึกษาจากรหัส (${entryYearBE}) ยังมาไม่ถึง กรุณาตรวจสอบรหัสนักศึกษา` };
  }
  if (generationNumber < 1) {
    // ในรายชื่อจริงมีผู้เข้าปี 2537 อยู่ 1 คน (ก่อนรุ่น 1) — ระบบยังไม่มีรุ่นให้ ต้องให้แอดมินเพิ่มให้
    return { ok: false, reason: 'ระบบรองรับตั้งแต่รุ่น 1 (ปีเข้า 2538) — กรุณาติดต่อผู้ดูแลระบบ' };
  }

  return {
    ok: true,
    parsed: {
      studentId,
      length: studentId.length as StudentIdLength,
      prefix,
      generationNumber,
      entryYearBE,
      expectedGraduationYearBE: entryYearBE + STUDY_DURATION_YEARS,
    },
  };
}

/** แยกรหัสนักศึกษา คืน null ถ้ารูปแบบไม่ผ่าน (เหตุผลดูจาก checkStudentId) */
export function parseStudentId(raw: string): ParsedStudentId | null {
  const result = checkStudentId(raw);
  return result.ok ? result.parsed : null;
}

/** ปี พ.ศ. ปัจจุบันตามเวลาไทย — server อาจตั้งเวลาเป็น UTC ช่วงข้ามปีใหม่จะคลาดไป 7 ชั่วโมง */
export function currentYearBE(now = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', year: 'numeric' }).format(now)) + 543;
}

/**
 * วันขึ้นชั้นปีใหม่ = 1 เมษายน (ผู้ใช้เลือก 15 ธ.ค. 2569) — ปี 4 เรียนจบเทอม 2 ราว มี.ค.
 * จึงนับ ม.ค.–มี.ค. เป็นปีเดิม แล้วขึ้นปีใหม่ 1 เม.ย. (เดิมนับ 1 ม.ค. ทำให้ปี 4 กดยืนยันจบได้ก่อนเรียนจบ)
 */
export const STUDY_YEAR_ROLLOVER_MONTH = 4;
const ROLLOVER_LABEL = '1 เม.ย.';

/** ปี พ.ศ. ของ "ปีชั้นเรียน" ตามเวลาไทย: ก่อน 1 เม.ย. ยังนับเป็นปีก่อนหน้า */
export function studyCycleYearBE(now = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', year: 'numeric', month: 'numeric' }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year')?.value) + 543;
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  return month >= STUDY_YEAR_ROLLOVER_MONTH ? year : year - 1;
}

/** ชั้นปีของรุ่นตอนนี้ (ปีที่เข้า = ปี 1 · ขึ้นปีใหม่ทุก 1 เม.ย.) */
export function studyYearOf(entryYearBE: number, now = new Date()): number {
  return Math.max(1, studyCycleYearBE(now) - entryYearBE + 1);
}

/** ปี พ.ศ. ที่รุ่นนี้ขึ้นปี 5 = เริ่มกด "ฉันจบการศึกษาแล้ว" เองได้ (ตั้งแต่ 1 เม.ย. ของปีนั้น) */
export function selfGraduationOpensYearBE(entryYearBE: number): number {
  return entryYearBE + STUDY_DURATION_YEARS;
}

/** ข้อความวันเริ่มกดยืนยันจบได้ เช่น "1 เม.ย. 2570" */
export function selfGraduationOpensLabel(entryYearBE: number): string {
  return `${ROLLOVER_LABEL} ${selfGraduationOpensYearBE(entryYearBE)}`;
}

/**
 * รุ่นขึ้นปี 5 แล้วหรือยัง (ปี 5 ขึ้นไป — ผู้ใช้เลือก 15 ธ.ค. 2569) ใช้ 2 ที่ด้วยกติกาเดียว:
 * - ปุ่ม "ฉันจบการศึกษาแล้ว" ในโปรไฟล์ กดได้เมื่อ true
 * - หน้าสมัคร: รหัส 10 หลักที่ true จัดเป็นศิษย์เก่าให้อัตโนมัติ (ติ๊ก "ยังเรียนอยู่" ได้)
 * คำนวณจากปีปัจจุบันทุกครั้ง ปีหน้ารุ่นถัดไปก็เข้าเกณฑ์เอง · คนเรียนเกิน 4 ปี (ปี 6+) ยังกดเองได้ตอนจบจริง
 */
export function canSelfGraduate(entryYearBE: number | null | undefined, now = new Date()): boolean {
  return entryYearBE != null && studyYearOf(entryYearBE, now) >= STUDY_DURATION_YEARS + 1;
}
