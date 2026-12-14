import { pool } from '@/lib/db';
import { notificationDbService } from '@/modules/notifications/services/notification.service';

/**
 * หัวหน้ารุ่น (ms_generations.leader_user_id) และคำถามปลดล็อกคลังภาพของรุ่น (ms_generation_unlock_questions)
 * ดู migration 1750000041000_generation-leader-on-generations
 *
 * หัวหน้ารุ่นแยกจาก users.role และ users.student_status — เป็นข้อมูลของรุ่น
 * รุ่นละ 1 คน คนละ 1 รุ่น หัวหน้าต้องอยู่รุ่นนั้น (DB บังคับทั้ง 3 ข้อ) แอดมินแต่งตั้ง/ถอด ศิษย์ปัจจุบันเป็นได้
 */

export interface GenerationLeader {
  generationId: number;
  generationLabel: string;
  userId: number;
  name: string;
}

export interface UnlockQuestion {
  generationId: number;
  generationLabel: string;
  question: string;
  acceptedAnswers: string[];
  updatedAt: string;
}

/** เทียบคำตอบแบบไม่สนช่องว่าง ตัวพิมพ์ และจุด/ขีด เช่น "อ. สมชาย" = "อ.สมชาย" = "อสมชาย" */
export function normalizeAnswer(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/[\s.\-_,'"]/g, '');
}

export class LeaderService {
  /** รุ่นที่ผู้ใช้นี้เป็นหัวหน้า (null = ไม่ใช่หัวหน้ารุ่น หรือยังไม่ได้รัน migration) */
  async getLeaderGeneration(userId: number): Promise<{ id: number; label: string } | null> {
    try {
      const { rows } = await pool.query(
        `SELECT g.id, g.label FROM ms_generations g WHERE g.leader_user_id = $1`,
        [userId]
      );
      return rows[0] ?? null;
    } catch {
      return null;
    }
  }

  async listLeaders(): Promise<GenerationLeader[]> {
    try {
      const { rows } = await pool.query(
        `SELECT g.id AS generation_id, g.label, g.leader_user_id AS user_id, u.name
         FROM ms_generations g
         JOIN ms_users u ON u.id = g.leader_user_id`
      );
      return rows.map((r) => ({ generationId: r.generation_id, generationLabel: r.label, userId: r.user_id, name: r.name }));
    } catch {
      return [];
    }
  }

  /**
   * แต่งตั้งหัวหน้ารุ่น (รุ่นตามข้อมูลของผู้ใช้เอง) — ถ้ารุ่นนั้นมีหัวหน้าอยู่แล้วจะถูกแทนที่
   * คืนชื่อหัวหน้าคนเดิมที่ถูกแทน (ถ้ามี)
   */
  async appoint(userId: number, actorId: number): Promise<{ generationLabel: string; replacedName: string | null }> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: target } = await client.query(
        `SELECT u.id, u.name, u.role, u.status, u.generation_id, g.label AS generation
         FROM ms_users u LEFT JOIN ms_generations g ON g.id = u.generation_id
         WHERE u.id = $1`,
        [userId]
      );
      const t = target[0];
      if (!t) throw new Error('ไม่พบสมาชิก');
      if (t.role === 'admin') throw new Error('บัญชีแอดมินมีสิทธิ์ทุกอย่างอยู่แล้ว ไม่ต้องเป็นหัวหน้ารุ่น');
      if (t.status !== 'approved') throw new Error('แต่งตั้งได้เฉพาะสมาชิกที่อนุมัติแล้ว');
      if (!t.generation_id) throw new Error('สมาชิกคนนี้ยังไม่ได้ระบุรุ่น');

      // ล็อกแถวรุ่นก่อนเสมอ (กันแต่งตั้งซ้อนกัน) แล้วค่อยดูหัวหน้าคนเดิม — เดิมล็อกพร้อม JOIN ชื่อ
      // ถ้ารุ่นยังไม่มีหัวหน้าจะไม่ได้ล็อกอะไร และถ้ารออีกคนแต่งตั้งเสร็จ JOIN ใช้ข้อมูลเก่า ได้ replacedName ว่าง
      const { rows: locked } = await client.query(
        `SELECT leader_user_id FROM ms_generations WHERE id = $1 FOR UPDATE`,
        [t.generation_id]
      );
      const previousLeaderId: number | null = locked[0]?.leader_user_id ?? null;
      const { rows: previous } =
        previousLeaderId && previousLeaderId !== userId
          ? await client.query(`SELECT name FROM ms_users WHERE id = $1`, [previousLeaderId])
          : { rows: [] as { name: string }[] };
      // คนละ 1 รุ่น: ถ้าคนนี้เป็นหัวหน้ารุ่นอื่นค้างอยู่ (ข้อมูลเก่า) ปลดก่อน ไม่งั้นติด UNIQUE
      await client.query(`UPDATE ms_generations SET leader_user_id = NULL WHERE leader_user_id = $1 AND id <> $2`, [
        userId,
        t.generation_id,
      ]);
      await client.query(
        `UPDATE ms_generations SET leader_user_id = $2, leader_appointed_by = $3, leader_appointed_at = now()
         WHERE id = $1`,
        [t.generation_id, userId, actorId]
      );
      await client.query(
        `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
         VALUES ($1, 'appoint_generation_leader', 'user', $2, $3)`,
        [actorId, userId, JSON.stringify({ name: t.name, generation: t.generation, replaced: previous[0]?.name ?? null })]
      );
      await client.query('COMMIT');

      await notificationDbService
        .createNotification(
          userId,
          'system',
          `คุณได้รับแต่งตั้งเป็นหัวหน้า${t.generation}`,
          'ยืนยันสมาชิกใหม่ของรุ่น และตั้งคำถามปลดล็อกคลังภาพของรุ่นได้ที่เมนู "จัดการรุ่น"',
          '/member/approvals'
        )
        .catch(() => {});

      return { generationLabel: t.generation, replacedName: previous[0]?.name ?? null };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async remove(userId: number, actorId: number): Promise<boolean> {
    const { rows } = await pool.query(
      `UPDATE ms_generations SET leader_user_id = NULL WHERE leader_user_id = $1
       RETURNING label AS generation`,
      [userId]
    );
    if (rows.length === 0) return false;
    await pool
      .query(
        `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
         VALUES ($1, 'remove_generation_leader', 'user', $2, $3)`,
        [actorId, userId, JSON.stringify({ generation: rows[0].generation })]
      )
      .catch(() => {});
    return true;
  }

  // ─── คำถามปลดล็อกคลังภาพ ────────────────────────────────────────────────

  async getQuestion(generationId: number): Promise<UnlockQuestion | null> {
    try {
      const { rows } = await pool.query(
        `SELECT q.generation_id, g.label, q.question, q.accepted_answers, q.updated_at
         FROM ms_generation_unlock_questions q JOIN ms_generations g ON g.id = q.generation_id
         WHERE q.generation_id = $1`,
        [generationId]
      );
      const r = rows[0];
      return r
        ? { generationId: r.generation_id, generationLabel: r.label, question: r.question, acceptedAnswers: r.accepted_answers, updatedAt: r.updated_at }
        : null;
    } catch {
      return null;
    }
  }

  /** คำถามของทุกรุ่น ตาม label ("รุ่น 28") — ใช้แทนคำถามตายตัวในคลังภาพ (ไม่ส่งคำตอบออกไป) */
  async getQuestionsByLabel(): Promise<Map<string, string>> {
    try {
      const { rows } = await pool.query(
        `SELECT g.label, q.question FROM ms_generation_unlock_questions q
         JOIN ms_generations g ON g.id = q.generation_id`
      );
      return new Map(rows.map((r) => [r.label, r.question]));
    } catch {
      return new Map();
    }
  }

  async setQuestion(generationId: number, question: string, answers: string[], actorId: number): Promise<void> {
    const cleanQuestion = question.trim();
    const cleanAnswers = [...new Set(answers.map((a) => a.trim()).filter(Boolean))];
    if (!cleanQuestion) throw new Error('กรุณากรอกคำถาม');
    if (cleanQuestion.length > 200) throw new Error('คำถามต้องไม่เกิน 200 ตัวอักษร');
    if (cleanAnswers.length === 0) throw new Error('กรุณากรอกคำตอบที่ถูกต้องอย่างน้อย 1 คำตอบ');
    if (cleanAnswers.length > 10) throw new Error('ใส่คำตอบที่ยอมรับได้ไม่เกิน 10 แบบ');

    await pool.query(
      `INSERT INTO ms_generation_unlock_questions (generation_id, question, accepted_answers, updated_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (generation_id) DO UPDATE
         SET question = EXCLUDED.question, accepted_answers = EXCLUDED.accepted_answers,
             updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [generationId, cleanQuestion, cleanAnswers, actorId]
    );
  }

  /**
   * ตรวจคำตอบปลดล็อกรุ่น (ตาม label "รุ่น 28")
   * - รุ่นที่ยังไม่มีคำถาม: ผ่าน (เหมือนเดิมก่อนมีระบบนี้)
   * - มีคำถาม: ผ่านเมื่อคำตอบตรงกับคำตอบใดคำตอบหนึ่งที่ยอมรับ
   */
  async checkUnlockAnswer(generationLabel: string, answer: string): Promise<boolean> {
    let accepted: string[] | null = null;
    try {
      const { rows } = await pool.query(
        `SELECT q.accepted_answers FROM ms_generation_unlock_questions q
         JOIN ms_generations g ON g.id = q.generation_id
         WHERE g.label = $1`,
        [generationLabel]
      );
      accepted = rows[0]?.accepted_answers ?? null;
    } catch (err) {
      // DB พัง = ไม่ผ่าน (เดิมถือว่า "ไม่มีคำถาม" แล้วปล่อยปลดล็อกได้)
      console.error('[LeaderService] checkUnlockAnswer error:', err);
      return false;
    }
    // รุ่นที่ยังไม่ได้ตั้งคำถาม = ปลดล็อกไม่ได้ (ตัดสินใจโดยทีม 14 ธ.ค. 2569)
    // เดิมตอบ true ทำให้พิมพ์อะไรก็ผ่าน — พอเปิดคลังภาพให้ดูทุกรุ่น ทุกคนจะเปิดดูรูปทุกรุ่นได้ทันทีโดยไม่ต้องรู้คำตอบ
    if (!accepted || accepted.length === 0) return false;
    const given = normalizeAnswer(answer);
    return given.length > 0 && accepted.some((a) => normalizeAnswer(a) === given);
  }
}

export const leaderService = new LeaderService();
