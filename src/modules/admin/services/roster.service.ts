import { pool } from '@/lib/db';

/**
 * รายชื่อนักศึกษาทางการจาก edu.mju.ac.th (PDF "รายชื่อนักศึกษา ประจำปีการศึกษา XXXX" ที่แอดมินกดพิมพ์เป็น PDF)
 *
 * เอกสารมี 4 คอลัมน์: ที่ · รหัสนักศึกษา · ชื่อ-นามสกุล · สถานะ ("รหัส : คำอธิบาย" หรือว่าง)
 * ข้อความที่ดึงจาก PDF ต่อกันเป็นแถวยาว และสระ/วรรณยุกต์บางตัวหาย (เช่น "ขาดการติดตอ")
 * จึงใช้ "เลขรหัสสถานะ" ตัดสิน ไม่ใช้คำอธิบาย
 * ชื่อ-นามสกุลเก็บไว้เทียบกับผู้สมัครในหน้าอนุมัติเท่านั้น (migration 059 — ผู้ใช้สั่ง 21 ธ.ค. 2569 · ดู roster-name.ts)
 */

export type RosterStatus = 'studying' | 'alumni';

export interface RosterRow {
  studentId: string;
  /** ชื่อ-นามสกุลตามเอกสาร (รวมคำนำหน้า · สระ/วรรณยุกต์บางตัวอาจหาย) */
  fullName: string | null;
  entryYearBE: number | null;
  statusCode: number | null;
  statusText: string | null;
}

export interface ParsedRoster {
  entryYearBE: number | null;
  program: string | null;
  rows: RosterRow[];
  warnings: string[];
}

/** สถานะที่ยังนับเป็นนักศึกษาปัจจุบัน (นอกจากช่องว่าง): 11 รักษาสภาพ — ผู้ใช้เลือก 18 ธ.ค. 2569 */
const STUDYING_CODES = new Set([11]);
/** สถานะที่ควรให้แอดมินสังเกต (นับเป็นศิษย์เก่าตามกติกา แต่ไม่เคยเข้าเรียนจริง) */
export const ROSTER_NOTE_CODES: Record<number, string> = { 76: 'ไม่มารายงานตัว (ไม่เคยเข้าเรียน)' };

/** ว่าง / 11 = นักศึกษาปัจจุบัน · สถานะอื่นทั้งหมด (จบ ลาออก พ้นสภาพ หมดสภาพ ฯลฯ) = ศิษย์เก่า */
export function classifyRosterStatus(code: number | null): RosterStatus {
  return code === null || STUDYING_CODES.has(code) ? 'studying' : 'alumni';
}

/** แถวรายชื่อ: "ลำดับ รหัส ชื่อ-นามสกุล [รหัสสถานะ : คำอธิบาย]" — บรรทัดอื่น (หัว/ท้ายกระดาษ ลิงก์ วันที่) ไม่ผ่านรูปแบบนี้ */
const ROW_RE = /^(\d{1,4})\s+(\d{10}|\d{8})(?:\s+(.*))?$/;
const STATUS_RE = /(?:^|\s)(\d{2,3})\s*:\s*(.+)$/;

/** แยกรายชื่อจากบรรทัดของ PDF 1 ฉบับ (ได้จาก extractPdfLines — ประกอบบรรทัดตามตำแหน่งบนหน้ากระดาษ) */
export function parseRosterLines(lines: string[]): ParsedRoster {
  const warnings: string[] = [];
  let entryYearBE: number | null = null;
  let program: string | null = null;
  const rows: RosterRow[] = [];
  const seen = new Set<string>();
  let lastIndex = 0;
  let outOfOrder = 0;
  let noName = 0;
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const row = line.match(ROW_RE);
    if (row) {
      const index = Number(row[1]);
      const studentId = row[2];
      if (index !== lastIndex + 1) outOfOrder++;
      lastIndex = index;
      if (seen.has(studentId)) continue;
      seen.add(studentId);
      const rest = row[3] ?? '';
      const status = rest.match(STATUS_RE);
      // ชื่อ = ข้อความก่อน "รหัสสถานะ :" · ตัดอักษรแปลกจาก PDF ทิ้ง (เหมือนชื่อสาขา)
      const fullName = (status ? rest.slice(0, status.index) : rest).replace(/[^฀-๿a-zA-Z .-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160) || null;
      if (!fullName) noName++;
      rows.push({
        studentId,
        fullName,
        entryYearBE: null,
        statusCode: status ? Number(status[1]) : null,
        statusText: status ? status[2].trim().slice(0, 160) : null,
      });
      continue;
    }
    // หัวเอกสาร — สระบางตัวหายตอนดึงข้อความ ("ประจำปการศึกษา") → จับแบบหลวม
    if (entryYearBE === null) {
      const y = line.match(/ป\S{0,3}การศึกษา\s*(\d{4})/);
      if (y) entryYearBE = Number(y[1]);
    }
    if (program === null) {
      const pm = line.match(/สาขาวิชา\s*(.+?)(?:\s*หลักสูตร.*)?$/); // บางไฟล์ไม่มีช่องว่างหลัง "สาขาวิชา"
      // ตัวการันต์ฯ บางตัวออกมาเป็นอักษรแปลก (เช่น "คอมพิวเตอร□") → เก็บเฉพาะไทย/อังกฤษ/ตัวเลข/วงเล็บ
      if (pm) program = pm[1].replace(/[^฀-๿a-zA-Z0-9 ().-]/g, '').trim().slice(0, 120) || null;
    }
  }
  for (const r of rows) r.entryYearBE = entryYearBE;
  if (!entryYearBE) warnings.push('ไม่พบปีการศึกษาในหัวเอกสาร');
  if (program && !/คอมพิวเตอร/.test(program)) warnings.push(`เอกสารนี้เป็นสาขา "${program}" ไม่ใช่วิทยาการคอมพิวเตอร์`);
  if (rows.length === 0) warnings.push('ไม่พบแถวรายชื่อในเอกสาร (ไฟล์อาจเป็นรูปภาพสแกน ไม่ใช่ PDF ที่มีตัวอักษร)');
  else if (noName > 0) warnings.push(`อ่านชื่อไม่ได้ ${noName} คน — ยังบันทึกรหัสและสถานะได้ แต่หน้าอนุมัติจะเทียบชื่อคนกลุ่มนี้ไม่ได้`);
  if (rows.length > 0 && outOfOrder > 0) warnings.push(`ลำดับที่ในเอกสารข้ามไป ${outOfOrder} ช่วง — อาจมีบางแถวอ่านไม่ได้ ตรวจจำนวนเทียบกับเอกสารก่อนบันทึก`);
  return { entryYearBE, program, rows, warnings };
}

