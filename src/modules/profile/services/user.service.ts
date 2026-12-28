import { pool } from '@/lib/db';
import { normalizePhone } from '@/lib/phone';
import { normalizeFacebook, normalizeLineId } from '@/lib/contact-fields';
import { checkLength } from '@/lib/field-limits';
import { deleteAvatarFile, saveOwnAvatar } from '@/lib/upload-storage';
import { leaderService } from '@/modules/member/services/leader.service';
import { canSelfGraduate, selfGraduationOpensLabel } from '@/lib/student-id';

export interface UserProfileData {
  id: number;
  /** รุ่นที่เป็นหัวหน้ารุ่นอยู่ (null = ไม่ได้เป็น) — ดู leader.service */
  leaderGeneration: { id: number; label: string } | null;
  studentId: string | null;
  email: string;
  name: string;
  nickname: string | null;
  role: string;
  status: string;
  studentStatus: string;
  expectedGraduationYear?: number | null;
  generationEntryYear?: number | null;
  totalPoints: number;
  lifetimePoints: number;
  avatarUrl: string | null;
  company: string | null;
  position: string | null;
  bio: string | null;
  generation: string | null;
  generationOptionId: number | null;
  province: string | null;
  provinceOptionId: number | null;
  workProvince: string | null;
  workProvinceId: number | null;
  careerType: string | null;
  careerOptionId: number | null;
  showHometownOnMap: boolean;
  showWorkplaceOnMap: boolean;
  isAvailableForMentorship: boolean;
  birthDate: string | null;
  facebookUrl: string | null;
  lineId: string | null;
  /** แอดมินและเจ้าของบัญชีเห็นเท่านั้น — redactPrivateFields ซ่อนเสมอ */
  phone: string | null;
  showContactOnMap: boolean;
  showEmail: boolean;
  showBirthDate: boolean;
  showStudentId: boolean;
  showFacebook: boolean;
  showLineId: boolean;
  createdAt: string;
  /**
   * บทบาทที่สอง (migration 063 · src/lib/member-roles.ts) — คนอื่นเห็นเฉพาะที่ยืนยันแล้ว (redactPrivateFields)
   * staffPosition: อาจารย์/บุคลากร · dualRoleStatus: สถานะบทบาทที่สอง · pendingStudentId: รหัสที่อาจารย์ขอผูก
   */
  staffPosition: string | null;
  dualRoleStatus: string | null;
  pendingStudentId: string | null;
  /** มีรหัสนักศึกษาผูกอยู่ — ใช้ตัดสินป้ายศิษย์เก่าของอาจารย์ (studentId อาจถูกซ่อนตามการตั้งค่า) */
  hasStudentId: boolean;
}

/** ฟิลด์ข้อมูลส่วนตัวที่เจ้าของเลือกเปิด/ปิดได้ทีละฟิลด์ (ไอคอนเขียว/แดง) */
export const PRIVATE_FIELD_FLAGS = {
  showEmail: 'show_email',
  showBirthDate: 'show_birth_date',
  showStudentId: 'show_student_id',
  showFacebook: 'show_facebook',
  showLineId: 'show_line_id',
  showHometownOnMap: 'show_hometown_on_map',
  showWorkplaceOnMap: 'show_workplace_on_map',
  showContactOnMap: 'show_contact_on_map',
} as const;
export type PrivacyFlag = keyof typeof PRIVATE_FIELD_FLAGS;
export type PrivacySettings = Partial<Record<PrivacyFlag, boolean>>;

/**
 * ตัดข้อมูลส่วนตัวที่เจ้าของปิดไว้ออกจากโปรไฟล์ก่อนส่งให้คนอื่นดู
 * (เจ้าของและแอดมินเห็นครบ) — เดิม /api/user/profile?id= ส่งอีเมล วันเกิด และช่องทางติดต่อ
 * ของทุกคนให้ผู้ใช้ทุกคนโดยไม่สนการตั้งค่า
 */
