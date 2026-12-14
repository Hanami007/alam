import { pool } from '@/lib/db';
import { leaderService } from '@/modules/member/services/leader.service';

/**
 * คลังภาพเก่า (รูปจาก NAS) — การปลดล็อกดูรูปรายรุ่น
 * ระบบแท็กรูปอยู่ที่ nas-tag.service.ts ส่วนฟังก์ชันของคลังภาพแบบเก่า (media_assets: แท็ก/ปลดล็อกทีละรูป/
 * อัปโหลดรูปเอง) ไม่มีหน้าไหนเรียกใช้แล้ว จึงลบออกพร้อม route /api/gallery, /tag, /untag, /unlock
 */
// ตอบคำถามปลดล็อกผิดได้ไม่เกิน 5 ครั้งต่อ 15 นาที ต่อคนต่อรุ่น — คำตอบมักสั้น (ชื่ออาจารย์ ฯลฯ) เดาวนได้
// เก็บในหน่วยความจำของ server (แอปรันตัวเดียว) รีสตาร์ทแล้วนับใหม่
const WRONG_ANSWER_LIMIT = 5;
const WRONG_ANSWER_WINDOW_MS = 15 * 60 * 1000;
const wrongAnswers = new Map<string, number[]>();

function recentWrongAnswers(key: string): number[] {
  const since = Date.now() - WRONG_ANSWER_WINDOW_MS;
  const recent = (wrongAnswers.get(key) ?? []).filter((t) => t > since);
  if (recent.length > 0) wrongAnswers.set(key, recent);
  else wrongAnswers.delete(key);
  return recent;
}

/** แต้มที่ได้ตอนปลดล็อกคลังภาพรุ่นของตัวเอง (รุ่นอื่นปลดล็อกได้แต่ไม่ได้แต้ม) */
export const OWN_GENERATION_UNLOCK_POINTS = 10;

export class GalleryDbService {
  /**
   * ดึงรายการรุ่นที่ user ตอบคำถามปลดล็อกดูรูปแล้ว (tr_generation_unlocks — migration 048)
   */
  async getUserUnlockedGenerations(userId: number): Promise<string[]> {
    try {
      const { rows } = await pool.query(
        // ตอบเป็นชื่อโฟลเดอร์ NAS ("รุ่น N") ที่หน้าคลังภาพใช้เทียบ — ไม่ผูกกับชื่อรุ่นใน DB
        `SELECT 'รุ่น ' || g.gen_number AS generation
         FROM tr_generation_unlocks u
         JOIN ms_generations g ON g.id = u.generation_id
         WHERE u.user_id = $1`,
        [userId]
      );
      return rows.map((r) => r.generation);
    } catch {
      return [];
    }
  }

  /** ผู้ใช้ปลดล็อกรุ่นที่ gen_number นี้แล้วหรือยัง — ใช้ตรวจสิทธิ์ดูรูป/แท็กรูปฝั่ง server */
  async hasUnlockedGeneration(userId: number, genNumber: number): Promise<boolean> {
    const { rows } = await pool.query(
      `SELECT 1 FROM tr_generation_unlocks u JOIN ms_generations g ON g.id = u.generation_id
       WHERE u.user_id = $1 AND g.gen_number = $2 LIMIT 1`,
      [userId, genNumber]
    );
    return rows.length > 0;
  }