export interface RosterChange {
  userId: number;
  name: string;
  studentId: string;
  from: RosterStatus | null;
  to: RosterStatus;
  statusText: string | null;
}

/** ตรวจ/ทำความสะอาดแถวที่ client ส่งกลับมาตอนกดยืนยัน */
export function sanitizeRosterRows(input: unknown): RosterRow[] {
  if (!Array.isArray(input)) return [];
  const out = new Map<string, RosterRow>();
  for (const r of input.slice(0, 20000)) {
    const id = String((r as RosterRow)?.studentId ?? '');
    if (!/^(\d{8}|\d{10})$/.test(id)) continue;
    const code = (r as RosterRow).statusCode;
    const year = (r as RosterRow).entryYearBE;
    const name = (r as RosterRow).fullName;
    out.set(id, {
      studentId: id,
      fullName: typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 160) || null : null,
      entryYearBE: Number.isInteger(year) && (year as number) > 2500 && (year as number) < 2700 ? (year as number) : null,
      statusCode: Number.isInteger(code) && (code as number) >= 0 && (code as number) < 1000 ? (code as number) : null,
      statusText: typeof (r as RosterRow).statusText === 'string' ? (r as RosterRow).statusText!.slice(0, 160) : null,
    });
  }
  return [...out.values()];
}

