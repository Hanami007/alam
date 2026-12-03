import { pool } from '@/lib/db';
import { notificationDbService } from '@/modules/notifications/services/notification.service';
import { leaderService } from '@/modules/member/services/leader.service';

export class MemberDbService {
  /** ดึงรายการเพื่อนร่วมรุ่นที่รออนุมัติ */
  async getPendingBatchmates(generationOptionId: number) {
    if (!generationOptionId) return [];

    const { rows } = await pool.query(
      `SELECT u.id, u.student_id, u.name, u.email, u.student_status, u.admission_year,
              u.created_at, gen.label as generation, prov.label as province
       FROM ms_users u
       LEFT JOIN ms_generations gen ON gen.id = u.generation_id
       LEFT JOIN ms_locations prov ON prov.id = u.hometown_location_id
       WHERE u.generation_id = $1 AND u.status = 'pending'
       ORDER BY u.created_at DESC`,
      [generationOptionId]
    );
    return rows;
  }

  /**
   * ยืนยันตัวตนผู้สมัคร — ทำได้ 2 แบบ:
   *  - หัวหน้ารุ่น (ms_generations.leader_user_id) ของรุ่นผู้สมัคร: ยืนยันได้เฉพาะผู้สมัครที่ยัง pending
   *    (เดิมเพื่อนร่วมรุ่นทุกคนยืนยันได้ เปลี่ยนเป็นหัวหน้ารุ่นเท่านั้นเพื่อความน่าเชื่อถือ)
   *  - แอดมิน: ยืนยันได้ทุกรุ่น รวมถึงคนที่เคยถูกปฏิเสธไปแล้ว (เปลี่ยนใจได้)
   * หัวหน้ารุ่นห้ามอนุมัติคนที่แอดมินปฏิเสธไปแล้ว ไม่งั้นการปฏิเสธของแอดมินไม่มีผล
   */
  async approveBatchmate(applicantId: number, approverUserId: number) {
    const { rows: approver } = await pool.query(
      `SELECT id, name, role, status, generation_id FROM ms_users WHERE id = $1`,
      [approverUserId]
    );
    if (!approver.length) throw new Error('ไม่พบข้อมูลผู้กดยืนยัน');
    if (approver[0].status !== 'approved') throw new Error('บัญชีของคุณยังไม่ได้รับการยืนยัน จึงยืนยันผู้อื่นไม่ได้');
    const isAdmin = approver[0].role === 'admin';

    const { rows: applicant } = await pool.query(
      `SELECT id, name, generation_id, status FROM ms_users WHERE id = $1`,
      [applicantId]
    );
    if (!applicant.length) throw new Error('ไม่พบข้อมูลผู้สมัคร');
    if (applicant[0].id === approver[0].id) throw new Error('ไม่สามารถยืนยันตัวตนให้ตัวเองได้');
    if (applicant[0].status === 'approved') return applicant[0];

    if (!isAdmin) {
      if (applicant[0].status !== 'pending') {
        throw new Error('ผู้สมัครรายนี้ถูกผู้ดูแลระบบปฏิเสธแล้ว เฉพาะผู้ดูแลระบบเท่านั้นที่เปลี่ยนสถานะได้');
      }
      const leaderOf = await leaderService.getLeaderGeneration(approver[0].id);
      if (!leaderOf || leaderOf.id !== applicant[0].generation_id) {
        throw new Error('เฉพาะหัวหน้ารุ่นของผู้สมัครหรือผู้ดูแลระบบเท่านั้นที่ยืนยันตัวตนได้');
      }
    }

    // เงื่อนไข status ใน WHERE กันกรณีแอดมินปฏิเสธพร้อมกับที่เพื่อนกดยืนยัน (race)
    const { rows: updated } = await pool.query(
      `UPDATE ms_users SET status = 'approved'
       WHERE id = $1 AND (status = 'pending' OR $2::boolean)
       RETURNING id, name, status, email`,
      [applicantId, isAdmin]
    );
    if (!updated.length) throw new Error('สถานะผู้สมัครเปลี่ยนไปแล้ว กรุณารีเฟรชหน้า');

    const approverLabel = isAdmin ? 'ผู้ดูแลระบบ' : 'หัวหน้ารุ่น';
    await pool.query(
      `INSERT INTO tr_user_verifications (user_id, verified_by, source, status, remark)
       VALUES ($1, $2, $3, 'approved', $4)`,
      [
        applicantId,
        approverUserId,
        isAdmin ? 'admin_manual' : 'generation_leader',
        `ยืนยันตัวตนโดย${approverLabel}: ${approver[0].name}`,
      ]
    );

    await notificationDbService.createNotification(
      applicantId,
      'user_approved',
      'ยินดีต้อนรับสู่ CS MJU CONNECT!',
      `บัญชีของคุณได้รับการยืนยันตัวตนโดย${approverLabel} (${approver[0].name}) เรียบร้อยแล้ว สามารถเข้าใช้งานระบบได้ทันที`,
      '/feed'
    );

    if (!isAdmin) {
      const { rows: admins } = await pool.query(`SELECT id FROM ms_users WHERE role = 'admin'`);
      for (const admin of admins) {
        await notificationDbService.createNotification(
          admin.id,
          'system',
          'หัวหน้ารุ่นยืนยันสมาชิกแล้ว',
          `${approver[0].name} (หัวหน้ารุ่น) ได้ยืนยันตัวตน ${applicant[0].name} เรียบร้อยแล้ว`,
          '/member/approvals'
        );
      }
    }

    return updated[0];
  }

  /** แอดมินปฏิเสธผู้สมัคร (เพื่อนร่วมรุ่นปฏิเสธไม่ได้ ทำได้แค่ยืนยัน) — ลบ session ที่ค้างอยู่ทิ้งด้วย */
  async rejectApplicant(applicantId: number, adminUserId: number, remark?: string) {
    const { rows: updated } = await pool.query(
      `UPDATE ms_users SET status = 'rejected'
       WHERE id = $1 AND role <> 'admin' AND status <> 'rejected'
       RETURNING id, name, status`,
      [applicantId]
    );
    if (!updated.length) throw new Error('ไม่พบผู้สมัคร หรือผู้สมัครถูกปฏิเสธไปแล้ว');

    await pool.query(`DELETE FROM sys_sessions WHERE user_id = $1`, [applicantId]);
    await pool.query(
      `INSERT INTO tr_user_verifications (user_id, verified_by, source, status, remark)
       VALUES ($1, $2, 'admin_manual', 'rejected', $3)`,
      [applicantId, adminUserId, remark || null]
    );
    return updated[0];
  }
}

export const memberDbService = new MemberDbService();