export function redactPrivateFields<T extends Record<string, any>>(
  profile: T,
  privacy: Pick<UserProfileData, 'showEmail' | 'showBirthDate' | 'showStudentId' | 'showFacebook' | 'showLineId'>
): T {
  const out: Record<string, any> = { ...profile };
  if (!privacy.showEmail) out.email = null;
  if (!privacy.showBirthDate) out.birthDate = null;
  if (!privacy.showStudentId) out.studentId = null;
  if (!privacy.showFacebook) out.facebookUrl = null;
  if (!privacy.showLineId) out.lineId = null;
  // เบอร์โทรไม่มี toggle ให้เปิด — คนอื่นไม่เห็นเลย (แอดมิน/เจ้าของไม่ผ่านฟังก์ชันนี้)
  out.phone = null;
  // บทบาทที่สอง: คนอื่นเห็นเฉพาะที่แอดมินยืนยันแล้ว — คำขอที่รอ/ไม่ผ่าน และรหัสที่อาจารย์ขอผูก เป็นของเจ้าของกับแอดมิน
  out.pendingStudentId = null;
  if (out.dualRoleStatus !== 'approved') {
    out.dualRoleStatus = null;
    // ตำแหน่งของศิษย์เก่ายังไม่ถูกยืนยัน = ไม่แสดง · อาจารย์เลือกตำแหน่งเองได้ (ไม่ต้องยืนยัน) จึงคงไว้
    if (out.role !== 'teacher') out.staffPosition = null;
  }
  return out as T;
}

export interface ActivityLogEntry {
  id: number;
  points: number;
  reason: string;
  description: string;
  created_at: string;
}

/**
 * id ตัวเลือก (จังหวัด/อาชีพ) จากฟอร์ม: ว่าง = ไม่เลือก (NULL)
 * เดิมใช้ Number('') = 0 แล้วชน foreign key ได้ error 500 ตอนผู้ใช้ล้างช่องที่เลือกไว้
 */
function optionalId(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new Error('ข้อมูลตัวเลือกไม่ถูกต้อง');
  return n;
}

export class UserDbService {
  /**
   * ดึงข้อมูลโปรไฟล์ผู้ใช้ตาม ID
   */
  async getUserProfile(userId: number): Promise<UserProfileData | null> {
    const { rows } = await pool.query(`
      SELECT
        u.id, u.student_id, u.email, u.name, u.nickname, u.role, u.status, u.student_status,
        u.expected_graduation_year, u.total_points, u.lifetime_points, u.avatar_url, u.company, u.position, u.bio,
        u.show_hometown_on_map, u.show_workplace_on_map, u.is_available_for_mentorship, to_char(u.birth_date, 'YYYY-MM-DD') AS birth_date, u.created_at,
        u.generation_id, u.hometown_location_id, u.work_location_id, u.career_type_id,
        u.facebook_url, u.line_id, u.phone, u.show_contact_on_map,
        u.show_email, u.show_birth_date, u.show_student_id, u.show_facebook, u.show_line_id,
        u.staff_position, u.dual_role_status, u.pending_student_id,
        gen.label as generation,
        gen.entry_year_be as generation_entry_year,
        prov.label as province,
        work_prov.label as work_province,
        ct.label as career_type
      FROM ms_users u
      LEFT JOIN ms_generations gen ON gen.id = u.generation_id
      LEFT JOIN ms_locations prov ON prov.id = u.hometown_location_id
      LEFT JOIN ms_locations work_prov ON work_prov.id = u.work_location_id
      LEFT JOIN ms_career_types ct ON ct.id = u.career_type_id
      WHERE u.id = $1
    `, [userId]);

    if (rows.length === 0) return null;
    const r = rows[0];

    return {
      id: r.id,
      studentId: r.student_id,
      email: r.email,
      name: r.name,
      nickname: r.nickname,
      role: r.role,
      status: r.status,
      studentStatus: r.student_status,
      expectedGraduationYear: r.expected_graduation_year,
      // ปีที่รุ่นเข้าศึกษา — หน้าโปรไฟล์ใช้ตัดสินว่ากด "ฉันจบการศึกษาแล้ว" ได้หรือยัง (ปี 5 ขึ้นไป)
      generationEntryYear: r.generation_entry_year ?? null,
      totalPoints: r.total_points,
      lifetimePoints: r.lifetime_points,
      avatarUrl: r.avatar_url,
      company: r.company,
      position: r.position,
      bio: r.bio,
      generation: r.generation,
      generationOptionId: r.generation_id,
      province: r.province,
      provinceOptionId: r.hometown_location_id,
      workProvince: r.work_province,
      workProvinceId: r.work_location_id,
      careerType: r.career_type,
      careerOptionId: r.career_type_id,
      showHometownOnMap: r.show_hometown_on_map,
      showWorkplaceOnMap: r.show_workplace_on_map,
      isAvailableForMentorship: Boolean(r.is_available_for_mentorship),
      birthDate: r.birth_date,
      facebookUrl: r.facebook_url,
      lineId: r.line_id,
      phone: r.phone,
      showContactOnMap: Boolean(r.show_contact_on_map),
      showEmail: Boolean(r.show_email),
      showBirthDate: Boolean(r.show_birth_date),
      showStudentId: Boolean(r.show_student_id),
      showFacebook: Boolean(r.show_facebook),
      showLineId: Boolean(r.show_line_id),
      createdAt: r.created_at,
      staffPosition: r.staff_position ?? null,
      dualRoleStatus: r.dual_role_status ?? null,
      pendingStudentId: r.pending_student_id ?? null,
      hasStudentId: Boolean(r.student_id),
      leaderGeneration: await leaderService.getLeaderGeneration(r.id),
    };
  }

