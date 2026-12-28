import { pool } from '@/lib/db';

export class NotificationDbService {
  /** สร้างการแจ้งเตือนให้ผู้ใช้ 1 คน */
  async createNotification(
    userId: number,
    type: string,
    title: string,
    message: string,
    link?: string,
    referenceId?: string
  ) {
    const { rows } = await pool.query(
      `INSERT INTO tr_notifications (user_id, type, title, message, link, reference_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [userId, type, title, message, link ?? null, referenceId ? String(referenceId) : null]
    );
    return rows[0];
  }

  /** แจ้งเตือนแอดมินทุกคนเมื่อมีคนสมัครใหม่ */
  async notifyAdminNewRegistration(newUserId: number, applicantName: string, generationLabel?: string) {
    const { rows: admins } = await pool.query(`SELECT id FROM ms_users WHERE role = 'admin'`);
    const genText = generationLabel ? ` (${generationLabel})` : '';
    for (const admin of admins) {
      await this.createNotification(
        admin.id,
        'admin_pending',
        'มีผู้สมัครสมาชิกใหม่รอการอนุมัติ',
        `${applicantName}${genText} ได้ลงทะเบียนเข้าสู่ระบบ โปรดตรวจสอบและอนุมัติในแดชบอร์ด`,
        '/admin',
        String(newUserId)
      );
    }
  }

  /** แจ้งเตือนแอดมินทุกคนเมื่อสมาชิกขอบทบาทที่สอง (อาจารย์/บุคลากร หรือผูกรหัสนักศึกษาของอาจารย์) */
  async notifyAdminDualRoleRequest(userId: number, memberName: string, requestText: string) {
    const { rows: admins } = await pool.query(`SELECT id FROM ms_users WHERE role = 'admin'`);
    for (const admin of admins) {
      await this.createNotification(
        admin.id,
        'admin_pending',
        'มีคำขอยืนยันบทบาทที่สอง',
        `${memberName} ${requestText} โปรดตรวจสอบในแดชบอร์ด (เมนูอนุมัติสมาชิก)`,
        '/admin',
        String(userId)
      );
    }
  }

  /** แจ้งเตือนหัวหน้ารุ่นของผู้สมัคร (คนเดียวที่ยืนยันได้นอกจากแอดมิน — ดู leader.service) */
  async notifyBatchmatesNewRegistration(
    generationOptionId: number,
    newUserId: number,
    applicantName: string,
    studentId?: string
  ) {
    if (!generationOptionId) return;

    let batchmates: { id: number }[] = [];
    try {
      ({ rows: batchmates } = await pool.query(
        `SELECT u.id FROM ms_generations g
         JOIN ms_users u ON u.id = g.leader_user_id
         WHERE g.id = $1 AND u.status = 'approved' AND u.id != $2`,
        [generationOptionId, newUserId]
      ));
    } catch {
      return; // ยังไม่ได้รัน migration หัวหน้ารุ่น
    }

    const studentIdText = studentId ? ` (รหัส ${studentId})` : '';
    for (const mate of batchmates) {
      await this.createNotification(
        mate.id,
        'batchmate_pending',
        'สมาชิกใหม่ในรุ่นของคุณรอการยืนยัน',
        `${applicantName}${studentIdText} ได้สมัครเข้าสู่ระบบในรุ่นของคุณ ในฐานะ Head ช่วยตรวจสอบและยืนยันตัวตน`,
        '/member/approvals',
        String(newUserId)
      );
    }
  }

  /** ดึงการแจ้งเตือนของผู้ใช้ */
  async getUserNotifications(userId: number, limit = 20) {
    const { rows } = await pool.query(
      `SELECT id, user_id, type, title, message, link, reference_id, is_read, created_at
       FROM tr_notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, limit]
    );
    return rows;
  }

  /** นับจำนวนการแจ้งเตือนที่ยังไม่ได้อ่าน */
  async getUnreadNotificationCount(userId: number): Promise<number> {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int as count FROM tr_notifications WHERE user_id = $1 AND is_read = false`,
      [userId]
    );
    return rows[0]?.count ?? 0;
  }

  /** ทำเครื่องหมายว่าอ่านแล้ว */
  async markNotificationAsRead(notifId: number, userId: number) {
    const { rows } = await pool.query(
      `UPDATE tr_notifications SET is_read = true, read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2 RETURNING id, is_read`,
      [notifId, userId]
    );
    return rows[0] ?? null;
  }

  /** ทำเครื่องหมายว่าอ่านทั้งหมดแล้ว */
  async markAllNotificationsAsRead(userId: number) {
    await pool.query(`UPDATE tr_notifications SET is_read = true, read_at = now() WHERE user_id = $1 AND is_read = false`, [userId]);
    return { success: true };
  }
}

export const notificationDbService = new NotificationDbService();
