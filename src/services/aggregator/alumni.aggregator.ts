import { apimju } from '../apimju/client';
import { pool } from '@/lib/db';

export interface UnifiedAlumniProfile {
  id: number | string;
  /** ว่างถ้าเจ้าของไม่ได้เปิด "แสดงรหัสนักศึกษา" (ยกเว้นเจ้าของ/แอดมินดู) */
  studentId: string;
  name: string;
  prefix?: string;
  faculty: string;
  department: string;
  generation: string | null;
  generationNumber: number | null;
  admissionYear: number | null;
  graduationYear?: number | null;
  status: string;
  studentStatus: string;
  position?: string;
  company?: string;
  careerType?: string;
  province?: string;
  bio?: string;
  avatarUrl: string;
  totalPoints: number;
  isRegisteredUser: boolean;
  isAvailableForMentorship?: boolean;
}

/** ผู้ที่กำลังดูข้อมูล — ใช้ตัดสินว่าเห็นรหัสนักศึกษา / โปรไฟล์ที่ยังไม่อนุมัติได้หรือไม่ */
export interface AlumniViewer {
  id: number;
  role: string;
}

const FACULTY = 'คณะวิทยาศาสตร์';
const DEPARTMENT = 'สาขาวิชาวิทยาการคอมพิวเตอร์';

const USER_COLUMNS = `
  u.id, u.student_id, u.show_student_id, u.name, u.role, u.status, u.student_status,
  u.total_points, u.avatar_url, u.company, u.position, u.bio, u.is_available_for_mentorship,
  u.admission_year, u.expected_graduation_year,
  gen.label as generation,
  prov.label as province,
  ct.label as career_type`;

const USER_JOINS = `
  LEFT JOIN lookup_options gen ON gen.id = u.generation_option_id
  LEFT JOIN lookup_options prov ON prov.id = u.hometown_province_id
  LEFT JOIN lookup_options ct ON ct.id = u.career_option_id`;

function generationNumberOf(label: string | null | undefined): number | null {
  const n = parseInt(String(label ?? '').replace(/[^0-9]/g, ''), 10);
  return Number.isNaN(n) ? null : n;
}

/**
 * แปลงแถว users เป็นโปรไฟล์ที่ส่งออก — ใช้ค่าจริงเท่านั้น ไม่มีค่ามีให้เป็น null/ว่าง
 * (เดิมเติม "รุ่น 43", ปี 2560/2564, จังหวัดเชียงใหม่, ตำแหน่ง "ศิษย์เก่า", รูปสต็อกของคนแปลกหน้า
 * ให้คนที่ไม่ได้กรอก ทำให้ข้อมูลคนเดียวกันไม่ตรงกันระหว่างหน้าโปรไฟล์/หนังสือรุ่น/HOF)
 */
function fromDbUser(u: any, canSeeStudentId: boolean): UnifiedAlumniProfile {
  return {
    id: u.id,
    studentId: canSeeStudentId || u.show_student_id ? u.student_id || '' : '',
    name: u.name,
    faculty: FACULTY,
    department: DEPARTMENT,
    generation: u.generation ?? null,
    generationNumber: generationNumberOf(u.generation),
    admissionYear: u.admission_year ?? null,
    graduationYear: u.expected_graduation_year ?? null,
    status: u.status,
    studentStatus: u.student_status || 'alumni',
    position: u.position || '',
    company: u.company || '',
    careerType: u.career_type || '',
    province: u.province || '',
    bio: u.bio || '',
    avatarUrl: u.avatar_url || '',
    totalPoints: u.total_points || 0,
    isRegisteredUser: true,
    isAvailableForMentorship: Boolean(u.is_available_for_mentorship),
  };
}