  /**
   * ประวัติกิจกรรมของผู้ใช้ (หน้าโปรไฟล์ → /api/user/activity) — อ่านจากสมุดแต้มที่เดียว
   * เห็นทุกรายการที่ได้/ใช้แต้ม ชื่อรายการจาก ms_point_reasons ต่อท้ายด้วยชื่อโพสต์/โพล/รุ่นที่อ้างถึง (ถ้ายังมีอยู่)
   */
  async getActivityLogs(userId: number): Promise<ActivityLogEntry[]> {
    const { rows } = await pool.query(`
      SELECT t.id, t.points, t.reason, t.created_at,
             CASE WHEN g.id IS NOT NULL THEN r.label || ' ' || g.gen_number  -- "ตอบคำถามปลดล็อกคลังภาพรุ่น 28"
                  ELSE r.label || COALESCE(': ' || COALESCE(p.title, pl.question), '') END AS description
      FROM tr_point_transactions t
      JOIN ms_point_reasons r ON r.code = t.reason
      LEFT JOIN tr_posts p ON t.reason IN ('comment_post', 'like_post', 'unlike_post') AND p.id::text = t.reference_id
      LEFT JOIN tr_polls pl ON t.reason IN ('comment_poll', 'like_poll', 'unlike_poll', 'poll_vote') AND pl.id::text = t.reference_id
      LEFT JOIN ms_generations g ON t.reason = 'unlock_generation' AND g.id::text = t.reference_id
      WHERE t.user_id = $1
      ORDER BY t.created_at DESC, t.id DESC
    `, [userId]);
    return rows.map((r) => ({
      id: r.id,
      points: r.points,
      reason: r.reason,
      description: r.description,
      created_at: r.created_at,
    }));
  }

