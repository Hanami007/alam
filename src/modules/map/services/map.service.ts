import { pool } from '@/lib/db';
import { displayFacebook, displayLineId } from '@/lib/contact-fields';

export interface MapPoint {
  id: number;
  name: string;
  avatar_url?: string;
  position?: string;
  company?: string;
  generation?: string;
  career_type?: string;
  student_status?: string;
  province_id: number;
  province_name: string;
  region: string;
  metro: boolean;
  is_international?: boolean;
  country_code?: string;
  flag?: string;
  lat?: number;
  lng?: number;
  city?: string;
  facebook_url?: string | null;
  line_id?: string | null;
}

/** ซ่อน Facebook/LINE ที่ไม่ผ่านกฎ (ค่าเก่าที่บันทึกก่อนมีการตรวจ) — ไม่ส่งช่องทางติดต่อที่ใช้จริงไม่ได้ไปแสดง */
function withDisplayableContacts(row: MapPoint): MapPoint {
  return { ...row, facebook_url: displayFacebook(row.facebook_url), line_id: displayLineId(row.line_id) };
}

export class MapDbService {
  /**
   * ดึงรายชื่อและตำแหน่งศิษย์เก่าตามจังหวัดภูมิลำเนา (Hometown)
   */
  async getHometownDistribution(): Promise<MapPoint[]> {
    try {
      const { rows } = await pool.query(`
        SELECT 
          u.id, u.name, u.avatar_url, u.position, u.company, u.student_status,
          gen.label as generation, 
          ct.label as career_type,
          prov.id as province_id,
          prov.label as province_name,
          prov.code as province_code,
          COALESCE(prov.region, 'อื่นๆ') as region,
          prov.is_metro as metro,
          (country.code <> 'TH') as is_international,
          country.code as country_code,
          country.flag as flag,
          prov.lat, prov.lng, prov.city,
          CASE WHEN u.show_contact_on_map AND u.show_facebook THEN u.facebook_url END as facebook_url,
          CASE WHEN u.show_contact_on_map AND u.show_line_id THEN u.line_id END as line_id
        FROM ms_users u
        JOIN ms_locations prov ON prov.id = u.hometown_location_id
        JOIN ms_countries country ON country.id = prov.country_id
        LEFT JOIN ms_generations gen ON gen.id = u.generation_id
        LEFT JOIN ms_career_types ct ON ct.id = u.career_type_id
        -- แผนที่ศิษย์เก่า: ไม่แสดงบัญชีอาจารย์ (role 'teacher' จาก MJU SSO)
        -- ยกเว้นอาจารย์ที่แอดมินยืนยันรหัสนักศึกษาแล้ว = เป็นศิษย์เก่าด้วย (src/lib/member-roles.ts)
        WHERE u.show_hometown_on_map = true AND u.status = 'approved'
          AND (u.role <> 'teacher' OR u.student_id IS NOT NULL)
        ORDER BY u.id ASC
      `);
      return rows.map(withDisplayableContacts);
    } catch (err) {
      console.error('[MapDbService] getHometownDistribution error:', err);
      return [];
    }
  }

  /**
   * ดึงรายชื่อและตำแหน่งศิษย์เก่าตามสถานที่ทำงาน (Workplace)
   */
  async getWorkplaceDistribution(): Promise<MapPoint[]> {
    try {
      const { rows } = await pool.query(`
        SELECT 
          u.id, u.name, u.avatar_url, u.position, u.company, u.student_status,
          gen.label as generation, 
          ct.label as career_type,
          prov.id as province_id,
          prov.label as province_name,
          prov.code as province_code,
          COALESCE(prov.region, 'อื่นๆ') as region,
          prov.is_metro as metro,
          (country.code <> 'TH') as is_international,
          country.code as country_code,
          country.flag as flag,
          prov.lat, prov.lng, prov.city,
          CASE WHEN u.show_contact_on_map AND u.show_facebook THEN u.facebook_url END as facebook_url,
          CASE WHEN u.show_contact_on_map AND u.show_line_id THEN u.line_id END as line_id
        FROM ms_users u
        -- ที่ทำงานใช้ work_location_id อย่างเดียว — เดิม COALESCE ไปจังหวัดบ้านเกิด คนที่ไม่ได้กรอกที่ทำงาน
        -- จึงถูกปักหมุดบนแผนที่ที่ทำงานตรงจังหวัดบ้านเกิด (ข้อมูลผิด)
        JOIN ms_locations prov ON prov.id = u.work_location_id
        JOIN ms_countries country ON country.id = prov.country_id
        LEFT JOIN ms_generations gen ON gen.id = u.generation_id
        LEFT JOIN ms_career_types ct ON ct.id = u.career_type_id
        WHERE u.show_workplace_on_map = true AND u.status = 'approved'
          AND (u.role <> 'teacher' OR u.student_id IS NOT NULL) -- อาจารย์ที่ผูกรหัสแล้ว = ศิษย์เก่าด้วย
        ORDER BY u.id ASC
      `);
      return rows.map(withDisplayableContacts);
    } catch (err) {
      console.error('[MapDbService] getWorkplaceDistribution error:', err);
      return [];
    }
  }

}

export const mapDbService = new MapDbService();

