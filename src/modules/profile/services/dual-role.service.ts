import { pool } from '@/lib/db';
import { checkStudentId } from '@/lib/student-id';
import { isStaffPosition, STAFF_POSITION_LABEL, type DualRoleStatus, type StaffPosition } from '@/lib/member-roles';
import { notificationDbService } from '@/modules/notifications/services/notification.service';

/**
 * บทบาทที่สองของสมาชิก ฝั่งเจ้าของบัญชี (หน้าโปรไฟล์ → /api/user/dual-role) — ผู้ใช้เลือกเอง แอดมินยืนยัน (28 ธ.ค. 2569)
 *   - ศิษย์เก่า (role 'alumni'): ขอเป็นอาจารย์/บุคลากรในสาขาด้วย → รอแอดมินยืนยัน ป้ายจึงขึ้น
 *   - อาจารย์ (role 'teacher' จาก MJU SSO): เลือกอาจารย์/บุคลากรได้ทันที + ขอผูกรหัสนักศึกษา → รอแอดมินยืนยัน
 * แอดมินตัดสินที่ admin.service decideDualRole · กติกาการแสดงป้ายอยู่ที่ src/lib/member-roles.ts
 * ทุกฟังก์ชันรับ userId จาก session เท่านั้น (route ไม่เชื่อ id ที่ client ส่งมา)
 */

export interface DualRoleState {
  role: string;
  staffPosition: StaffPosition | null;
  dualRoleStatus: DualRoleStatus | null;
  /** รหัสนักศึกษาที่อาจารย์ขอผูก (รอแอดมิน) */
  pendingStudentId: string | null;
  /** มีรหัสนักศึกษาผูกอยู่แล้ว (อาจารย์ = แอดมินยืนยันแล้ว) */
  hasStudentId: boolean;
}

const DUPLICATE_STUDENT_ID =
  'รหัสนี้มีบัญชีศิษย์เก่าอยู่แล้ว — ถ้าเป็นบัญชีของคุณ ให้เข้าสู่ระบบด้วยบัญชีนั้นแล้วเปิด “เป็นอาจารย์/บุคลากรในสาขาด้วย” ที่หน้าโปรไฟล์แทน';
/** รหัสนี้ยังไม่มีบัญชี แต่อาจารย์อีกบัญชีขอผูกไว้ (รอแอดมิน) — แอดมินปฏิเสธคำขอนั้นได้ในคิว */
const STUDENT_ID_PENDING_ELSEWHERE =
  'รหัสนี้มีบัญชีอื่นขอผูกไว้แล้วและรอผู้ดูแลระบบตรวจ — ถ้ารหัสนี้เป็นของคุณ แจ้งผู้ดูแลระบบให้ปฏิเสธคำขอนั้นก่อน';
const PENDING_LINK_EXISTS = 'มีคำขอผูกรหัสรออยู่ — ยกเลิกคำขอเดิมก่อนส่งรหัสใหม่';

function toState(r: Record<string, any>): DualRoleState {
  return {
    role: r.role,
    staffPosition: isStaffPosition(r.staff_position) ? r.staff_position : null,
    dualRoleStatus: r.dual_role_status ?? null,
    pendingStudentId: r.pending_student_id ?? null,
    hasStudentId: Boolean(r.student_id),
  };
}

/** ค่าจากฟอร์ม: ไม่ส่ง/ว่าง = ไม่เปลี่ยน · ส่งมาแต่ไม่ใช่ teacher/staff = error */
function readPosition(value: unknown): StaffPosition | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (!isStaffPosition(value)) throw new Error('กรุณาเลือกอาจารย์ หรือ บุคลากร');
  return value;
}

export class DualRoleService {
  async getState(userId: number): Promise<DualRoleState | null> {
    const { rows } = await pool.query(
      `SELECT role, staff_position, dual_role_status, pending_student_id, student_id FROM ms_users WHERE id = $1`,
      [userId]
    );
    return rows[0] ? toState(rows[0]) : null;
  }