  /**
   * อัปเดตการตั้งค่าความเป็นส่วนตัวรายฟิลด์ — อัปเดตเฉพาะ key ที่ส่งมา
   * (เดิมเขียนทับทั้ง 3 ฟิลด์ทุกครั้ง client ต้องแนบค่าปัจจุบันของฟิลด์อื่นมาด้วยเสมอ)
   */
  async updatePrivacySettings(userId: number, settings: PrivacySettings) {
    const updates: string[] = [];
    const values: any[] = [];
    for (const [key, column] of Object.entries(PRIVATE_FIELD_FLAGS)) {
      const value = settings[key as PrivacyFlag];
      if (value === undefined) continue;
      values.push(Boolean(value));
      updates.push(`${column} = $${values.length}`);
    }
    if (updates.length === 0) return { success: true };

    values.push(userId);
    await pool.query(`UPDATE ms_users SET ${updates.join(', ')} WHERE id = $${values.length}`, values);
    return { success: true };
  }

  /**
   * อัปเดตข้อมูลโปรไฟล์ทั่วไป
   */
  async updateProfile(
    userId: number,
    data: {
      name?: string;
      nickname?: string;
      position?: string;
      company?: string;
      bio?: string;
      avatarUrl?: string;
      generation?: string;
      generationOptionId?: number | string;
      provinceOptionId?: number | string;
      workProvinceId?: number | string;
      careerOptionId?: number | string;
      isAvailableForMentorship?: boolean;
      birthDate?: string;
      yearbookPublished?: boolean;
      facebookUrl?: string;
      lineId?: string;
      phone?: string;
      showContactOnMap?: boolean;
      studentStatus?: 'studying' | 'alumni';
      graduationYear?: number | string;
    }
  ) {
    const updates: string[] = [];
    const values: any[] = [];
    let idx = 1;

    const lengthError =
      checkLength(data.name, 'name', 'ชื่อ-นามสกุล') ||
      checkLength(data.nickname, 'nickname', 'ชื่อเล่น') ||
      checkLength(data.position, 'position', 'ตำแหน่งงาน') ||
      checkLength(data.company, 'company', 'ชื่อบริษัท/องค์กร') ||
      checkLength(data.bio, 'bio', 'คำแนะนำตัว');
    if (lengthError) throw new Error(lengthError);

    // ช่องทางติดต่อ: ตรวจทั้งความยาวและรูปแบบ เหมือนตอนสมัคร (src/lib/contact-fields.ts)
    const facebook = data.facebookUrl !== undefined ? normalizeFacebook(data.facebookUrl) : null;
    const line = data.lineId !== undefined ? normalizeLineId(data.lineId) : null;
    const contactError = facebook?.error || line?.error;
    if (contactError) throw new Error(contactError);

    if (data.name !== undefined) {
      // ชื่อห้ามว่าง (เดิมบันทึกชื่อว่างได้ การ์ดหนังสือรุ่น/แผนที่ขึ้นเป็นช่องเปล่า)
      if (!String(data.name).trim()) throw new Error('กรุณากรอกชื่อ-นามสกุล');
      updates.push(`name = $${idx++}`);
      values.push(String(data.name).trim());
    }
    if (data.nickname !== undefined) {
      updates.push(`nickname = $${idx++}`);
      values.push(data.nickname);
    }
    if (data.position !== undefined) {
      updates.push(`position = $${idx++}`);
      values.push(data.position);
    }
    if (data.company !== undefined) {
      updates.push(`company = $${idx++}`);
      values.push(data.company);
    }
    if (data.bio !== undefined) {
      updates.push(`bio = $${idx++}`);
      values.push(data.bio);
    }
    let previousAvatar: string | null = null;
    if (data.avatarUrl !== undefined) {
      // data:image/... จาก client → บันทึกเป็นไฟล์ใน data/uploads/avatars แล้วเก็บแค่ path
      // (เดิมเก็บ base64 ลง users.avatar_url ตรงๆ ซึ่งถูกดึงไปทุกหน้า ทำให้ทุก query หนักตาม)
      const { rows: cur } = await pool.query(`SELECT avatar_url FROM ms_users WHERE id = $1`, [userId]);
      const currentAvatar: string | null = cur[0]?.avatar_url ?? null;
      const incoming = typeof data.avatarUrl === 'string' ? data.avatarUrl.trim() : '';
      // ฟอร์มแก้โปรไฟล์ส่ง avatarUrl มาทุกครั้ง — ค่าเดิมไม่เปลี่ยน = ไม่แตะ (รวมถึงรูปตัวเลือก/ลิงก์เก่าที่ตั้งไว้
      // ก่อนเปลี่ยนกติกา: บันทึกช่องอื่นได้ตามปกติ ส่วนการบังคับเปลี่ยนรูปอยู่ที่ avatar-required-gate.tsx)
      // ค่าใหม่ต้องเป็นรูปที่อัปโหลดจากเครื่อง และลบรูปทิ้งให้ว่างไม่ได้ (saveOwnAvatar)
      if (incoming !== (currentAvatar ?? '')) {
        const avatar = await saveOwnAvatar(incoming);
        updates.push(`avatar_url = $${idx++}`);
        values.push(avatar);
        previousAvatar = currentAvatar;
      }
    }
    if (data.birthDate !== undefined) {
      // ต้องเป็นวันที่จริงในรูปแบบ YYYY-MM-DD และไม่อยู่ในอนาคต (เดิมรับอะไรก็ได้ วันที่ผิดรูปแบบได้ error 500)
      const birth = data.birthDate ? String(data.birthDate) : '';
      if (birth) {
        const parsed = /^\d{4}-\d{2}-\d{2}$/.test(birth) ? new Date(`${birth}T00:00:00Z`) : null;
        if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== birth) {
          throw new Error('วันเกิดไม่ถูกต้อง');
        }
        if (parsed.getTime() > Date.now()) throw new Error('วันเกิดต้องไม่เป็นวันในอนาคต');
      }
      updates.push(`birth_date = $${idx++}`);
      values.push(birth || null);
    }
    if (data.yearbookPublished !== undefined) {
      updates.push(`yearbook_published = $${idx++}`);
      values.push(Boolean(data.yearbookPublished));
    }
    if (facebook) {
      updates.push(`facebook_url = $${idx++}`);
      values.push(facebook.value);
    }
    if (line) {
      updates.push(`line_id = $${idx++}`);
      values.push(line.value);
    }
    if (data.phone !== undefined) {
      const phone = normalizePhone(data.phone);
      if (phone.error) throw new Error(phone.error);
      updates.push(`phone = $${idx++}`);
      values.push(phone.value);
    }
    if (data.showContactOnMap !== undefined) {
      updates.push(`show_contact_on_map = $${idx++}`);
      values.push(Boolean(data.showContactOnMap));
    }
    const mentorshipVal = data.isAvailableForMentorship !== undefined ? data.isAvailableForMentorship : (data as any).is_available_for_mentorship;
    if (mentorshipVal !== undefined) {
      updates.push(`is_available_for_mentorship = $${idx++}`);
      values.push(Boolean(mentorshipVal));
    }
    // รุ่น (generation) เป็นตัวกำหนดสิทธิ์ยืนยันตัวตนผู้สมัครรุ่นเดียวกัน (member.service approveBatchmate)
    // จึงตั้งเองได้ครั้งเดียวตอนยังไม่มีค่า — เดิมเปลี่ยนได้อิสระ ทำให้สมาชิกคนไหนก็ได้สลับไปเป็นรุ่นอื่น
    // แล้วกดยืนยันผู้สมัครรุ่นนั้นได้ (เลี่ยงระบบยืนยันโดยเพื่อนร่วมรุ่น) ถ้าต้องแก้รุ่นให้แอดมินทำ
    let requestedGenId: number | null = null;
    if (data.generationOptionId !== undefined) {
      const genRes = await pool.query(
        `SELECT id FROM ms_generations WHERE id = $1 LIMIT 1`,
        [Number(data.generationOptionId)]
      );
      if (!genRes.rows.length) throw new Error('ไม่พบรุ่นที่เลือก');
      requestedGenId = genRes.rows[0].id;
    } else if (data.generation !== undefined) {
      // เลือกได้เฉพาะรุ่นที่มีข้อมูลจริงใน lookup_options เท่านั้น (ฝั่ง frontend ดึงตัวเลือก
      // จากที่นี่โดยตรงแล้ว) ถ้าไม่เจอแปลว่าไม่มีรุ่นนั้นจริงในระบบ ก็ไม่ต้องอัปเดต
      const genRes = await pool.query(
        `SELECT id FROM ms_generations WHERE label = $1 LIMIT 1`,
        [data.generation]
      );
      if (genRes.rows.length > 0) requestedGenId = genRes.rows[0].id;
    }
    if (requestedGenId !== null) {
      const { rows: cur } = await pool.query(
        `SELECT generation_id, role, (student_id IS NOT NULL) AS has_student_id FROM ms_users WHERE id = $1`,
        [userId]
      );
      const currentGenId = cur[0]?.generation_id ?? null;
      // อาจารย์ที่ยังไม่ผูกรหัสนักศึกษาไม่มีรุ่น — รุ่นได้จากรหัสที่แอดมินยืนยันเท่านั้น (dual-role.service)
      // ทาง label (ฟอร์ม yearbook) แค่ไม่อัปเดตรุ่น เหมือนกรณีข้างล่าง
      // ส่งค่ารุ่นเดิมซ้ำ (ฟอร์มแก้โปรไฟล์ส่งทุกครั้ง) = ไม่เปลี่ยน → ไม่ error ไม่งั้นบันทึกช่องอื่นไม่ได้เลย
      if (cur[0]?.role === 'teacher' && !cur[0]?.has_student_id) {
        if (
          data.generationOptionId !== undefined &&
          (currentGenId === null || Number(currentGenId) !== Number(requestedGenId))
        ) {
          throw new Error('บัญชีอาจารย์/บุคลากรตั้งรุ่นเองไม่ได้ — ถ้าเคยเรียนที่สาขานี้ ผูกรหัสนักศึกษาที่หน้าโปรไฟล์ แล้วรอแอดมินยืนยัน');
        }
      } else if (currentGenId === null) {
        updates.push(`generation_id = $${idx++}`);
        values.push(requestedGenId);
      } else if (Number(currentGenId) !== Number(requestedGenId) && data.generationOptionId !== undefined) {
        // ทาง label (`generation` จากฟอร์ม yearbook) แค่ไม่อัปเดตรุ่น — ถ้า throw จะทำให้ชื่อ/bio ไม่ถูกบันทึกไปด้วย
        throw new Error('ไม่สามารถเปลี่ยนรุ่นได้เอง กรุณาติดต่อผู้ดูแลระบบ');
      }
    }
    if (data.provinceOptionId !== undefined) {
      // จังหวัดภูมิลำเนา — เดิมมี 2 คอลัมน์ซ้ำกัน (province_option_id, hometown_province_id)
      // รวมเหลือ hometown_location_id คอลัมน์เดียวใน migration 1750000032000
      updates.push(`hometown_location_id = $${idx++}`);
      values.push(optionalId(data.provinceOptionId));
    }
    if (data.workProvinceId !== undefined) {
      updates.push(`work_location_id = $${idx++}`);
      values.push(optionalId(data.workProvinceId));
    }
    if (data.careerOptionId !== undefined) {
      updates.push(`career_type_id = $${idx++}`);
      values.push(optionalId(data.careerOptionId));
    }

