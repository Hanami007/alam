import { pool } from '@/lib/db';

/**
 * แจกแต้มโดยแอดมิน (รอบแจก) — ตาราง/ฟังก์ชันอยู่ใน migrations/1750000058000_point-campaigns.js
 * สร้างรอบ = แจกทันทีให้สมาชิกที่อนุมัติแล้ว (grant_point_campaign) · คนที่ได้รับอนุมัติก่อนวันสิ้นสุดได้อัตโนมัติด้วย trigger
 */

export interface PointCampaign {
  id: number;
  title: string;
  message: string | null;
  points: number;
  endsAt: string;
  createdAt: string;
  cancelledAt: string | null;
  createdByName: string | null;
  grantedCount: number;
  grantedPoints: number;
  state: 'active' | 'ended' | 'cancelled';
}

export interface CampaignInput {
  title: string;
  message: string | null;
  points: number;
  endsAt: Date;
}

const MAX_POINTS = 500;
const MAX_DAYS = 365;

/** ตรวจข้อมูลจากฟอร์ม — คืนข้อความผิดพลาด หรือ input ที่สะอาดแล้ว */
export function parseCampaignInput(body: unknown): { error: string } | { input: CampaignInput } {
  const b = (body ?? {}) as Record<string, unknown>;
  const title = typeof b.title === 'string' ? b.title.trim() : '';
  if (!title) return { error: 'กรุณาตั้งชื่อรอบแจกแต้ม' };
  if (title.length > 120) return { error: 'ชื่อรอบแจกยาวเกิน 120 ตัวอักษร' };
  const message = typeof b.message === 'string' ? b.message.trim() : '';
  if (message.length > 300) return { error: 'ข้อความแจ้งเตือนยาวเกิน 300 ตัวอักษร' };
  const points = Number(b.points);
  if (!Number.isInteger(points) || points < 1 || points > MAX_POINTS) {
    return { error: `จำนวนแต้มต้องเป็นจำนวนเต็ม 1–${MAX_POINTS}` };
  }
  const endsAt = new Date(String(b.endsAt ?? ''));
  if (Number.isNaN(endsAt.getTime())) return { error: 'กรุณาเลือกวันสิ้นสุด' };
  const now = Date.now();
  if (endsAt.getTime() <= now) return { error: 'วันสิ้นสุดต้องอยู่ในอนาคต' };
  if (endsAt.getTime() > now + MAX_DAYS * 86400000) return { error: `ตั้งวันสิ้นสุดได้ไม่เกิน ${MAX_DAYS} วัน` };
  return { input: { title, message: message || null, points, endsAt } };
}

export const pointCampaignService = {
  async list(): Promise<PointCampaign[]> {
    const { rows } = await pool.query(
      `SELECT c.id, c.title, c.message, c.points, c.ends_at, c.created_at, c.cancelled_at, u.name AS created_by_name,
              COALESCE(t.cnt, 0)::int AS granted_count, COALESCE(t.total, 0)::int AS granted_points
       FROM ms_point_campaigns c
       LEFT JOIN ms_users u ON u.id = c.created_by
       LEFT JOIN (
         SELECT reference_id, count(*) AS cnt, sum(points) AS total
         FROM tr_point_transactions WHERE reason = 'admin_grant' GROUP BY reference_id
       ) t ON t.reference_id = c.id::text
       ORDER BY c.created_at DESC`
    );
    const now = Date.now();
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      message: r.message,
      points: r.points,
      endsAt: r.ends_at,
      createdAt: r.created_at,
      cancelledAt: r.cancelled_at,
      createdByName: r.created_by_name,
      grantedCount: r.granted_count,
      grantedPoints: r.granted_points,
      state: r.cancelled_at ? 'cancelled' : new Date(r.ends_at).getTime() <= now ? 'ended' : 'active',
    }));
  },

  /** จำนวนสมาชิกที่จะได้แต้มทันทีเมื่อสร้างรอบ */
  async eligibleNow(): Promise<number> {
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM ms_users WHERE status = 'approved'`);
    return rows[0].n;
  },

  async create(input: CampaignInput, adminId: number): Promise<{ id: number; granted: number }> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `INSERT INTO ms_point_campaigns (title, message, points, ends_at, created_by)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [input.title, input.message, input.points, input.endsAt, adminId]
      );
      const id: number = rows[0].id;
      const { rows: g } = await client.query(`SELECT grant_point_campaign($1) AS n`, [id]);
      const granted: number = g[0].n;
      // target_type มี CHECK จำกัดชนิด → ไม่ระบุเป้าหมาย เก็บรายละเอียดใน metadata
      await client.query(
        `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
         VALUES ($1, 'create_point_campaign', NULL, NULL, $2)`,
        [
          adminId,
          JSON.stringify({
            campaignId: id,
            title: input.title,
            points: input.points,
            endsAt: input.endsAt.toISOString(),
            grantedNow: granted,
          }),
        ]
      );
      await client.query('COMMIT');
      return { id, granted };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  },

  /** หยุดรอบแจก — คนที่ได้รับอนุมัติหลังจากนี้จะไม่ได้แต้ม ส่วนแต้มที่แจกไปแล้วไม่ดึงคืน */
  async cancel(id: number, adminId: number): Promise<boolean> {
    const { rows } = await pool.query(
      `UPDATE ms_point_campaigns SET cancelled_at = now(), cancelled_by = $2
       WHERE id = $1 AND cancelled_at IS NULL AND ends_at > now()
       RETURNING id, title`,
      [id, adminId]
    );
    if (!rows.length) return false;
    await pool
      .query(
        `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
         VALUES ($1, 'cancel_point_campaign', NULL, NULL, $2)`,
        [adminId, JSON.stringify({ campaignId: id, title: rows[0].title })]
      )
      .catch((err) => console.error('[pointCampaignService] audit error:', err));
    return true;
  },
};
