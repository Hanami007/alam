import { createHmac, randomBytes } from 'crypto';
import { pool } from '@/lib/db';

/**
 * ข้อมูลเพื่อการวิจัย (ช่วงเก็บข้อมูล 15 ธ.ค. 2569 – 13 ม.ค. 2570)
 *
 * เหตุการณ์ส่วนใหญ่บันทึกเองด้วย trigger log_research_event() (migration 049) — ไฟล์นี้ดูแลส่วนที่เหลือ:
 *  - "เข้าใช้ระบบ" ทุกครั้งที่เปิดระบบ (ไม่ใช่แค่ตอนกรอกรหัสผ่าน — session อยู่ได้ 30 วัน)
 *  - เช็กความพร้อมตามเช็กลิสต์ + ยอดรายวัน (แท็บสถิติระบบของแอดมิน)
 *  - ส่งออก Excel แบบไม่ระบุตัวตน: ผู้ใช้เป็นรหัสสุ่มคงที่ ไม่มีชื่อ อีเมล วันเกิด หรือข้อความ
 */

/** เปิดระบบซ้ำภายในช่วงนี้นับเป็นการเข้าใช้ครั้งเดียว (กันแท็บหลายอัน/เปลี่ยนหน้าแล้วข้อมูลท่วม) */
export const VISIT_DEDUPE_MINUTES = 30;
export const RESEARCH_PERIOD = { start: '2026-12-15', end: '2027-01-13' } as const;
export const RESEARCH_TZ = 'Asia/Bangkok';
/** ตารางต้นทางที่ต้องมี trigger log_research_event ครบ (ดู migration 049) */
const EXPECTED_TRIGGERS = 13;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface EventTypeInfo {
  code: string;
  label: string;
  hasRecipient: boolean;
  isSocialReward: boolean;
}

export type CheckStatus = 'ok' | 'warn' | 'fail';

export interface ReadinessCheck {
  key: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface ResearchOverview {
  serverNow: string;
  period: typeof RESEARCH_PERIOD;
  checks: ReadinessCheck[];
  types: EventTypeInfo[];
  daily: { date: string; activeUsers: number; counts: Record<string, number> }[];
  totalEvents: number;
}

/** ช่วงวันที่ (เวลาไทย) → เงื่อนไข created_at — to รวมทั้งวัน */
const RANGE_SQL = `created_at >= ($1::date)::timestamp AT TIME ZONE '${RESEARCH_TZ}'
  AND created_at < ($2::date + 1)::timestamp AT TIME ZONE '${RESEARCH_TZ}'`;

function bangkokToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: RESEARCH_TZ }).format(new Date());
}

export function normalizeRange(from?: string | null, to?: string | null): { from: string; to: string } {
  const today = bangkokToday();
  const f = from && ISO_DATE.test(from) ? from : RESEARCH_PERIOD.start;
  const t = to && ISO_DATE.test(to) ? to : today < RESEARCH_PERIOD.end ? today : RESEARCH_PERIOD.end;
  return f <= t ? { from: f, to: t } : { from: t, to: f };
}

export class ResearchService {
  /** บันทึก "เข้าใช้ระบบ" — คืน true ถ้าบันทึกครั้งใหม่ (false = เพิ่งบันทึกไปภายใน 30 นาที) */
  async logVisit(userId: number): Promise<boolean> {
    const { rows } = await pool.query(
      `INSERT INTO tr_event_logs (actor_id, event_type)
       SELECT $1, 'visit'
       WHERE NOT EXISTS (
         SELECT 1 FROM tr_event_logs
         WHERE actor_id = $1 AND event_type = 'visit' AND created_at > now() - make_interval(mins => $2)
       )
       RETURNING id`,
      [userId, VISIT_DEDUPE_MINUTES]
    );
    return rows.length > 0;
  }

  async getEventTypes(): Promise<EventTypeInfo[]> {
    const { rows } = await pool.query(
      `SELECT code, label, has_recipient, is_social_reward FROM ms_event_types ORDER BY sort_order`
    );
    return rows.map((r) => ({ code: r.code, label: r.label, hasRecipient: r.has_recipient, isSocialReward: r.is_social_reward }));
  }

