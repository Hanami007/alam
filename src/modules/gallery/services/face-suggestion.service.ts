import { pool } from '@/lib/db';
import { alumniMemberSql } from '@/lib/member-roles';
import { notificationDbService } from '@/modules/notifications/services/notification.service';
import { parsePhotoPath } from './nas-tag.service';

/**
 * นำผลจับคู่ใบหน้า (scripts/face-match/match.py → CSV) เข้าเป็น "แท็กรอยืนยัน" ของเจ้าตัว
 *
 * - ใช้เฉพาะแถว decision = suggest และรหัสนักศึกษาตรงกับสมาชิกที่อนุมัติแล้ว
 * - แท็ก source = face_match, tagged_by ว่าง, status pending → เจ้าตัวเห็นในอัลบั้มของฉันและแจ้งเตือน photo_tag
 *   คนอื่นไม่เห็นจนกว่าเจ้าตัวกดยอมรับ (กฎเดียวกับแท็กจากสมาชิก) — ปฏิเสธแล้วระบบไม่เสนอรูปเดิมซ้ำ
 * - apply = false: นับอย่างเดียว ไม่เขียน DB
 */

export interface FaceSuggestionRow {
  nasPath: string;
  studentId: string;
  decision: string;
}

export interface FaceImportSummary {
  created: number;
  alreadyTagged: number;
  noMember: number;
  skippedLow: number;
  invalidPath: number;
}

export async function importFaceSuggestions(
  rows: FaceSuggestionRow[],
  adminId: number,
  { apply }: { apply: boolean }
): Promise<FaceImportSummary> {
  const summary: FaceImportSummary = { created: 0, alreadyTagged: 0, noMember: 0, skippedLow: 0, invalidPath: 0 };
  const client = await pool.connect();
  const created: { tagId: number; userId: number; generation: string }[] = [];
  try {
    await client.query('BEGIN');
    for (const row of rows) {
      if (row.decision !== 'suggest' || !row.studentId) {
        summary.skippedLow++;
        continue;
      }
      const parsed = parsePhotoPath(row.nasPath);
      if (!parsed) {
        summary.invalidPath++;
        continue;
      }
      const { rows: member } = await client.query(
        `SELECT id FROM ms_users WHERE student_id = $1 AND status = 'approved' AND ${alumniMemberSql('ms_users')}`,
        [row.studentId]
      );
      if (!member[0]) {
        summary.noMember++;
        continue;
      }
      const { rows: existing } = await client.query(
        `SELECT 1 FROM tr_photo_tags t JOIN ms_gallery_photos p ON p.id = t.photo_id
         WHERE p.nas_path = $1 AND t.tagged_user_id = $2`,
        [row.nasPath, member[0].id]
      );
      if (existing[0]) {
        summary.alreadyTagged++; // รวมรูปที่เจ้าตัวเคยปฏิเสธ (declined) — ไม่เสนอซ้ำ
        continue;
      }
      summary.created++;
      if (!apply) continue;

      const genNumber = Number(/(\d+)/.exec(parsed.generation)?.[1]);
      const { rows: photo } = await client.query(
        `INSERT INTO ms_gallery_photos (nas_path, generation_id, folder, file_name, registered_by)
         VALUES ($1, (SELECT id FROM ms_generations WHERE gen_number = $2), $3, $4, $5)
         ON CONFLICT (nas_path) DO UPDATE SET nas_path = EXCLUDED.nas_path
         RETURNING id`,
        [row.nasPath, genNumber, parsed.folder, row.nasPath.slice(row.nasPath.lastIndexOf('/') + 1), adminId]
      );
      const { rows: tag } = await client.query(
        `INSERT INTO tr_photo_tags (photo_id, tagged_user_id, tagged_by, status, source)
         VALUES ($1, $2, NULL, 'pending', 'face_match')
         ON CONFLICT (photo_id, tagged_user_id) DO NOTHING
         RETURNING id`,
        [photo[0].id, member[0].id]
      );
      if (tag[0]) created.push({ tagId: tag[0].id, userId: member[0].id, generation: parsed.generation });
    }
    if (apply) {
      await client.query(
        `INSERT INTO tr_audit_logs (actor_id, action, metadata) VALUES ($1, 'import_face_suggestions', $2)`,
        [adminId, JSON.stringify(summary)]
      );
    }
    await client.query(apply ? 'COMMIT' : 'ROLLBACK');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  for (const c of created) {
    await notificationDbService
      .createNotification(
        c.userId,
        'photo_tag',
        'ระบบพบรูปที่น่าจะเป็นคุณ',
        `รูปในคลังภาพ${c.generation}คล้ายใบหน้าของคุณ — ยืนยันหรือปฏิเสธได้ที่ โปรไฟล์ → อัลบั้มของฉัน (ถ้าไม่ใช่คุณ กดปฏิเสธ ระบบจะไม่เสนอรูปนี้อีก)`,
        '/profile',
        String(c.tagId)
      )
      .catch(() => {});
  }
  return summary;
}
