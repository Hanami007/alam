import { pool } from '@/lib/db';

/**
 * ข้อมูลสมาชิกแบบละเอียดสำหรับแอดมิน — ป๊อปอัปรายละเอียดในหน้ารายชื่อสมาชิก + ไฟล์ Excel
 * เจ้าของเว็บขอ "ข้อมูลที่แอดมินกดดูหลังบ้านขอเยอะและละเอียดกว่านี้" (28 ธ.ค. 2569)
 *
 * แอดมินเห็นทุกฟิลด์โปรไฟล์ (ไม่ผ่าน redactPrivateFields) แต่ไม่ส่ง password_hash / session ออกไปเด็ดขาด
 *
 * ไม่มีแต้ม/เลเวล/สถิติกิจกรรม/ใช้งานล่าสุด/ประวัติการกระทำรายคน — เจ้าของเว็บให้เอาออก เพราะเสี่ยงเป็นการ
 * ประเมินพฤติกรรมผู้ใช้ (28 ธ.ค. 2569) ห้ามเพิ่มกลับโดยไม่ถามเจ้าของเว็บก่อน
 */

export interface MemberDetail {
  id: number;
  studentId: string | null;
  name: string;
  nickname: string | null;
  email: string | null;
  phone: string | null;
  facebookUrl: string | null;
  lineId: string | null;
  avatarUrl: string | null;
  bio: string | null;
  role: string;
  status: string;
  studentStatus: string | null;
  /** บทบาทที่สอง — อาจารย์/บุคลากร (teacher|staff) · ป้ายรวมคำนวณด้วย src/lib/member-roles.ts */
  staffPosition: string | null;
  /** สถานะคำขอบทบาทที่สอง: pending | approved | rejected */
  dualRoleStatus: string | null;
  generation: string | null;
  isGenerationLeader: boolean;
  admissionYear: number | null;
  expectedGraduationYear: number | null;
  /** YYYY-MM-DD (ไม่แปลงเขตเวลา) */
  birthDate: string | null;
  hometown: string | null;
  hometownRegion: string | null;
  workLocation: string | null;
  workCountry: string | null;
  company: string | null;
  position: string | null;
  careerType: string | null;
  mentorship: boolean;
  yearbookPublished: boolean;
  privacy: {
    showEmail: boolean;
    showBirthDate: boolean;
    showStudentId: boolean;
    showFacebook: boolean;
    showLineId: boolean;
    showHometownOnMap: boolean;
    showWorkplaceOnMap: boolean;
    showContactOnMap: boolean;
  };
  ssoLinked: boolean;
  verification: { status: string; source: string | null; decidedAt: string | null } | null;
  createdAt: string;
}

class MemberDetailService {
  /** รายละเอียดหลายคน — คืน Map ตาม id (คนที่ไม่พบไม่อยู่ใน Map) */
  async getDetails(ids: number[]): Promise<Map<number, MemberDetail>> {
    const out = new Map<number, MemberDetail>();
    if (ids.length === 0) return out;

    const { rows } = await pool.query(
      `SELECT u.id, u.student_id, u.name, u.nickname, u.email, u.phone, u.facebook_url, u.line_id,
              u.avatar_url, u.bio, u.role, u.status, u.student_status, u.staff_position, u.dual_role_status,
              u.admission_year,
              u.expected_graduation_year, to_char(u.birth_date, 'YYYY-MM-DD') AS birth_date,
              u.company, u.position, u.is_available_for_mentorship, u.yearbook_published,
              u.show_email, u.show_birth_date, u.show_student_id, u.show_facebook, u.show_line_id,
              u.show_hometown_on_map, u.show_workplace_on_map, u.show_contact_on_map,
              (u.sso_person_id IS NOT NULL) AS sso_linked, u.created_at,
              gen.label AS generation, (gen.leader_user_id = u.id) AS is_leader,
              home.label AS hometown, home.region AS hometown_region,
              work.label AS work_location, wc.name AS work_country, ct.label AS career_type,
              ver.status AS ver_status, ver.source AS ver_source, ver.decided_at AS ver_decided_at
       FROM ms_users u
       LEFT JOIN ms_generations gen ON gen.id = u.generation_id
       LEFT JOIN ms_locations home ON home.id = u.hometown_location_id
       LEFT JOIN ms_locations work ON work.id = u.work_location_id
       LEFT JOIN ms_countries wc ON wc.id = work.country_id
       LEFT JOIN ms_career_types ct ON ct.id = u.career_type_id
       LEFT JOIN LATERAL (
         SELECT v.status, v.source, v.decided_at FROM tr_user_verifications v
         WHERE v.user_id = u.id ORDER BY v.created_at DESC, v.id DESC LIMIT 1
       ) ver ON TRUE
       WHERE u.id = ANY($1::int[])`,
      [ids]
    );
    for (const r of rows) {
      out.set(r.id, {
        id: r.id,
        studentId: r.student_id,
        name: r.name,
        nickname: r.nickname,
        email: r.email,
        phone: r.phone,
        facebookUrl: r.facebook_url,
        lineId: r.line_id,
        avatarUrl: r.avatar_url,
        bio: r.bio,
        role: r.role,
        status: r.status,
        studentStatus: r.student_status,
        staffPosition: r.staff_position ?? null,
        dualRoleStatus: r.dual_role_status ?? null,
        generation: r.generation,
        isGenerationLeader: Boolean(r.is_leader),
        admissionYear: r.admission_year,
        expectedGraduationYear: r.expected_graduation_year,
        birthDate: r.birth_date,
        hometown: r.hometown,
        hometownRegion: r.hometown_region,
        workLocation: r.work_location,
        workCountry: r.work_country,
        company: r.company,
        position: r.position,
        careerType: r.career_type,
        mentorship: Boolean(r.is_available_for_mentorship),
        yearbookPublished: Boolean(r.yearbook_published),
        privacy: {
          showEmail: Boolean(r.show_email),
          showBirthDate: Boolean(r.show_birth_date),
          showStudentId: Boolean(r.show_student_id),
          showFacebook: Boolean(r.show_facebook),
          showLineId: Boolean(r.show_line_id),
          showHometownOnMap: Boolean(r.show_hometown_on_map),
          showWorkplaceOnMap: Boolean(r.show_workplace_on_map),
          showContactOnMap: Boolean(r.show_contact_on_map),
        },
        ssoLinked: Boolean(r.sso_linked),
        verification: r.ver_status
          ? { status: r.ver_status, source: r.ver_source, decidedAt: r.ver_decided_at ? new Date(r.ver_decided_at).toISOString() : null }
          : null,
        createdAt: new Date(r.created_at).toISOString(),
      });
    }
    return out;
  }

  /** รายละเอียดคนเดียว */
  async getDetail(id: number): Promise<MemberDetail | null> {
    return (await this.getDetails([id])).get(id) ?? null;
  }
}

export const memberDetailService = new MemberDetailService();