  /**
   * ยื่น/แก้คำขอบทบาทที่สอง
   * - ศิษย์เก่า: { staffPosition } → รอยืนยัน (ขอใหม่ได้หลังไม่ผ่าน · เปลี่ยนตำแหน่งหลังยืนยันแล้ว = กลับไปรอยืนยัน)
   * - อาจารย์: { staffPosition } บันทึกทันที · { studentId } → รอยืนยัน (ส่งพร้อมกันได้)
   */
  async request(userId: number, input: { staffPosition?: unknown; studentId?: unknown }): Promise<DualRoleState> {
    const position = readPosition(input.staffPosition);
    // ยอมให้พิมพ์เว้นวรรค/ขีดคั่นมาได้ (เช่น 66-04101-313) — ตัดออกก่อนตรวจ
    const rawStudentId =
      input.studentId === undefined || input.studentId === null ? '' : String(input.studentId).replace(/[\s-]/g, '');

    let notifyText: string | null = null;
    let memberName = '';
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // ล็อกแถวไว้ กันกดส่งซ้อนกัน 2 ครั้งแล้วแจ้งแอดมินซ้ำ
      const { rows } = await client.query(
        `SELECT name, role, student_status, student_id, staff_position, dual_role_status, pending_student_id
         FROM ms_users WHERE id = $1 FOR UPDATE`,
        [userId]
      );
      const u = rows[0];
      if (!u) throw new Error('ไม่พบบัญชีผู้ใช้');
      memberName = u.name;

      if (u.role === 'alumni') {
        if (rawStudentId) throw new Error('บัญชีของคุณมีรหัสนักศึกษาอยู่แล้ว');
        if (!position) throw new Error('กรุณาเลือกอาจารย์ หรือ บุคลากร');
        if (u.student_status !== 'alumni') {
          throw new Error('ขอเป็นอาจารย์/บุคลากรได้เฉพาะศิษย์เก่า — ยืนยันการจบการศึกษาในโปรไฟล์ก่อน');
        }
        const unchanged =
          u.staff_position === position && (u.dual_role_status === 'pending' || u.dual_role_status === 'approved');
        if (!unchanged) {
          await client.query(
            `UPDATE ms_users
             SET staff_position = $2, dual_role_status = 'pending', dual_role_requested_at = now(),
                 dual_role_reviewed_by = NULL, dual_role_reviewed_at = NULL
             WHERE id = $1`,
            [userId, position]
          );
          // เปลี่ยนตำแหน่งระหว่างรอ = คำขอเดิมในคิวแอดมิน ไม่ต้องแจ้งซ้ำ
          if (u.dual_role_status !== 'pending') {
            notifyText = `(ศิษย์เก่า) ขอยืนยันว่าเป็น${STAFF_POSITION_LABEL[position]}ในสาขาด้วย`;
          }
        }
      } else if (u.role === 'teacher') {
        if (!position && !rawStudentId) throw new Error('กรุณาเลือกตำแหน่ง หรือกรอกรหัสนักศึกษา');
        if (position && position !== u.staff_position) {
          // อาจารย์ผ่าน SSO + แอดมินอนุมัติบัญชีแล้ว เลือกอาจารย์/บุคลากรเองได้เลย ไม่ต้องยืนยันซ้ำ
          await client.query(`UPDATE ms_users SET staff_position = $2 WHERE id = $1`, [userId, position]);
        }
        if (rawStudentId) {
          if (u.student_id) throw new Error('บัญชีนี้ผูกรหัสนักศึกษาแล้ว หากต้องการเปลี่ยนกรุณาติดต่อผู้ดูแลระบบ');
          const check = checkStudentId(rawStudentId);
          if (!check.ok) throw new Error(check.reason);
          const studentId = check.parsed.studentId;
          const samePending = u.pending_student_id === studentId && u.dual_role_status === 'pending';
          // เปลี่ยนรหัสระหว่างรอ = แอดมินอาจกำลังตรวจรหัสเดิมอยู่ ต้องยกเลิกคำขอเดิมก่อน (ส่งรหัสเดิมซ้ำ = ไม่ทำอะไร)
          if (u.dual_role_status === 'pending' && !samePending) throw new Error(PENDING_LINK_EXISTS);
          if (!samePending) {
            const { rows: taken } = await client.query(
              // ไม่มีแถว = NULL (ว่าง) · มีแถว = true ถ้ามีบัญชีใช้รหัสนี้จริง / false ถ้ามีแค่คำขอผูกค้าง
              `SELECT bool_or(student_id IS NOT DISTINCT FROM $1) AS has_account FROM ms_users
               WHERE id <> $2 AND (student_id = $1 OR pending_student_id = $1)`,
              [studentId, userId]
            );
            if (taken[0]?.has_account === true) throw new Error(DUPLICATE_STUDENT_ID);
            if (taken[0]?.has_account === false) throw new Error(STUDENT_ID_PENDING_ELSEWHERE);
            await client.query(
              `UPDATE ms_users
               SET pending_student_id = $2, dual_role_status = 'pending', dual_role_requested_at = now(),
                   dual_role_reviewed_by = NULL, dual_role_reviewed_at = NULL
               WHERE id = $1`,
              [userId, studentId]
            );
            if (u.dual_role_status !== 'pending') {
              notifyText = `(อาจารย์) ขอผูกรหัสนักศึกษา ${studentId} เพื่อแสดงเป็นศิษย์เก่ารุ่น ${check.parsed.generationNumber} ด้วย`;
            }
          }
        }
      } else {
        throw new Error('บัญชีผู้ดูแลระบบตั้งค่าบทบาทที่สองไม่ได้');
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    if (notifyText) {
      try {
        await notificationDbService.notifyAdminDualRoleRequest(userId, memberName, notifyText);
      } catch (e) {
        console.error('[DualRoleService] notify admin failed:', e);
      }
    }
    const state = await this.getState(userId);
    if (!state) throw new Error('ไม่พบบัญชีผู้ใช้');
    return state;
  }

  /**
   * ยกเลิก
   * - ศิษย์เก่า: ถอนคำขอ/เอาป้ายอาจารย์-บุคลากรออก (ทำได้ทุกสถานะ)
   * - อาจารย์: ยกเลิกคำขอผูกรหัสที่ยังรออยู่ หรือปิดผลที่ไม่ผ่าน — ผูกแล้วยกเลิกเองไม่ได้ (รุ่น/สถานะถูกตั้งตามรหัสแล้ว)
   */
  async cancel(userId: number): Promise<DualRoleState> {
    const { rows } = await pool.query(`SELECT role, dual_role_status FROM ms_users WHERE id = $1`, [userId]);
    const u = rows[0];
    if (!u) throw new Error('ไม่พบบัญชีผู้ใช้');

    if (u.role === 'alumni') {
      await pool.query(
        `UPDATE ms_users
         SET staff_position = NULL, dual_role_status = NULL, dual_role_requested_at = NULL,
             dual_role_reviewed_by = NULL, dual_role_reviewed_at = NULL
         WHERE id = $1`,
        [userId]
      );
    } else if (u.role === 'teacher') {
      // เงื่อนไขซ้ำใน WHERE กันแอดมินอนุมัติไประหว่างนั้น (แถวที่ approved แล้วไม่ถูกแตะ)
      const { rowCount } = await pool.query(
        `UPDATE ms_users
         SET pending_student_id = NULL, dual_role_status = NULL, dual_role_requested_at = NULL,
             dual_role_reviewed_by = NULL, dual_role_reviewed_at = NULL
         WHERE id = $1 AND dual_role_status IS DISTINCT FROM 'approved'`,
        [userId]
      );
      if (!rowCount) {
        throw new Error('ผูกรหัสนักศึกษาแล้ว ยกเลิกเองไม่ได้ กรุณาติดต่อผู้ดูแลระบบ');
      }
    } else {
      throw new Error('บัญชีผู้ดูแลระบบตั้งค่าบทบาทที่สองไม่ได้');
    }

    const state = await this.getState(userId);
    if (!state) throw new Error('ไม่พบบัญชีผู้ใช้');
    return state;
  }
}

export const dualRoleService = new DualRoleService();