export class AlumniAggregatorService {
  /**
   * รายชื่อนักศึกษา/ศิษย์เก่า: สมาชิกในระบบ (อนุมัติแล้ว) + ข้อมูลจาก apimju ถ้าตั้งค่าไว้
   * รหัสนักศึกษาแสดงเฉพาะคนที่เปิดให้เห็น (แอดมินเห็นทั้งหมด)
   */
  async getUnifiedAlumniList(
    params: { query?: string; generation?: string; province?: string; careerType?: string } = {},
    viewer?: AlumniViewer | null
  ): Promise<UnifiedAlumniProfile[]> {
    const isAdmin = viewer?.role === 'admin';
    const mjuStudents = await apimju.searchStudents({ query: params.query, generation: params.generation });

    const { rows: dbUsers } = await pool.query(`SELECT ${USER_COLUMNS} FROM users u ${USER_JOINS} WHERE u.status = 'approved'`);
    const dbUserByStudentId = new Map<string, any>();
    for (const u of dbUsers) if (u.student_id) dbUserByStudentId.set(u.student_id, u);

    const keep = (p: UnifiedAlumniProfile) =>
      (!params.province || p.province === params.province) && (!params.careerType || p.careerType === params.careerType);

    const list: UnifiedAlumniProfile[] = [];
    const added = new Set<string>();

    // นักศึกษาจาก apimju — ถ้าลงทะเบียนในระบบแล้วใช้ข้อมูลในระบบ (ข้อมูลที่เจ้าตัวกรองเอง)
    for (const student of mjuStudents) {
      const dbUser = dbUserByStudentId.get(student.studentId);
      const profile: UnifiedAlumniProfile = dbUser
        ? fromDbUser(dbUser, isAdmin || dbUser.id === viewer?.id)
        : {
            id: `mju-${student.studentId}`,
            studentId: isAdmin ? student.studentId : '',
            name: student.fullNameTh,
            prefix: student.prefixTh,
            faculty: student.faculty,
            department: student.department,
            generation: student.generation,
            generationNumber: student.generationNumber,
            admissionYear: student.admissionYear,
            graduationYear: student.graduationYear,
            status: student.status,
            studentStatus: student.status === 'studying' ? 'studying' : 'alumni',
            avatarUrl: student.avatarUrl || '',
            totalPoints: 0,
            isRegisteredUser: false,
          };
      if (dbUser) added.add(String(dbUser.id));
      if (keep(profile)) list.push(profile);
    }

    for (const u of dbUsers) {
      if (added.has(String(u.id))) continue;
      const profile = fromDbUser(u, isAdmin || u.id === viewer?.id);
      if (keep(profile)) list.push(profile);
    }
    return list;
  }

  /**
   * โปรไฟล์รายคน — บัญชีที่ยังไม่อนุมัติ/ถูกปฏิเสธ เห็นได้เฉพาะเจ้าของและแอดมิน
   * (เดิมใครล็อกอินก็เปิดดูโปรไฟล์ที่รออนุมัติได้)
   */
  async getUnifiedProfileById(
    studentIdOrDbId: string | number,
    viewer?: AlumniViewer | null
  ): Promise<UnifiedAlumniProfile | null> {
    const isAdmin = viewer?.role === 'admin';

    if (typeof studentIdOrDbId === 'number' || /^\d+$/.test(String(studentIdOrDbId))) {
      const id = Number(studentIdOrDbId);
      const { rows } = await pool.query(`SELECT ${USER_COLUMNS} FROM users u ${USER_JOINS} WHERE u.id = $1`, [id]);
      const dbUser = rows[0];
      if (dbUser) {
        const isOwner = viewer?.id === dbUser.id;
        if (dbUser.status !== 'approved' && !isOwner && !isAdmin) return null;
        return fromDbUser(dbUser, isOwner || isAdmin);
      }
    }

    // ไม่ได้ลงทะเบียน — ข้อมูลจาก apimju เท่านั้น (ใช้ได้เมื่อตั้งค่า APIMJU_BASE_URL)
    const student = await apimju.getStudentById(String(studentIdOrDbId));
    if (!student) return null;
    return {
      id: `mju-${student.studentId}`,
      studentId: isAdmin ? student.studentId : '',
      name: student.fullNameTh,
      prefix: student.prefixTh,
      faculty: student.faculty,
      department: student.department,
      generation: student.generation,
      generationNumber: student.generationNumber,
      admissionYear: student.admissionYear,
      graduationYear: student.graduationYear,
      status: student.status,
      studentStatus: student.status === 'studying' ? 'studying' : 'alumni',
      avatarUrl: student.avatarUrl || '',
      totalPoints: 0,
      isRegisteredUser: false,
    };
  }
}

export const alumniAggregator = new AlumniAggregatorService();