export const rosterService = {
  /** สมาชิกที่รหัสตรงกับรายชื่อ และสถานะจะเปลี่ยน */
  async previewChanges(rows: RosterRow[]): Promise<{ matched: number; changes: RosterChange[] }> {
    if (rows.length === 0) return { matched: 0, changes: [] };
    const byId = new Map(rows.map((r) => [r.studentId, r]));
    const { rows: users } = await pool.query(
      `SELECT id, name, student_id, student_status FROM ms_users WHERE student_id = ANY($1::text[]) AND role <> 'teacher'`,
      [[...byId.keys()]]
    );
    const changes: RosterChange[] = [];
    for (const u of users) {
      const r = byId.get(u.student_id)!;
      const to = classifyRosterStatus(r.statusCode);
      if (u.student_status !== to) {
        changes.push({ userId: u.id, name: u.name, studentId: u.student_id, from: u.student_status, to, statusText: r.statusText });
      }
    }
    changes.sort((a, b) => a.studentId.localeCompare(b.studentId));
    return { matched: users.length, changes };
  },

  /** บันทึกรายชื่อ (แทนของเดิมรหัสเดียวกัน) + แก้สถานะสมาชิกที่ตรงกัน + บันทึกประวัติแอดมิน */
  async apply(rows: RosterRow[], actorId: number, sourceLabels: Record<number, string | null> = {}) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO ms_student_roster (student_id, full_name, entry_year_be, status_code, status_text, source_label, imported_by, imported_at)
         SELECT x.student_id, x.full_name, x.entry_year_be, x.status_code, x.status_text, x.source_label, $2, now()
         FROM jsonb_to_recordset($1::jsonb) AS x(student_id text, full_name text, entry_year_be int, status_code int, status_text text, source_label text)
         ON CONFLICT (student_id) DO UPDATE SET
           full_name = COALESCE(EXCLUDED.full_name, ms_student_roster.full_name), -- ไฟล์ใหม่อ่านชื่อไม่ได้ → เก็บชื่อเดิมไว้
           entry_year_be = EXCLUDED.entry_year_be, status_code = EXCLUDED.status_code, status_text = EXCLUDED.status_text,
           source_label = EXCLUDED.source_label, imported_by = EXCLUDED.imported_by, imported_at = now()`,
        [
          JSON.stringify(
            rows.map((r) => ({
              student_id: r.studentId,
              full_name: r.fullName,
              entry_year_be: r.entryYearBE,
              status_code: r.statusCode,
              status_text: r.statusText,
              source_label: r.entryYearBE ? (sourceLabels[r.entryYearBE] ?? null) : null,
            }))
          ),
          actorId,
        ]
      );
      const { rows: changed } = await client.query(
        `UPDATE ms_users u
         SET student_status = CASE WHEN r.status_code IS NULL OR r.status_code = ANY($2::int[]) THEN 'studying' ELSE 'alumni' END
         FROM ms_student_roster r, (SELECT id, student_status AS previous FROM ms_users) old
         WHERE r.student_id = u.student_id AND old.id = u.id AND u.role <> 'teacher'
           AND r.student_id = ANY($1::text[])
           AND u.student_status IS DISTINCT FROM CASE WHEN r.status_code IS NULL OR r.status_code = ANY($2::int[]) THEN 'studying' ELSE 'alumni' END
         RETURNING u.id, u.name, old.previous, u.student_status`,
        [rows.map((r) => r.studentId), [...STUDYING_CODES]]
      );
      // บันทึก audit ของทุกคนที่สถานะเปลี่ยนในคำสั่งเดียว (เดิม INSERT ทีละคนในลูป — นำเข้าทั้งรุ่นได้หลายร้อยรอบ)
      if (changed.length > 0) {
        await client.query(
          `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
           SELECT $1, 'set_student_status', 'user', t.id, t.meta::jsonb
           FROM unnest($2::int[], $3::text[]) AS t(id, meta)`,
          [
            actorId,
            changed.map((c) => c.id),
            changed.map((c) => JSON.stringify({ name: c.name, from: c.previous, to: c.student_status, source: 'roster' })),
          ]
        );
      }
      const years = [...new Set(rows.map((r) => r.entryYearBE).filter(Boolean))].sort();
      await client.query(
        `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
         VALUES ($1, 'import_student_roster', NULL, NULL, $2)`, // target_type มี CHECK (user/post/…) → ไม่ระบุ
        [actorId, JSON.stringify({ rows: rows.length, years, membersUpdated: changed.length })]
      );
      await client.query('COMMIT');
      return { saved: rows.length, membersUpdated: changed.length };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  /** สรุปรายชื่อที่นำเข้าแล้วรายปีเข้า */
  async summary() {
    const { rows } = await pool.query(
      `SELECT entry_year_be,
              count(*)::int AS total,
              count(*) FILTER (WHERE status_code IS NULL OR status_code = ANY($1::int[]))::int AS studying,
              max(imported_at) AS imported_at,
              max(source_label) AS source_label
       FROM ms_student_roster GROUP BY entry_year_be ORDER BY entry_year_be DESC NULLS LAST`,
      [[...STUDYING_CODES]]
    );
    return rows.map((r) => ({
      entryYearBE: r.entry_year_be,
      total: r.total,
      studying: r.studying,
      alumni: r.total - r.studying,
      importedAt: r.imported_at,
      sourceLabel: r.source_label,
    }));
  },

  /**
   * ตอนสมัคร: ถ้ารหัสอยู่ในรายชื่อ → สถานะตามรายชื่อ · ถ้าปีเข้านั้นนำเข้ารายชื่อแล้วแต่ไม่พบรหัส → notFound
   * (ปีที่ยังไม่นำเข้า = ไม่รู้ ไม่ติดธง)
   */
  async lookup(studentId: string, entryYearBE: number | null): Promise<{ status: RosterStatus | null; notFound: boolean; statusText: string | null }> {
    try {
      const { rows } = await pool.query(
        `SELECT status_code, status_text FROM ms_student_roster WHERE student_id = $1`,
        [studentId]
      );
      if (rows[0]) return { status: classifyRosterStatus(rows[0].status_code), notFound: false, statusText: rows[0].status_text };
      if (!entryYearBE) return { status: null, notFound: false, statusText: null };
      const { rows: covered } = await pool.query(`SELECT 1 FROM ms_student_roster WHERE entry_year_be = $1 LIMIT 1`, [entryYearBE]);
      return { status: null, notFound: covered.length > 0, statusText: null };
    } catch (err) {
      // ตารางยังไม่มี (ยังไม่รัน migration) หรือ DB มีปัญหา → สมัครต่อได้ตามกติกาเดิม
      console.error('[rosterService] lookup error:', err);
      return { status: null, notFound: false, statusText: null };
    }
  },
};