  /**
   * ปลดล็อกทำเนียบรุ่นเมื่อตอบคำถามประจำรุ่นถูกต้อง — ดูได้ทุกรุ่น (ตัดสินใจโดยทีม 14 ธ.ค. 2569)
   * - คำถาม/คำตอบตั้งโดย Head หรือแอดมิน (ms_generation_unlock_questions รุ่นละไม่เกิน 5 ข้อ)
   *   แต่ละคนได้คำถามสุ่ม 1 ข้อ ตรวจกับข้อของคนนั้นเท่านั้น — รุ่นที่ยังไม่มีคำถามปลดล็อกไม่ได้
   * - ได้ +10 แต้มเฉพาะรุ่นของตัวเอง (ms_users.generation_id) กันปั๊มแต้มด้วยการไล่ตอบทุกรุ่น
   */
  async unlockGeneration(
    userId: number,
    generation: string,
    answer: string
  ): Promise<{ success: boolean; pointsEarned: number; alreadyUnlocked: boolean; error?: string }> {
    try {
      // ต้องเป็นรุ่นที่มีอยู่จริง — เดิมรับชื่อรุ่นอะไรก็ได้ ส่ง "x1", "x2", ... ไปเรื่อยๆ ได้แต้มไม่จำกัด
      const { rows: gen } = await pool.query(
        `SELECT g.id,
                EXISTS (SELECT 1 FROM ms_generation_unlock_questions q WHERE q.generation_id = g.id) AS has_question
         FROM ms_generations g WHERE g.label = $1`,
        [generation]
      );
      if (gen.length === 0) {
        return { success: false, pointsEarned: 0, alreadyUnlocked: false, error: 'ไม่พบรุ่นนี้ในระบบ' };
      }
      const generationId: number = gen[0].id;

      const { rows: existing } = await pool.query(
        `SELECT 1 FROM tr_generation_unlocks WHERE user_id = $1 AND generation_id = $2`,
        [userId, generationId]
      );
      if (existing.length > 0) {
        return { success: true, pointsEarned: 0, alreadyUnlocked: true };
      }

      if (!gen[0].has_question) {
        return {
          success: false,
          pointsEarned: 0,
          alreadyUnlocked: false,
          error: 'รุ่นนี้ยังไม่ได้ตั้งคำถามปลดล็อก ต้องรอ Head ของรุ่นหรือผู้ดูแลระบบตั้งคำถามก่อน',
        };
      }

      const attemptKey = `${userId}:${generation}`;
      const recent = recentWrongAnswers(attemptKey);
      if (recent.length >= WRONG_ANSWER_LIMIT) {
        const waitMin = Math.ceil((recent[0] + WRONG_ANSWER_WINDOW_MS - Date.now()) / 60000);
        return { success: false, pointsEarned: 0, alreadyUnlocked: false, error: `ตอบผิดหลายครั้งเกินไป ลองใหม่ในอีก ${waitMin} นาที` };
      }
      if (!(await leaderService.checkUnlockAnswer(generation, answer, userId))) {
        wrongAnswers.set(attemptKey, [...recent, Date.now()]);
        return { success: false, pointsEarned: 0, alreadyUnlocked: false, error: 'คำตอบไม่ถูกต้อง ลองใหม่อีกครั้ง' };
      }

      // สิทธิ์ดูรูป + แต้ม (ถ้าเป็นรุ่นตัวเอง) บันทึกพร้อมกันใน transaction เดียว
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        // กดปลดล็อกซ้อนกัน 2 ครั้งพร้อมกัน: ครั้งที่สองชน PRIMARY KEY แล้วไม่ได้อะไรเพิ่ม
        const { rows: unlocked } = await client.query(
          `INSERT INTO tr_generation_unlocks (user_id, generation_id) VALUES ($1, $2)
           ON CONFLICT DO NOTHING RETURNING generation_id`,
          [userId, generationId]
        );
        if (unlocked.length === 0) {
          await client.query('ROLLBACK');
          return { success: true, pointsEarned: 0, alreadyUnlocked: true };
        }

        let pointsEarned = 0;
        const { rows: me } = await client.query(`SELECT generation_id FROM ms_users WHERE id = $1`, [userId]);
        if (me[0]?.generation_id === generationId) {
          // users.total_points คำนวณใหม่อัตโนมัติ (trigger trg_sync_total_points)
          // ON CONFLICT: เคยได้แต้มรุ่นนี้ไปแล้ว (ก่อน migration 048) ไม่ได้ซ้ำ — unique index จาก migration 028/042
          const { rows: awarded } = await client.query(
            `INSERT INTO tr_point_transactions (user_id, points, reason, reference_id)
             VALUES ($1, $2, 'unlock_generation', $3)
             ON CONFLICT (user_id, reason, reference_id) WHERE reason IN ('unlock_generation', 'birthday_wish', 'comment_post', 'comment_poll') DO NOTHING
             RETURNING id`,
            [userId, OWN_GENERATION_UNLOCK_POINTS, String(generationId)]
          );
          if (awarded.length > 0) pointsEarned = OWN_GENERATION_UNLOCK_POINTS;
        }

        await client.query('COMMIT');
        return { success: true, pointsEarned, alreadyUnlocked: false };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    } catch (err) {
      // เดิมตอบ success: true แม้บันทึกไม่สำเร็จ (ผู้ใช้เห็นว่าปลดล็อกแล้วแต่ไม่ได้แต้มจริง)
      console.error('[GalleryDbService] unlockGeneration error:', err);
      return { success: false, pointsEarned: 0, alreadyUnlocked: false, error: 'ปลดล็อกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง' };
    }
  }
}

export const galleryDbService = new GalleryDbService();