    // สถานะนักศึกษา: ผู้ใช้ยืนยันเองว่าจบการศึกษาแล้ว (ไม่เดาจากรหัสนักศึกษา เพราะบางคนเรียนเกิน 4 ปี)
    if (data.studentStatus !== undefined) {
      if (data.studentStatus !== 'studying' && data.studentStatus !== 'alumni') {
        throw new Error('สถานะนักศึกษาไม่ถูกต้อง');
      }
      // กดจบการศึกษาเองได้เมื่อรุ่นขึ้นปี 5 แล้ว (ปี 5 ขึ้นไป) — ตรวจฝั่ง server ด้วย ไม่พึ่งปุ่มที่ปิดในหน้าเว็บอย่างเดียว
      // เป็นศิษย์เก่าอยู่แล้ว (เช่นแก้ปีจบ) ไม่ต้องตรวจซ้ำ
      // รุ่นที่ใช้ตัดสิน: รุ่นปัจจุบัน ถ้ายังว่างใช้รุ่นที่ส่งมาตั้งในคำขอเดียวกัน (รุ่นตั้งได้ครั้งเดียว เปลี่ยนเองไม่ได้ — ข้างบน)
      if (data.studentStatus === 'alumni') {
        const { rows: cur } = await pool.query(
          `SELECT u.student_status, u.generation_id FROM ms_users u WHERE u.id = $1`,
          [userId]
        );
        if (cur[0]?.student_status !== 'alumni') {
          const generationId: number | null = cur[0]?.generation_id ?? requestedGenId;
          const { rows: gen } = generationId
            ? await pool.query(`SELECT entry_year_be FROM ms_generations WHERE id = $1`, [generationId])
            : { rows: [] as { entry_year_be: number | null }[] };
          const entryYear: number | null = gen[0]?.entry_year_be ?? null;
          if (entryYear == null) throw new Error('กรุณาระบุรุ่นในโปรไฟล์ก่อน จึงจะยืนยันการจบการศึกษาได้');
          if (!canSelfGraduate(entryYear)) {
            throw new Error(`ยืนยันการจบการศึกษาได้เมื่อรุ่นของคุณขึ้นปี 5 (ตั้งแต่ ${selfGraduationOpensLabel(entryYear)})`);
          }
        }
      }
      updates.push(`student_status = $${idx++}`);
      values.push(data.studentStatus);
    }
    if (data.graduationYear !== undefined) {
      // ปีจบเป็น พ.ศ. เท่านั้น (ตรงกับ expected_graduation_year ที่หน้าสมัครบันทึกไว้)
      const year = Number(data.graduationYear);
      const currentYearBE = new Date().getFullYear() + 543;
      if (!Number.isInteger(year) || year < 2500 || year > currentYearBE) {
        throw new Error('ปีที่จบการศึกษาต้องเป็น พ.ศ. และไม่เกินปีปัจจุบัน');
      }
      updates.push(`expected_graduation_year = $${idx++}`);
      values.push(year);
    }

