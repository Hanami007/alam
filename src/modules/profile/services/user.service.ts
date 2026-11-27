import { pool } from '@/lib/db';
import { normalizePhone } from '@/lib/phone';
import { normalizeFacebook, normalizeLineId } from '@/lib/contact-fields';
import { checkLength } from '@/lib/field-limits';
import { deleteAvatarFile, normalizeAvatarInput } from '@/lib/upload-storage';
import { leaderService } from '@/modules/member/services/leader.service';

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
  totalPoints: number;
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
  return out as T;
}

export interface ActivityLogEntry {
  id: number;
  points: number;
  reason: string;
  description: string;
  createdAt: string;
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
        u.expected_graduation_year, u.total_points, u.avatar_url, u.company, u.position, u.bio,
        u.show_hometown_on_map, u.show_workplace_on_map, u.is_available_for_mentorship, u.birth_date, u.created_at,
        u.generation_option_id, u.province_option_id, u.work_province_id, u.career_option_id,
        u.facebook_url, u.line_id, u.phone, u.show_contact_on_map,
        u.show_email, u.show_birth_date, u.show_student_id, u.show_facebook, u.show_line_id,
        gen.label as generation,
        prov.label as province,
        work_prov.label as work_province,
        ct.label as career_type
      FROM users u
      LEFT JOIN lookup_options gen ON gen.id = u.generation_option_id
      LEFT JOIN lookup_options prov ON prov.id = u.province_option_id
      LEFT JOIN lookup_options work_prov ON work_prov.id = u.work_province_id
      LEFT JOIN lookup_options ct ON ct.id = u.career_option_id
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
      totalPoints: r.total_points,
      avatarUrl: r.avatar_url,
      company: r.company,
      position: r.position,
      bio: r.bio,
      generation: r.generation,
      generationOptionId: r.generation_option_id,
      province: r.province,
      provinceOptionId: r.province_option_id,
      workProvince: r.work_province,
      workProvinceId: r.work_province_id,
      careerType: r.career_type,
      careerOptionId: r.career_option_id,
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
      leaderGeneration: await leaderService.getLeaderGeneration(r.id),
    };
  }

  /**
   * ดึงประวัติกิจกรรมและแต้มสะสมของผู้ใช้
   */
  async getActivityLogs(userId: number): Promise<ActivityLogEntry[]> {
    const { rows } = await pool.query(`
      SELECT id, points, reason, created_at
      FROM point_transactions
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 30
    `, [userId]);

    // ชื่อ reason ต้องตรงกับที่โค้ดบันทึกจริง (เดิมใช้ vote_poll/unlock_photo ซึ่งไม่มีใครบันทึก รายการจริงเลย
    // ขึ้นเป็น "ได้รับคะแนนกิจกรรม" ทั้งหมด รวมถึงการยกเลิกถูกใจที่ติดลบ) แต้มใช้ค่าจริงจากแถว ไม่เขียนตายตัว
    const LABELS: Record<string, string> = {
      comment_post: 'แสดงความคิดเห็นในโพสต์',
      like_post: 'ถูกใจโพสต์ในกระดานข่าวสาร',
      unlike_post: 'ยกเลิกถูกใจโพสต์',
      poll_vote: 'ร่วมโหวตโพลสำรวจความคิดเห็น',
      hof_vote: 'ร่วมโหวตศิษย์เก่าดีเด่น Hall of Fame',
      unlock_generation: 'ตอบคำถามปลดล็อกคลังภาพรุ่น',
      birthday_wish: 'ส่งคำอวยพรวันเกิด',
    };
    return rows.map((r) => {
      const signed = r.points > 0 ? `+${r.points}` : String(r.points);
      const desc = `${LABELS[r.reason] ?? 'คะแนนกิจกรรม'} (${signed} แต้ม)`;

      return {
        id: r.id,
        points: r.points,
        reason: r.reason,
        description: desc,
        createdAt: r.created_at,
      };
    });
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
    await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = $${values.length}`, values);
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
      const { rows: cur } = await pool.query(`SELECT avatar_url FROM users WHERE id = $1`, [userId]);
      previousAvatar = cur[0]?.avatar_url ?? null;
      const avatar = await normalizeAvatarInput(data.avatarUrl);
      if (avatar !== previousAvatar) {
        updates.push(`avatar_url = $${idx++}`);
        values.push(avatar);
      } else {
        previousAvatar = null;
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
        `SELECT id FROM lookup_options WHERE category = 'generation' AND id = $1 LIMIT 1`,
        [Number(data.generationOptionId)]
      );
      if (!genRes.rows.length) throw new Error('ไม่พบรุ่นที่เลือก');
      requestedGenId = genRes.rows[0].id;
    } else if (data.generation !== undefined) {
      // เลือกได้เฉพาะรุ่นที่มีข้อมูลจริงใน lookup_options เท่านั้น (ฝั่ง frontend ดึงตัวเลือก
      // จากที่นี่โดยตรงแล้ว) ถ้าไม่เจอแปลว่าไม่มีรุ่นนั้นจริงในระบบ ก็ไม่ต้องอัปเดต
      const genRes = await pool.query(
        `SELECT id FROM lookup_options WHERE category = 'generation' AND label = $1 LIMIT 1`,
        [data.generation]
      );
      if (genRes.rows.length > 0) requestedGenId = genRes.rows[0].id;
    }
    if (requestedGenId !== null) {
      const { rows: cur } = await pool.query(`SELECT generation_option_id FROM users WHERE id = $1`, [userId]);
      const currentGenId = cur[0]?.generation_option_id ?? null;
      if (currentGenId === null) {
        updates.push(`generation_option_id = $${idx++}`);
        values.push(requestedGenId);
      } else if (Number(currentGenId) !== Number(requestedGenId) && data.generationOptionId !== undefined) {
        // ทาง label (`generation` จากฟอร์ม yearbook) แค่ไม่อัปเดตรุ่น — ถ้า throw จะทำให้ชื่อ/bio ไม่ถูกบันทึกไปด้วย
        throw new Error('ไม่สามารถเปลี่ยนรุ่นได้เอง กรุณาติดต่อผู้ดูแลระบบ');
      }
    }
    if (data.provinceOptionId !== undefined) {
      // จังหวัดภูมิลำเนา: อัปเดตทั้ง province_option_id และ hometown_province_id
      // ให้ตรงกัน ตามรูปแบบเดียวกับตอนสมัครสมาชิก (src/app/api/auth/register/route.ts)
      const provinceId = optionalId(data.provinceOptionId);
      updates.push(`province_option_id = $${idx++}`);
      values.push(provinceId);
      updates.push(`hometown_province_id = $${idx++}`);
      values.push(provinceId);
    }
    if (data.workProvinceId !== undefined) {
      updates.push(`work_province_id = $${idx++}`);
      values.push(optionalId(data.workProvinceId));
    }
    if (data.careerOptionId !== undefined) {
      updates.push(`career_option_id = $${idx++}`);
      values.push(optionalId(data.careerOptionId));
    }

    // สถานะนักศึกษา: ผู้ใช้ยืนยันเองว่าจบการศึกษาแล้ว (ไม่เดาจากรหัสนักศึกษา เพราะบางคนเรียนเกิน 4 ปี)
    if (data.studentStatus !== undefined) {
      if (data.studentStatus !== 'studying' && data.studentStatus !== 'alumni') {
        throw new Error('สถานะนักศึกษาไม่ถูกต้อง');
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
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${idx}`,
      values
    );

    // ลบไฟล์รูปเดิมทิ้ง — ยกเว้นถูกใช้เป็น snapshot ผลประกาศ Hall of Fame อยู่ (ต้องคงไว้ตามวันประกาศ)
    if (previousAvatar) {
      const { rows: inUse } = await pool.query(
        `SELECT 1 FROM hof_results WHERE snapshot_avatar = $1
         UNION ALL SELECT 1 FROM users WHERE avatar_url = $1 LIMIT 1`,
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
       FROM users u
       LEFT JOIN lookup_options gen  ON gen.id  = u.generation_option_id
       LEFT JOIN lookup_options prov ON prov.id = u.province_option_id
       LEFT JOIN lookup_options ct   ON ct.id   = u.career_option_id
       WHERE u.id = $1`,
      [userId]
    );
    return rows[0] ?? null;
  }

  /** ดึงประวัติกิจกรรมของผู้ใช้ (รูปแบบข้อความสำเร็จรูป ใช้ใน /api/user/activity) */
  async getActivityLog(userId: number) {
    const { rows } = await pool.query(
      `
      select description, points, created_at from (
        select ('คอมเมนต์: ' || left(content, 40)) as description, points_earned as points, created_at
        from post_interactions where user_id = $1 and type = 'comment'
        union all
        select ('โหวตโพล: ' || (select question from polls where id = poll_votes.poll_id)) as description, points_awarded as points, voted_at as created_at
        from poll_votes where user_id = $1
        union all
        select ('โหวต Hall of Fame (' ||
          case vote_category when 'same_generation' then 'ในรุ่น' else 'นอกรุ่น' end || ')') as description,
          points, voted_at as created_at
        from hof_votes where voter_id = $1
        union all
        select 'ตอบคำถามปลดล็อกรูปเก่าสำเร็จ' as description, points_earned as points, verified_at as created_at
        from photo_view_verifications where user_id = $1 and is_passed = true
      ) activity
      order by created_at desc
      `,
      [userId]
    );
    return rows;
  }

  /** ดึงรูปภาพที่ผู้ใช้ถูกแท็กจริงจากตาราง photo_tags (ใช้ใน /api/user/photos) */
  async getUserTaggedPhotos(userId: number) {
    const { rows } = await pool.query(
      `SELECT
         pt.id as tag_id,
         pt.tag_source,
         ma.id,
         ma.image_url,
         ma.original_image_url,
         ma.caption,
         gen.label as generation,
         u_by.name as tagged_by_name
       FROM photo_tags pt
       JOIN media_assets ma ON ma.id = pt.asset_id
       LEFT JOIN lookup_options gen ON gen.id = ma.generation_option_id
       LEFT JOIN users u_by ON u_by.id = pt.tagged_by
       WHERE pt.tagged_user_id = $1
       ORDER BY pt.id DESC`,
      [userId]
    );
    return rows.map((r) => ({
      id: r.id,
      tag_id: r.tag_id,
      image_url: r.image_url,
      original_image_url: r.original_image_url,
      caption: r.caption || 'รูปภาพกิจกรรม',
      generation: r.generation,
      tagged_by_name: r.tagged_by_name,
    }));
  }

  /** ดึงรูปภาพที่ผู้ใช้ปลดล็อกจากการตอบคำถามจริงจาก photo_view_verifications (ใช้ใน /api/user/photos) */
  async getUserUnlockedPhotos(userId: number) {
    const { rows } = await pool.query(
      `SELECT
         pv.id as verification_id,
         pv.verified_at,
         ma.id,
         ma.image_url,
         ma.original_image_url,
         ma.caption,
         gen.label as generation
       FROM photo_view_verifications pv
       JOIN media_assets ma ON ma.id = pv.asset_id
       LEFT JOIN lookup_options gen ON gen.id = ma.generation_option_id
       WHERE pv.user_id = $1 AND pv.is_passed = true
       ORDER BY pv.verified_at DESC`,
      [userId]
    );
    return rows.map((r) => ({
      id: r.id,
      image_url: r.image_url,
      original_image_url: r.original_image_url,
      caption: r.caption || 'รูปภาพที่ปลดล็อก',
      generation: r.generation,
      verified_at: r.verified_at,
    }));
  }

  // ---------------------------------------------------------------
  // ฟังก์ชันด้านล่างย้ายมาจาก src/lib/db.ts (god-file) — ปัจจุบันไม่มี route ใดเรียกใช้
  // คงไว้เพื่อรักษาพฤติกรรมเดิมทั้งหมด ไม่ได้ผูกกับ route ใดในตอนนี้
  // ---------------------------------------------------------------

  /** ดึงโปรไฟล์ตามรหัสนักศึกษา พร้อม gallery 3 รูปแรก (legacy, ยังไม่ได้ใช้งาน) */
  async getUserProfileByStudentIdLegacy(studentId: string) {
    const { rows } = await pool.query(
      `select u.*, gen.label as generation, prov.label as province, ct.label as career_type
       from users u
       left join lookup_options gen on gen.id = u.generation_option_id
       left join lookup_options prov on prov.id = u.province_option_id
       left join lookup_options ct on ct.id = u.career_option_id
       where u.student_id = $1`,
      [studentId]
    );
    if (rows.length === 0) return null;
    const user = rows[0];

    const { rows: gallery } = await pool.query(
      `select image_url from media_assets where owner_type = 'user_gallery' and owner_id = $1 order by sort_order limit 3`,
      [user.id]
    );

    return { ...user, galleryImages: gallery.map((g) => g.image_url) };
  }

  /** ดึงโปรไฟล์ตาม id พร้อม gallery 3 รูปแรก (legacy, ยังไม่ได้ใช้งาน) */
  async getUserProfileByIdLegacy(userId: number) {
    const { rows } = await pool.query(
      `select u.*, gen.label as generation, prov.label as province, ct.label as career_type
       from users u
       left join lookup_options gen on gen.id = u.generation_option_id
       left join lookup_options prov on prov.id = u.province_option_id
       left join lookup_options ct on ct.id = u.career_option_id
       where u.id = $1`,
      [userId]
    );
    if (rows.length === 0) return null;
    const user = rows[0];

    const { rows: gallery } = await pool.query(
      `select image_url from media_assets where owner_type = 'user_gallery' and owner_id = $1 order by sort_order limit 3`,
      [user.id]
    );

    return { ...user, galleryImages: gallery.map((g) => g.image_url) };
  }

  /** อัลบั้ม "รูปที่มีคุณ" รูปแบบเดิม (legacy, ยังไม่ได้ใช้งาน) */
  async getTaggedPhotosLegacy(userId: number) {
    const { rows } = await pool.query(`
      select ma.*, u.name as tagged_by_name
      from media_assets ma
      join photo_tags pt on pt.asset_id = ma.id
      left join users u on u.id = pt.tagged_by
      where pt.tagged_user_id = $1
      order by ma.created_at desc
    `, [userId]);
    return rows;
  }

  /** อัลบั้ม "รูปที่คุณตอบคำถาม" รูปแบบเดิม (legacy, ยังไม่ได้ใช้งาน) */
  async getUnlockedPhotosLegacy(userId: number) {
    const { rows } = await pool.query(`
      select ma.*
      from media_assets ma
      join photo_view_verifications pvv on pvv.asset_id = ma.id
      where pvv.user_id = $1 and pvv.is_passed = true
      order by pvv.verified_at desc
    `, [userId]);
    return rows;
  }

  /** ดึงผู้ใช้ pending ทั้งหมด (legacy, ยังไม่ได้ใช้งาน — ถูกแทนที่ด้วย adminDbService.getPendingVerifications) */
  async getPendingUsersLegacy() {
    const { rows } = await pool.query(`
      select u.id, u.student_id, u.name, u.email, u.student_status, u.created_at,
        gen.label as generation,
        prov.label as province,
        (select v.status from user_verifications v
         where v.user_id = u.id and v.source = 'registrar_api'
         order by v.decided_at desc limit 1) as registrar_status
      from users u
      left join lookup_options gen on gen.id = u.generation_option_id
      left join lookup_options prov on prov.id = u.province_option_id
      where u.status = 'pending'
      order by u.created_at desc
    `);
    return rows;
  }

  /** รายชื่อผู้ใช้ที่ approved ทั้งหมด สำหรับ autocomplete แท็กเพื่อน (legacy, ยังไม่ได้ใช้งาน) */
  async getAllApprovedUsersLegacy() {
    const { rows } = await pool.query(`select id, name from users where status = 'approved' order by name`);
    return rows;
  }

  /** ดึงผู้ใช้ทั้งหมด พร้อม optional filter (legacy, ยังไม่ได้ใช้งาน) */
  async getAllUsersLegacy(opts?: { status?: 'pending' | 'approved' | 'rejected'; role?: 'alumni' | 'admin'; generationId?: number }) {
    const filters: string[] = [];
    const params: unknown[] = [];
    let i = 1;

    if (opts?.status)       { filters.push(`u.status = $${i++}`);               params.push(opts.status); }
    if (opts?.role)         { filters.push(`u.role = $${i++}`);                 params.push(opts.role); }
    if (opts?.generationId) { filters.push(`u.generation_option_id = $${i++}`); params.push(opts.generationId); }

    const where = filters.length > 0 ? 'WHERE ' + filters.join(' AND ') : '';
    const { rows } = await pool.query(
      `SELECT u.id, u.student_id, u.name, u.email, u.role, u.status,
              u.total_points, u.student_status, u.created_at,
              gen.label AS generation
       FROM users u
       LEFT JOIN lookup_options gen ON gen.id = u.generation_option_id
       ${where}
       ORDER BY u.created_at DESC`,
      params
    );
    return rows;
  }

  /** ค้นหาศิษย์เก่าแบบ full-text (legacy, ยังไม่ได้ใช้งาน — ถูกแทนที่ด้วย alumniAggregator) */
  async searchAlumniLegacy(
    query: string,
    opts?: { generationId?: number; provinceId?: number; careerId?: number; limit?: number }
  ) {
    const searchTerm = `%${query}%`;
    const params: unknown[] = [searchTerm];
    const filters: string[] = [
      `(u.name ILIKE $1 OR u.company ILIKE $1 OR u.position ILIKE $1
        OR gen.label ILIKE $1 OR prov.label ILIKE $1)`,
    ];

    let i = 2;
    if (opts?.generationId) { filters.push(`u.generation_option_id = $${i++}`); params.push(opts.generationId); }
    if (opts?.provinceId)   { filters.push(`u.province_option_id = $${i++}`);   params.push(opts.provinceId); }
    if (opts?.careerId)     { filters.push(`u.career_option_id = $${i++}`);     params.push(opts.careerId); }

    const limit = opts?.limit ?? 50;
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.position, u.company, u.avatar_url, u.total_points,
              gen.label  AS generation,
              prov.label AS province,
              ct.label   AS career_type
       FROM users u
       LEFT JOIN lookup_options gen  ON gen.id  = u.generation_option_id
       LEFT JOIN lookup_options prov ON prov.id = u.province_option_id
       LEFT JOIN lookup_options ct   ON ct.id   = u.career_option_id
       WHERE u.status = 'approved' AND ${filters.join(' AND ')}
       ORDER BY u.total_points DESC, u.name
       LIMIT ${limit}`,
      params
    );
    return rows;
  }

  /** อัปเดต profile รูปแบบเดิม (legacy, ยังไม่ได้ใช้งาน — ถูกแทนที่ด้วย updateProfile) */
  async updateUserProfileLegacy(
    userId: number,
    data: {
      name?: string;
      company?: string;
      position?: string;
      bio?: string;
      avatar_url?: string;
      career_option_id?: number | null;
      province_option_id?: number | null;
      hometown_province_id?: number | null;
      work_province_id?: number | null;
      show_hometown_on_map?: boolean;
      show_workplace_on_map?: boolean;
    }
  ) {
    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    for (const [key, val] of Object.entries(data)) {
      if (val === undefined) continue;
      fields.push(`${key} = $${idx++}`);
      values.push(val);
    }
    if (fields.length === 0) return null;

    values.push(userId);
    const { rows } = await pool.query(
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    return rows[0] ?? null;
  }

  /** อัปเดต map privacy รูปแบบเดิม (legacy, ยังไม่ได้ใช้งาน — ถูกแทนที่ด้วย updatePrivacySettings) */
  async updateMapPrivacyLegacy(userId: number, opts: { showHometownOnMap?: boolean; showWorkplaceOnMap?: boolean }) {
    const fields: string[] = [];
    const params: unknown[] = [];
    let i = 1;

    if (opts.showHometownOnMap  !== undefined) { fields.push(`show_hometown_on_map = $${i++}`);  params.push(opts.showHometownOnMap); }
    if (opts.showWorkplaceOnMap !== undefined) { fields.push(`show_workplace_on_map = $${i++}`); params.push(opts.showWorkplaceOnMap); }
    if (fields.length === 0) return null;

    params.push(userId);
    const { rows } = await pool.query(
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${i}
       RETURNING id, show_hometown_on_map, show_workplace_on_map`,
      params
    );
    return rows[0] ?? null;
  }

  /** อัปเดต avatar_url (legacy, ยังไม่ได้ใช้งาน) */
  async updateAvatarLegacy(userId: number, avatarUrl: string) {
    const { rows } = await pool.query(
      `UPDATE users SET avatar_url = $1 WHERE id = $2 RETURNING id, avatar_url`,
      [avatarUrl, userId]
    );
    return rows[0] ?? null;
  }

  /** อนุมัติ user pending → approved (legacy, ยังไม่ได้ใช้งาน — ถูกแทนที่ด้วย adminDbService.decideUserVerification) */
  async approveUserLegacy(userId: number, adminId: number) {
    const { rows } = await pool.query(
      `UPDATE users SET status = 'approved'
       WHERE id = $1 AND status = 'pending'
       RETURNING id, name, status`,
      [userId]
    );
    if (rows.length > 0) {
      await pool.query(
        `INSERT INTO audit_logs (actor_id, action, target_type, target_id)
         VALUES ($1, 'approve_user', 'user', $2)`,
        [adminId, userId]
      );
    }
    return rows[0] ?? null;
  }

  /** ปฏิเสธ user (legacy, ยังไม่ได้ใช้งาน) */
  async rejectUserLegacy(userId: number, adminId: number, remark?: string) {
    const { rows } = await pool.query(
      `UPDATE users SET status = 'rejected'
       WHERE id = $1 AND status = 'pending'
       RETURNING id, name, status`,
      [userId]
    );
    if (rows.length > 0) {
      await pool.query(
        `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata)
         VALUES ($1, 'reject_user', 'user', $2, $3)`,
        [adminId, userId, JSON.stringify({ remark: remark ?? '' })]
      );
    }
    return rows[0] ?? null;
  }
}

export const userDbService = new UserDbService();
