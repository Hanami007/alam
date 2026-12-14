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

export class GalleryDbService {
  /**
   * ดึงรายการรุ่นที่ user ตอบคำถามปลดล็อกดูรูปแล้ว
   */
  async getUserUnlockedGenerations(userId: number): Promise<string[]> {
    try {
      const { rows } = await pool.query(
        // ตอบเป็นชื่อโฟลเดอร์ NAS ("รุ่น N") ที่หน้าคลังภาพใช้เทียบ — ไม่ผูกกับชื่อรุ่นใน DB
        `SELECT 'รุ่น ' || g.gen_number AS generation
         FROM tr_point_transactions t
         JOIN ms_generations g ON g.id::text = t.reference_id
         WHERE t.user_id = $1 AND t.reason = 'unlock_generation'`,
        [userId]
      );
      return rows.map((r) => r.generation);
    } catch {
      return [];
    }
  }

  /**
   * ปลดล็อกทำเนียบรุ่นเมื่อตอบคำถามประจำรุ่นถูกต้อง (+10 แต้ม)
   * คำถาม/คำตอบตั้งโดยหัวหน้ารุ่น (ms_generation_unlock_questions รุ่นละไม่เกิน 5 ข้อ) แต่ละคนได้คำถามสุ่ม 1 ข้อ
   * ตรวจกับข้อของคนนั้นเท่านั้น — รุ่นที่ยังไม่มีคำถามปลดล็อกได้เลย
   */
  async unlockGeneration(
    userId: number,
    generation: string,
    answer: string
  ): Promise<{ success: boolean; pointsEarned: number; alreadyUnlocked: boolean; error?: string }> {
    try {
      // ต้องเป็นรุ่นที่มีอยู่จริง — เดิมรับชื่อรุ่นอะไรก็ได้ และรุ่นที่ไม่มีคำถามปลดล็อกได้ทันที
      // ส่ง "x1", "x2", ... ไปเรื่อยๆ ได้แต้มครั้งละ 10 ไม่จำกัด
      const { rows: gen } = await pool.query(
        `SELECT id FROM ms_generations WHERE label = $1`,
        [generation]
      );
      if (gen.length === 0) {
        return { success: false, pointsEarned: 0, alreadyUnlocked: false, error: 'ไม่พบรุ่นนี้ในระบบ' };
      }
      // สมุดแต้มเก็บ id รุ่น (ไม่ใช่ชื่อ) — เปลี่ยนชื่อรุ่นทีหลังสิทธิ์ไม่หาย (migration 042)
      const generationRef = String(gen[0].id);

      const { rows: existing } = await pool.query(
        `SELECT id FROM tr_point_transactions WHERE user_id = $1 AND reason = 'unlock_generation' AND reference_id = $2`,
        [userId, generationRef]
      );
      if (existing.length > 0) {
        return { success: true, pointsEarned: 0, alreadyUnlocked: true };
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

      // users.total_points คำนวณใหม่จาก tr_point_transactions อัตโนมัติ (trigger trg_sync_total_points)
      // ON CONFLICT: กดปลดล็อกซ้อนกัน 2 ครั้งพร้อมกันได้แต้มครั้งเดียว (unique index จาก migration 028)
      const points = 10;
      const { rows: inserted } = await pool.query(
        `INSERT INTO tr_point_transactions (user_id, points, reason, reference_id)
         VALUES ($1, $2, 'unlock_generation', $3)
         ON CONFLICT (user_id, reason, reference_id) WHERE reason IN ('unlock_generation', 'birthday_wish', 'comment_post', 'comment_poll') DO NOTHING
         RETURNING id`,
        [userId, points, generationRef]
      );
      if (inserted.length === 0) return { success: true, pointsEarned: 0, alreadyUnlocked: true };

      return { success: true, pointsEarned: points, alreadyUnlocked: false };
    } catch (err) {
      // เดิมตอบ success: true แม้บันทึกไม่สำเร็จ (ผู้ใช้เห็นว่าปลดล็อกแล้วแต่ไม่ได้แต้มจริง)
      console.error('[GalleryDbService] unlockGeneration error:', err);
      return { success: false, pointsEarned: 0, alreadyUnlocked: false, error: 'ปลดล็อกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง' };
    }
  }
}

export const galleryDbService = new GalleryDbService();