  /** ยอดรายวัน (เวลาไทย) ต่อประเภท + จำนวนผู้ใช้ที่มีเหตุการณ์ในวันนั้น */
  async getDailyCounts(from: string, to: string): Promise<ResearchOverview['daily']> {
    const [{ rows: counts }, { rows: active }] = await Promise.all([
      pool.query(
        `SELECT to_char(created_at AT TIME ZONE '${RESEARCH_TZ}', 'YYYY-MM-DD') AS day, event_type, count(*)::int AS n
         FROM tr_event_logs WHERE ${RANGE_SQL} GROUP BY 1, 2`,
        [from, to]
      ),
      pool.query(
        `SELECT to_char(created_at AT TIME ZONE '${RESEARCH_TZ}', 'YYYY-MM-DD') AS day, count(DISTINCT actor_id)::int AS n
         FROM tr_event_logs WHERE ${RANGE_SQL} AND actor_id IS NOT NULL GROUP BY 1`,
        [from, to]
      ),
    ]);
    const days: ResearchOverview['daily'] = [];
    for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
      const day = d.toISOString().slice(0, 10);
      const c: Record<string, number> = {};
      for (const r of counts) if (r.day === day) c[r.event_type] = r.n;
      days.push({ date: day, activeUsers: active.find((r) => r.day === day)?.n ?? 0, counts: c });
    }
    return days;
  }

  /** เช็กลิสต์ "ระบบพร้อมหรือยัง" (สไลด์ 5) แบบสด */
  async getReadiness(): Promise<ReadinessCheck[]> {
    const q = async <T = Record<string, number>>(sql: string): Promise<T> => (await pool.query(sql)).rows[0] as T;
    const [visit, triggers, recipients, social, gens, points, exported] = await Promise.all([
      q(`SELECT count(*)::int AS n, count(DISTINCT actor_id)::int AS users FROM tr_event_logs
         WHERE event_type = 'visit' AND created_at > now() - interval '24 hours'`),
      q(`SELECT count(*)::int AS n FROM pg_trigger WHERE tgname LIKE '%\\_research\\_event' AND NOT tgisinternal`),
      q(`SELECT count(*)::int AS total, count(e.recipient_id)::int AS with_recipient
         FROM tr_event_logs e JOIN ms_event_types t ON t.code = e.event_type
         WHERE t.has_recipient AND e.created_at > now() - interval '7 days'`),
      pool.query(
        `SELECT t.label, count(e.id)::int AS n FROM ms_event_types t
         LEFT JOIN tr_event_logs e ON e.event_type = t.code AND e.created_at > now() - interval '7 days'
         WHERE t.is_social_reward GROUP BY t.code, t.label, t.sort_order ORDER BY t.sort_order`
      ),
      q(`SELECT count(*) FILTER (WHERE role = 'alumni' AND generation_id IS NULL)::int AS no_gen,
                count(*) FILTER (WHERE role = 'teacher')::int AS teachers,
                count(*) FILTER (WHERE role = 'alumni')::int AS members
         FROM ms_users WHERE status = 'approved'`),
      q(`SELECT count(*)::int AS n FROM ms_users u
         WHERE u.total_points <> COALESCE((SELECT SUM(points) FROM tr_point_transactions t WHERE t.user_id = u.id), 0)
            OR u.lifetime_points <> COALESCE((SELECT SUM(t.points) FROM tr_point_transactions t
                 JOIN ms_point_reasons r ON r.code = t.reason WHERE t.user_id = u.id AND r.counts_toward_lifetime), 0)`),
      q(`SELECT max(created_at) AS at FROM tr_audit_logs WHERE action = 'export_research_data'`) as Promise<{ at: Date | null }>,
    ]);

    const socialRows = social.rows as { label: string; n: number }[];
    const unused = socialRows.filter((r) => r.n === 0).map((r) => r.label);
    const fmt = (d: Date) => d.toLocaleString('th-TH', { timeZone: RESEARCH_TZ, dateStyle: 'medium', timeStyle: 'short' });

    return [
      {
        key: 'visit',
        label: 'บันทึก "เข้าใช้ระบบ" ทุกครั้งที่เปิดระบบ',
        status: visit.n > 0 ? 'ok' : 'warn',
        detail: visit.n > 0 ? `24 ชม. ล่าสุด ${visit.n} ครั้ง จาก ${visit.users} คน` : 'ยังไม่มีการเข้าใช้ใน 24 ชม. ล่าสุด — ลองเปิดระบบด้วยบัญชีใดก็ได้แล้วรีเฟรช',
      },
      {
        key: 'recipient',
        label: 'ทุกปฏิสัมพันธ์บันทึกผู้รับ',
        status: triggers.n >= EXPECTED_TRIGGERS ? 'ok' : 'fail',
        detail:
          triggers.n >= EXPECTED_TRIGGERS
            ? `ตัวบันทึกครบ ${triggers.n}/${EXPECTED_TRIGGERS} ตาราง · ` +
              (recipients.total
                ? `7 วันล่าสุดมีผู้รับ ${recipients.with_recipient}/${recipients.total} รายการ (ที่เหลือคือทำกับตัวเอง)`
                : 'ยังไม่มีปฏิสัมพันธ์ใน 7 วันล่าสุด')
            : `ตัวบันทึกไม่ครบ (${triggers.n}/${EXPECTED_TRIGGERS}) — ตรวจว่ารัน migration 049 แล้ว`,
      },
      {
        key: 'social',
        label: 'บันทึกรางวัลทางสังคมครบ 5 ประเภท',
        status: triggers.n >= EXPECTED_TRIGGERS ? 'ok' : 'fail',
        detail: `7 วันล่าสุด: ${socialRows.map((r) => `${r.label} ${r.n}`).join(' · ')}${unused.length ? ` — ยังไม่มีคนใช้: ${unused.join(', ')}` : ''}`,
      },
      {
        key: 'generation',
        label: 'ผู้ใช้ทุกคนมีข้อมูลรุ่นและสถานะ',
        status: gens.no_gen === 0 ? 'ok' : 'warn',
        detail:
          (gens.no_gen === 0 ? `สมาชิก ${gens.members} คนมีรุ่นครบ` : `สมาชิก ${gens.no_gen} จาก ${gens.members} คนยังไม่มีรุ่น — แก้ในรายชื่อสมาชิก`) +
          (gens.teachers ? ` · อาจารย์ ${gens.teachers} คนไม่มีรุ่นโดยออกแบบ` : ''),
      },
      {
        key: 'time',
        label: 'วันเวลาระบุเขตเวลาไทย และนาฬิกาเซิร์ฟเวอร์ตรง',
        status: 'ok',
        detail: `เก็บเวลาแบบมีเขตเวลา ส่งออกเป็นเวลาไทย · เวลาเซิร์ฟเวอร์ตอนนี้ ${fmt(new Date())} (หน้าเว็บเทียบกับนาฬิกาเครื่องคุณให้)`,
      },
      {
        key: 'points',
        label: 'แต้มสะสมตรงกับประวัติแต้ม',
        status: points.n === 0 ? 'ok' : 'fail',
        detail: points.n === 0 ? 'ทุกบัญชีตรงกับประวัติแต้ม' : `${points.n} บัญชีไม่ตรงกับประวัติแต้ม`,
      },
      {
        key: 'notice',
        label: 'แจ้งการใช้ข้อมูลเพื่อการวิจัยแบบไม่ระบุตัวตน',
        status: 'ok',
        detail: 'แจ้งในข้อยินยอมที่ต้องติ๊กตอนสมัคร (รวมกับการยินยอมให้ตรวจสอบตัวตน) — สมาชิกที่สมัครก่อนหน้านี้ไม่ได้เห็นข้อความนี้',
      },
      {
        key: 'export',
        label: 'ดึงข้อมูล แปลงรหัส และส่งออกได้',
        status: exported.at ? 'ok' : 'warn',
        detail: exported.at ? `ส่งออกล่าสุด ${fmt(new Date(exported.at))}` : 'ยังไม่เคยส่งออก — กด "ส่งออก Excel" ทดลองกับข้อมูล 2–3 วันแรก',
      },
    ];
  }

  async getOverview(from?: string | null, to?: string | null): Promise<ResearchOverview> {
    const range = normalizeRange(from, to);
    const [checks, types, daily, total] = await Promise.all([
      this.getReadiness(),
      this.getEventTypes(),
      this.getDailyCounts(range.from, range.to),
      pool.query(`SELECT count(*)::int AS n FROM tr_event_logs`),
    ]);
    return { serverNow: new Date().toISOString(), period: RESEARCH_PERIOD, checks, types, daily, totalEvents: total.rows[0].n };
  }

  /** ความลับสำหรับสร้างรหัสสุ่มคงที่ — สร้างครั้งแรกที่ส่งออก แล้วใช้ตัวเดิมตลอด (รหัสผู้ใช้เหมือนเดิมทุกไฟล์) */
  private async codeSecret(): Promise<string> {
    await pool.query(
      `INSERT INTO sys_settings (key, value) VALUES ('research_code_secret', $1) ON CONFLICT (key) DO NOTHING`,
      [randomBytes(32).toString('hex')]
    );
    const { rows } = await pool.query(`SELECT value FROM sys_settings WHERE key = 'research_code_secret'`);
    return rows[0].value;
  }

  /** user id → รหัสสุ่มคงที่ เช่น U7F3A2C (HMAC — ย้อนกลับเป็น id ไม่ได้ถ้าไม่มีความลับ) */
  async pseudonymizer(userIds: number[]): Promise<(id: number | null) => string> {
    const secret = await this.codeSecret();
    let len = 6;
    const make = (id: number) => 'U' + createHmac('sha256', secret).update(String(id)).digest('hex').slice(0, len).toUpperCase();
    // ชนกันโอกาสต่ำมาก แต่ถ้าชนในชุดนี้ ขยายความยาวรหัสจนไม่ชน
    while (new Set(userIds.map(make)).size !== new Set(userIds).size && len < 16) len += 2;
    const cache = new Map<number, string>();
    return (id) => {
      if (id == null) return '';
      if (!cache.has(id)) cache.set(id, make(id));
      return cache.get(id)!;
    };
  }

  /** ข้อมูลดิบสำหรับไฟล์ส่งออก (ไม่มีข้อมูลระบุตัวตน) */
  async getExportRows(from: string, to: string) {
    const [{ rows: events }, { rows: users }, types] = await Promise.all([
      pool.query(
        `SELECT e.id, e.actor_id, e.recipient_id, e.event_type, e.reference_id,
                to_char(e.created_at AT TIME ZONE '${RESEARCH_TZ}', 'YYYY-MM-DD') AS day,
                to_char(e.created_at AT TIME ZONE '${RESEARCH_TZ}', 'HH24:MI:SS') AS time
         FROM tr_event_logs e WHERE ${RANGE_SQL.replace(/created_at/g, 'e.created_at')} ORDER BY e.created_at, e.id`,
        [from, to]
      ),
      pool.query(
        // ไฟล์วิจัยไม่ระบุตัวตน: อาจารย์มีน้อยคน ถ้าใส่รุ่น (อาจารย์ที่ผูกรหัสศิษย์เก่า) จะชี้ตัวคนได้ — ไม่ส่งรุ่นของบัญชีอาจารย์
        // (ใช้ทั้งชีต users และคอลัมน์รุ่นในชีต events) และไม่แยกบทบาทที่สองด้วยเหตุผลเดียวกัน
        `SELECT u.id, u.role, u.student_status,
                CASE WHEN u.role = 'teacher' THEN NULL ELSE g.gen_number END AS gen_number,
                to_char(u.created_at AT TIME ZONE '${RESEARCH_TZ}', 'YYYY-MM-DD') AS registered
         FROM ms_users u LEFT JOIN ms_generations g ON g.id = u.generation_id
         WHERE u.status = 'approved' ORDER BY u.id`
      ),
      this.getEventTypes(),
    ]);
    const ids = new Set<number>(users.map((u) => u.id));
    for (const e of events) {
      if (e.actor_id) ids.add(e.actor_id);
      if (e.recipient_id) ids.add(e.recipient_id);
    }
    const code = await this.pseudonymizer([...ids]);
    return { events, users, types, code };
  }

  async logExport(actorId: number, from: string, to: string, events: number) {
    await pool.query(
      `INSERT INTO tr_audit_logs (actor_id, action, metadata) VALUES ($1, 'export_research_data', $2)`,
      [actorId, JSON.stringify({ from, to, events })]
    );
  }
}

export const researchService = new ResearchService();