    if (updates.length === 0) return { success: true };

    values.push(userId);
    await pool.query(
      `UPDATE ms_users SET ${updates.join(', ')} WHERE id = $${idx}`,
      values
    );

    // ลบไฟล์รูปเดิมทิ้ง — ยกเว้นถูกใช้เป็น snapshot ผลประกาศ Hall of Fame อยู่ (ต้องคงไว้ตามวันประกาศ)
    if (previousAvatar) {
      const { rows: inUse } = await pool.query(
        `SELECT 1 FROM tr_hof_candidates WHERE snapshot_avatar = $1
         UNION ALL SELECT 1 FROM ms_users WHERE avatar_url = $1 LIMIT 1`,
        [previousAvatar]
      );
      if (inUse.length === 0) await deleteAvatarFile(previousAvatar);
    }

    return { success: true };
  }

  /** ดึง user ตาม id พร้อม join labels (ใช้ใน feed/delete เพื่อตรวจสอบสิทธิ์ admin) */
  async getUserById(userId: number) {
    const { rows } = await pool.query(
      `SELECT u.*,
              gen.label  AS generation,
              prov.label AS province,
              ct.label   AS career_type
       FROM ms_users u
       LEFT JOIN ms_generations gen  ON gen.id  = u.generation_id
       LEFT JOIN ms_locations prov ON prov.id = u.hometown_location_id
       LEFT JOIN ms_career_types ct   ON ct.id   = u.career_type_id
       WHERE u.id = $1`,
      [userId]
    );
    return rows[0] ?? null;
  }

}

export const userDbService = new UserDbService();
