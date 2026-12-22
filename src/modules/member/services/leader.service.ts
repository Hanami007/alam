import { createHash } from 'crypto';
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

/** คำถามปลดล็อกคลังภาพได้ไม่เกินรุ่นละเท่านี้ข้อ (DB บังคับด้วย — migration 050) */
export const MAX_UNLOCK_QUESTIONS = 5;

export interface UnlockQuestionItem {
  position: number;
  question: string;
  acceptedAnswers: string[];
}

export interface UnlockQuestionSet {
  generationId: number;
  generationLabel: string;
  questions: UnlockQuestionItem[];
  updatedAt: string | null;
}

/**
 * ข้อที่ผู้ใช้คนนี้ได้ของรุ่นนี้ — "สุ่ม" แบบคงที่ต่อคน (hash ของ user + รุ่น) คนเดิมเห็นข้อเดิมทุกครั้ง
 * กดรีเฟรชเพื่อเปลี่ยนไปข้อที่ง่ายกว่าไม่ได้ · ไม่ต้องเก็บตารางว่าใครได้ข้อไหน
 */
export function assignedIndex(userId: number, generationId: number, count: number): number {
  if (count <= 1) return 0;
  return createHash('sha256').update(`unlock:${userId}:${generationId}`).digest().readUInt32BE(0) % count;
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
      if (t.role === 'admin') throw new Error('บัญชีแอดมินมีสิทธิ์ทุกอย่างอยู่แล้ว ไม่ต้องเป็น Head');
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
          `คุณได้รับแต่งตั้งเป็น Head ${t.generation}`,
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

  // ─── คำถามปลดล็อกคลังภาพ (รุ่นละไม่เกิน 5 ข้อ สุ่มให้คนละ 1 ข้อ) ─────────────────────

  /** คำถามทั้งหมดของรุ่น (รวมคำตอบ — ใช้เฉพาะหน้าที่หัวหน้ารุ่น/แอดมินแก้ได้) */
  async getQuestions(generationId: number): Promise<UnlockQuestionSet> {
    const [{ rows: gen }, { rows }] = await Promise.all([
      pool.query(`SELECT id, label FROM ms_generations WHERE id = $1`, [generationId]),
      pool.query(
        `SELECT position, question, accepted_answers, updated_at FROM ms_generation_unlock_questions
         WHERE generation_id = $1 ORDER BY position`,
        [generationId]
      ),
    ]);
    return {
      generationId,
      generationLabel: gen[0]?.label ?? '',
      questions: rows.map((r) => ({ position: r.position, question: r.question, acceptedAnswers: r.accepted_answers })),
      updatedAt: rows.reduce<string | null>((max, r) => (!max || r.updated_at > max ? r.updated_at : max), null),
    };
  }

  async generationIdByLabel(label: string): Promise<number | null> {
    const { rows } = await pool.query(`SELECT id FROM ms_generations WHERE label = $1`, [label]);
    return rows[0]?.id ?? null;
  }

  /**
   * คำถามที่ผู้ใช้คนนี้ได้ของแต่ละรุ่น ตาม label ("รุ่น 28") — หน้าคลังภาพใช้แสดง (ไม่ส่งคำตอบออกไป)
   * แต่ละคนได้ข้อเดิมเสมอ (ตราบที่จำนวนข้อของรุ่นไม่เปลี่ยน)
   */
  async getQuestionsByLabel(userId: number): Promise<Map<string, string>> {
    try {
      const { rows } = await pool.query(
        `SELECT g.id, g.label, array_agg(q.question ORDER BY q.position) AS questions
         FROM ms_generation_unlock_questions q JOIN ms_generations g ON g.id = q.generation_id
         GROUP BY g.id, g.label`
      );
      return new Map(rows.map((r) => [r.label, r.questions[assignedIndex(userId, r.id, r.questions.length)]]));
    } catch {
      return new Map();
    }
  }

  /** แทนชุดคำถามของรุ่นทั้งชุด (1–5 ข้อ) — แถวที่คำถามว่างถูกข้าม */
  async setQuestions(
    generationId: number,
    items: { question: string; answers: string[] }[],
    actorId: number
  ): Promise<void> {
    const clean = items
      .map((it) => ({
        question: String(it.question ?? '').trim(),
        answers: [...new Set((it.answers ?? []).map((a) => String(a ?? '').trim()).filter(Boolean))],
      }))
      .filter((it) => it.question || it.answers.length);
    if (clean.length === 0) throw new Error('กรุณาตั้งคำถามอย่างน้อย 1 ข้อ');
    if (clean.length > MAX_UNLOCK_QUESTIONS) throw new Error(`ตั้งคำถามได้ไม่เกิน ${MAX_UNLOCK_QUESTIONS} ข้อ`);
    clean.forEach((it, i) => {
      const n = `ข้อ ${i + 1}: `;
      if (!it.question) throw new Error(`${n}กรุณากรอกคำถาม`);
      if (it.question.length > 200) throw new Error(`${n}คำถามต้องไม่เกิน 200 ตัวอักษร`);
      if (it.answers.length === 0) throw new Error(`${n}กรุณากรอกคำตอบที่ถูกต้องอย่างน้อย 1 คำตอบ`);
      if (it.answers.length > 10) throw new Error(`${n}ใส่คำตอบที่ยอมรับได้ไม่เกิน 10 แบบ`);
    });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`DELETE FROM ms_generation_unlock_questions WHERE generation_id = $1`, [generationId]);
      // ทุกข้อในคำสั่งเดียว (เดิม INSERT ทีละข้อ) — คำตอบแต่ละข้อเป็น array จึงส่งเป็น JSON แล้วแตกกลับใน SQL
      if (clean.length > 0) {
        await client.query(
          `INSERT INTO ms_generation_unlock_questions (generation_id, position, question, accepted_answers, updated_by)
           SELECT $1, q.ord, q.item->>'question',
                  ARRAY(SELECT jsonb_array_elements_text(q.item->'answers')), $3
           FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS q(item, ord)`,
          [generationId, JSON.stringify(clean.map((it) => ({ question: it.question, answers: it.answers }))), actorId]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * ตรวจคำตอบปลดล็อกรุ่น (ตาม label "รุ่น 28") กับคำถามข้อที่ผู้ใช้คนนี้ได้
   * - รุ่นที่ยังไม่มีคำถาม: ไม่ผ่าน — คลังภาพทุกรุ่นเปิดให้สมาชิกทุกคนขอดูได้ คำถามจึงเป็นด่านเดียว
   *   ต้องให้ Head หรือแอดมินตั้งคำถามก่อน (gallery.service ตอบข้อความนี้ก่อนถึงตรงนี้อยู่แล้ว)
   * - มีคำถาม: ผ่านเมื่อคำตอบตรงกับคำตอบใดคำตอบหนึ่งที่ยอมรับของข้อนั้น
   */
  async checkUnlockAnswer(generationLabel: string, answer: string, userId: number): Promise<boolean> {
    let set: { id: number; answers: string[][] } | null = null;
    try {
      const { rows } = await pool.query(
        `SELECT g.id, array_agg(array_to_json(q.accepted_answers) ORDER BY q.position) AS answers
         FROM ms_generation_unlock_questions q JOIN ms_generations g ON g.id = q.generation_id
         WHERE g.label = $1 GROUP BY g.id`,
        [generationLabel]
      );
      set = rows[0] ? { id: rows[0].id, answers: rows[0].answers } : null;
    } catch (err) {
      // DB พัง = ไม่ผ่าน (เดิมถือว่า "ไม่มีคำถาม" แล้วปล่อยปลดล็อกได้)
      console.error('[LeaderService] checkUnlockAnswer error:', err);
      return false;
    }
    if (!set || set.answers.length === 0) return false;
    const accepted = set.answers[assignedIndex(userId, set.id, set.answers.length)];
    const given = normalizeAnswer(answer);
    return given.length > 0 && accepted.some((a) => normalizeAnswer(a) === given);
  }
}

export const leaderService = new LeaderService();
