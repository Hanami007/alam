import type { PoolClient } from 'pg';
import { pool } from '@/lib/db';
import { cached, CACHE_KEYS, invalidateCache } from '@/lib/server-cache';
import type { ParsedStudentId } from '@/lib/student-id';

// แคช 10 นาที: จังหวัด/สายงานไม่มีโค้ดไหนแก้ (มาจาก migration) · รุ่นถูกล้างแคชทันทีตอนสมัครสร้างรุ่นใหม่
// (api/auth/register) และตอนซิงก์รุ่นจาก NAS (nas/catalog.service) — ดู invalidateCache(CACHE_KEYS.generations)
const LOOKUP_TTL_MS = 10 * 60 * 1000;

/**
 * ข้อมูลอ้างอิงที่ใช้ร่วมกันหลายโมดูล (รุ่น / สถานที่ / สายงาน)
 * คงไว้เป็น shared service ใน src/services/db แทนที่จะผูกกับโมดูลใดโมดูลหนึ่ง
 * เพราะถูกใช้ข้าม feature หลายจุด (register, search, map, feed ฯลฯ)
 *
 * ตาราง master แยกหมวด (migration 1750000032000): ms_generations, ms_locations + ms_countries, ms_career_types
 * รูปแบบที่ส่งให้หน้าเว็บคงเดิม (เช่น generations[].extra.gen_number) หน้าเว็บจึงไม่ต้องแก้
 */
export class LookupDbService {
  /** ดึงรุ่นทั้งหมดสำหรับ dropdown filter */
  async getGenerations() {
    return cached(CACHE_KEYS.generations, LOOKUP_TTL_MS, () => this.loadGenerations());
  }

  private async loadGenerations() {
    const { rows } = await pool.query(
      `SELECT id, code, label,
              jsonb_build_object(
                'gen_number', gen_number, 'entry_year_be', entry_year_be, 'prefix', student_id_prefix,
                'year_start', year_start, 'year_end', year_end
              ) AS extra
       FROM ms_generations
       ORDER BY COALESCE(gen_number, id) DESC`
    );
    return rows;
  }

  /** ดึงจังหวัดและเมืองต่างประเทศทั้งหมด พร้อม region, metro flag และข้อมูลประเทศ */
  async getAllProvinces() {
    return cached(CACHE_KEYS.locations, LOOKUP_TTL_MS, () => this.loadProvinces());
  }

  private async loadProvinces() {
    const { rows } = await pool.query(
      `SELECT l.id, l.code, l.label,
              COALESCE(l.region, 'อื่นๆ') AS region,
              l.is_metro AS metro,
              (c.code <> 'TH') AS is_international,
              c.code AS country_code,
              c.flag,
              l.lat, l.lng, l.city
       FROM ms_locations l
       JOIN ms_countries c ON c.id = l.country_id
       ORDER BY (c.code <> 'TH'), l.label`
    );
    return rows;
  }

  /** ดึง career types สำหรับ dropdown */
  async getCareerTypes() {
    return cached(CACHE_KEYS.careerTypes, LOOKUP_TTL_MS, async () => {
      const { rows } = await pool.query(`SELECT id, code, label FROM ms_career_types ORDER BY label`);
      return rows;
    });
  }

  /**
   * id รุ่นของรหัสนักศึกษา (คำนวณจากรหัสฝั่ง server เสมอ) — ยังไม่มีรุ่นนี้ในระบบ (รุ่นใหม่ที่ยังไม่เคยมีใครสมัคร) สร้างให้ทันที
   * แทนที่จะปล่อยให้สมัครไม่ได้แล้วต้องรอโปรแกรมเมอร์มา insert เพิ่มด้วยมือทุกปี
   * ใช้ทั้งหน้าสมัคร (api/auth/register) และแอดมินยืนยันรหัสนักศึกษาของอาจารย์ (admin.service decideDualRole)
   * db = client ของ transaction ที่เรียก (ไม่ส่ง = pool)
   * opts.invalidate = false: ผู้เรียกที่อยู่ใน transaction ล้างแคชรุ่นเองหลัง COMMIT
   *   (ล้างก่อน COMMIT แล้วมีคนโหลดรุ่นแทรก = แคชได้รายการเก่าที่ยังไม่มีรุ่นใหม่ ค้างไป 10 นาที)
   * (10 หลัก: 66xxxxxxxx → รุ่น 29, 8 หลัก: 47xxxxxx → รุ่น 10)
   */
  async resolveGenerationId(
    parsed: ParsedStudentId,
    db: Pick<PoolClient, 'query'> = pool,
    opts: { invalidate?: boolean } = {}
  ): Promise<number> {
    const genNumber = parsed.generationNumber;
    const genCode = `gen-${genNumber}`;
    const { rows } = await db.query(`SELECT id FROM ms_generations WHERE code = $1 LIMIT 1`, [genCode]);
    if (rows.length > 0) return rows[0].id;

    // ON CONFLICT กันแถวซ้ำกรณีมีคนรุ่นเดียวกันสมัครพร้อมกันหลายคน (race condition)
    const { rows: created } = await db.query(
      `INSERT INTO ms_generations (code, label, gen_number, entry_year_be, student_id_prefix, year_start, year_end)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (code) DO UPDATE SET code = EXCLUDED.code
       RETURNING id`,
      [
        genCode,
        `รุ่น ${genNumber}`,
        genNumber,
        parsed.entryYearBE,
        String(genNumber + 37),
        parsed.entryYearBE - 543,
        parsed.entryYearBE - 543 + 4,
      ]
    );
    if (opts.invalidate !== false) invalidateCache(CACHE_KEYS.generations); // รุ่นใหม่ต้องขึ้นในตัวเลือกทันที
    return created[0].id;
  }
}

export const lookupDbService = new LookupDbService();
