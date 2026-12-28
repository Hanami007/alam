/**
 * บทบาทที่สองของสมาชิก — 1 คนเป็นได้ทั้งอาจารย์/บุคลากร และศิษย์เก่า (migration 1750000063000)
 * ไฟล์นี้ไม่มี import ฝั่ง server ใช้ได้ทั้งหน้าเว็บและ API
 *
 * role (บทบาทหลัก) ไม่เปลี่ยน:
 *   - role 'alumni' + staff_position → ป้ายอาจารย์/บุคลากรขึ้นเมื่อแอดมินยืนยันแล้ว (dual_role_status = 'approved') เท่านั้น
 *   - role 'teacher' (MJU SSO) → เลือก staff_position เองได้ทันที · เป็นศิษย์เก่าด้วยเมื่อแอดมินยืนยันรหัสนักศึกษาแล้ว
 *     (อาจารย์ได้ student_id ทางเดียวคือแอดมินอนุมัติคำขอ — มี student_id = ผูกศิษย์เก่าแล้ว)
 */

export const STAFF_POSITIONS = ['teacher', 'staff'] as const;
export type StaffPosition = (typeof STAFF_POSITIONS)[number];
export type DualRoleStatus = 'pending' | 'approved' | 'rejected';

export const STAFF_POSITION_LABEL: Record<StaffPosition, string> = { teacher: 'อาจารย์', staff: 'บุคลากร' };
/** อาจารย์ที่ยังไม่ได้เลือกว่าเป็นอาจารย์หรือบุคลากร */
export const STAFF_FALLBACK_LABEL = 'อาจารย์ / บุคลากร';

export const DUAL_ROLE_STATUS_LABEL: Record<DualRoleStatus, string> = {
  pending: 'รอแอดมินยืนยัน',
  approved: 'ยืนยันแล้ว',
  rejected: 'ไม่ผ่านการยืนยัน',
};

export function isStaffPosition(value: unknown): value is StaffPosition {
  return value === 'teacher' || value === 'staff';
}

export interface MemberRoleInput {
  role?: string | null;
  staffPosition?: string | null;
  dualRoleStatus?: string | null;
  /** มีรหัสนักศึกษาผูกอยู่ (ไม่ต้องส่งรหัสจริง — หน้าโปรไฟล์คนอื่นอาจถูกซ่อนรหัสไว้) */
  hasStudentId?: boolean | null;
}

/** ป้ายอาจารย์/บุคลากรที่แสดงต่อสาธารณะ — null = ไม่มีป้าย */
export function staffBadge(u: MemberRoleInput): string | null {
  const label = isStaffPosition(u.staffPosition) ? STAFF_POSITION_LABEL[u.staffPosition] : null;
  if (u.role === 'teacher') return label ?? STAFF_FALLBACK_LABEL;
  if (u.role === 'alumni' && u.dualRoleStatus === 'approved') return label;
  return null;
}

/** เป็นสมาชิกสายศิษย์เก่า/นักศึกษา (มีรุ่น) — role 'alumni' หรืออาจารย์ที่แอดมินยืนยันรหัสนักศึกษาแล้ว */
export function isAlsoAlumni(u: MemberRoleInput): boolean {
  return u.role === 'alumni' || (u.role === 'teacher' && Boolean(u.hasStudentId));
}

/**
 * เงื่อนไข SQL "สมาชิกสายศิษย์เก่า" ใช้แทน role = 'alumni' ในฟีเจอร์ของศิษย์เก่า (อันดับแต้ม, HOF ฯลฯ)
 * — นับอาจารย์ที่แอดมินยืนยันรหัสนักศึกษาแล้วด้วย · alias = ชื่อย่อตาราง ms_users ใน query (ค่าคงที่ในโค้ด ไม่ใช่ input)
 */
export function alumniMemberSql(alias = 'u'): string {
  return `(${alias}.role = 'alumni' OR (${alias}.role = 'teacher' AND ${alias}.student_id IS NOT NULL))`;
}
