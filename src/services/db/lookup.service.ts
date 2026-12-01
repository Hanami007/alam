import { pool } from '@/lib/db';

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
    const { rows } = await pool.query(`SELECT id, code, label FROM ms_career_types ORDER BY label`);
    return rows;
  }
}

export const lookupDbService = new LookupDbService();
