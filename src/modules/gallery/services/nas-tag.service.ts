import { pool } from '@/lib/db';
import { alumniMemberSql } from '@/lib/member-roles';
import { isSafeNasRelativePath } from '@/services/nas/synology-api.service';
import { notificationDbService } from '@/modules/notifications/services/notification.service';
import { galleryDbService } from '@/modules/gallery/services/gallery.service';

/**
 * แท็กคนในรูปคลังภาพเก่าจาก NAS
 *   ms_gallery_photos — รูป 1 รูป = 1 แถว (ไฟล์อยู่บน NAS เก็บแค่ path) ลงทะเบียนตอนถูกแท็กครั้งแรก
 *   tr_photo_tags     — ใครอยู่ในรูปไหน ชี้ photo_id (ดู migration 1750000038000)
 *
 * กติกา:
 * - แท็กได้เฉพาะคนที่ปลดล็อกคลังภาพรุ่นนั้นแล้ว (tr_point_transactions 'unlock_generation') หรือแอดมิน
 * - แท็กตัวเอง = ยอมรับทันที, แท็กเพื่อน = รอเจ้าตัวกดยอมรับ (ปฏิเสธ = ลบ)
 * - ลบแท็กได้: คนที่ถูกแท็ก, คนแท็ก (ตอนยังรอยอมรับ), แอดมิน
 * - เพื่อนกดยอมรับ → คนแท็กได้ +5 แต้ม (ครั้งเดียวต่อรูปต่อคน · แท็กตัวเองไม่ได้ — migration 064)
 */

/** แต้มที่คนแท็กได้เมื่อเพื่อนยอมรับแท็ก */
export const PHOTO_TAG_REWARD = 5;

export interface PhotoTag {
  id: number;
  userId: number;
  name: string;
  status: 'pending' | 'accepted';
  taggedByName: string | null;
  canRemove: boolean;
}

export interface AlbumPhoto {
  tagId: number;
  path: string;
  imageUrl: string;
  generation: string | null;
  folder: string;
  taggedByName: string | null;
  /** member = สมาชิกแท็ก · face_match = ระบบแนะนำจากใบหน้า (scripts/face-match) */
  source: 'member' | 'face_match';
  createdAt: string;
}

export function nasImageUrl(path: string) {
  return `/api/nas/image?path=${encodeURIComponent(path)}&v=syno`;
}

/** "รุ่น 28/กิจกรรม/IMG_1.JPG" → { generation: "รุ่น 28", folder: "กิจกรรม" } (null = path ไม่ถูกรูปแบบ) */
export function parsePhotoPath(path: string): { generation: string; folder: string } | null {
  if (typeof path !== 'string' || path.length > 500 || !isSafeNasRelativePath(path)) return null;
  const m = /^(รุ่น \d+)\/(?:(.+)\/)?[^/]+$/.exec(path);
  return m ? { generation: m[1], folder: m[2] ?? '' } : null;
}

export class NasTagError extends Error {}

export class NasTagService {
  async canTag(userId: number, role: string, generationLabel: string): Promise<boolean> {
    if (role === 'admin') return true;
    // ชื่อโฟลเดอร์ NAS เป็น "รุ่น N" — เทียบด้วยเลขรุ่น (เหมือน nas-access) ไม่ผูกกับชื่อรุ่นใน DB
    const genNumber = Number(/(\d+)/.exec(generationLabel)?.[1]);
    if (!genNumber) return false;
    // แท็กได้เมื่อปลดล็อกรุ่นนั้นแล้ว (รุ่นไหนก็ได้ — tr_generation_unlocks ตั้งแต่ migration 048)
    return galleryDbService.hasUnlockedGeneration(userId, genNumber);
  }

  async listForPhoto(path: string, viewer: { id: number; role: string }): Promise<PhotoTag[]> {
    const { rows } = await pool.query(
      `SELECT t.id, t.tagged_user_id, u.name, t.status, t.tagged_by, tb.name AS tagged_by_name
       FROM tr_photo_tags t
       JOIN ms_gallery_photos p ON p.id = t.photo_id
       JOIN ms_users u ON u.id = t.tagged_user_id
       LEFT JOIN ms_users tb ON tb.id = t.tagged_by
       WHERE p.nas_path = $1 AND t.status <> 'declined'
       ORDER BY t.created_at`,
      [path]
    );
    // แท็กที่ยังรอยอมรับ เห็นเฉพาะคนที่ถูกแท็ก คนแท็ก และแอดมิน
    return rows
      .filter((r) => r.status === 'accepted' || viewer.role === 'admin' || r.tagged_user_id === viewer.id || r.tagged_by === viewer.id)
      .map((r) => ({
        id: r.id,
        userId: r.tagged_user_id,
        name: r.name,
        status: r.status,
        taggedByName: r.tagged_by_name,
        canRemove:
          viewer.role === 'admin' ||
          r.tagged_user_id === viewer.id ||
          (r.status === 'pending' && r.tagged_by === viewer.id),
      }));
  }

  async addTag(path: string, taggedUserId: number, tagger: { id: number; role: string; name: string }) {
    const parsed = parsePhotoPath(path);
    if (!parsed) throw new NasTagError('รูปภาพไม่ถูกต้อง');
    if (!(await this.canTag(tagger.id, tagger.role, parsed.generation))) {
      throw new NasTagError(`ต้องปลดล็อกคลังภาพ${parsed.generation}ก่อนจึงจะแท็กได้`);
    }

    const { rows: target } = await pool.query(`SELECT id, name, status FROM ms_users WHERE id = $1`, [taggedUserId]);
    if (!target[0] || target[0].status !== 'approved') throw new NasTagError('ไม่พบสมาชิกที่ต้องการแท็ก');

    const isSelf = taggedUserId === tagger.id;
    const photoId = await this.registerPhoto(path, parsed, tagger.id);
    const { rows } = await pool.query(
      `INSERT INTO tr_photo_tags (photo_id, tagged_user_id, tagged_by, status, responded_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (photo_id, tagged_user_id) DO NOTHING
       RETURNING id`,
      [photoId, taggedUserId, tagger.id, isSelf ? 'accepted' : 'pending', isSelf ? new Date() : null]
    );
    if (rows.length === 0) throw new NasTagError(`${target[0].name} ถูกแท็กในรูปนี้แล้ว`);

    if (!isSelf) {
      await notificationDbService
        .createNotification(
          taggedUserId,
          'photo_tag',
          'มีคนแท็กคุณในรูปคลังภาพเก่า',
          `${tagger.name} แท็กคุณในรูปของ${parsed.generation} — ยอมรับหรือปฏิเสธได้ที่ โปรไฟล์ → อัลบั้มของฉัน (ยอมรับแล้วคนแท็กได้ +${PHOTO_TAG_REWARD} แต้ม)`,
          '/profile',
          String(rows[0].id)
        )
        .catch(() => {});
    }
    return { id: rows[0].id, status: isSelf ? 'accepted' : 'pending' };
  }

  /** ลงทะเบียนรูปใน ms_gallery_photos (มีอยู่แล้วคืน id เดิม) */
  private async registerPhoto(path: string, parsed: { generation: string; folder: string }, userId: number): Promise<number> {
    const { rows } = await pool.query(
      `INSERT INTO ms_gallery_photos (nas_path, generation_id, folder, file_name, registered_by)
       VALUES ($1, (SELECT id FROM ms_generations WHERE label = $2), $3, $4, $5)
       ON CONFLICT (nas_path) DO UPDATE SET nas_path = EXCLUDED.nas_path
       RETURNING id`,
      [path, parsed.generation, parsed.folder, path.slice(path.lastIndexOf('/') + 1), userId]
    );
    return rows[0].id;
  }

  /**
   * คนที่ถูกแท็กตอบรับ (accept) หรือปฏิเสธ
   * ปฏิเสธแท็กจากสมาชิก = ลบแท็ก · ปฏิเสธแท็กแนะนำจากใบหน้า = เก็บเป็น declined ไม่ให้ระบบเสนอรูปเดิมซ้ำ
   */
  async respond(tagId: number, userId: number, accept: boolean): Promise<boolean> {
    if (accept) {
      const client = await pool.connect();
      let reward: { taggerId: number; generation: string | null } | null = null;
      try {
        await client.query('BEGIN');
        const { rows } = await client.query(
          `UPDATE tr_photo_tags t SET status = 'accepted', responded_at = now()
           FROM ms_gallery_photos p
           WHERE t.id = $1 AND t.tagged_user_id = $2 AND t.status = 'pending' AND p.id = t.photo_id
           RETURNING t.photo_id, t.tagged_by, t.source,
                     (SELECT g.label FROM ms_generations g WHERE g.id = p.generation_id) AS generation`,
          [tagId, userId]
        );
        if (rows.length === 0) {
          await client.query('ROLLBACK');
          return false;
        }
        // คนแท็กได้ +PHOTO_TAG_REWARD เมื่อเพื่อนยอมรับ (migration 064) — แท็กตัวเอง/แท็กแนะนำจากใบหน้าไม่ได้
        // ครั้งเดียวต่อ (คนแท็ก, รูป, คนถูกแท็ก): ลบแท็กแล้วแท็กใหม่ไม่ได้แต้มซ้ำ
        const t = rows[0];
        if (t.source === 'member' && t.tagged_by && t.tagged_by !== userId) {
          const { rows: awarded } = await client.query(
            `INSERT INTO tr_point_transactions (user_id, points, reason, reference_id)
             VALUES ($1, $2, 'photo_tag_accepted', $3)
             ON CONFLICT (user_id, reference_id) WHERE reason = 'photo_tag_accepted' DO NOTHING
             RETURNING id`,
            [t.tagged_by, PHOTO_TAG_REWARD, `${t.photo_id}:${userId}`]
          );
          if (awarded.length) reward = { taggerId: t.tagged_by, generation: t.generation };
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
      if (reward) {
        const { rows: me } = await pool.query(`SELECT name FROM ms_users WHERE id = $1`, [userId]);
        await notificationDbService
          .createNotification(
            reward.taggerId,
            'photo_tag_accepted',
            `${me[0]?.name ?? 'เพื่อน'} ยอมรับแท็กของคุณ · +${PHOTO_TAG_REWARD} แต้ม`,
            `ขอบคุณที่ช่วยแท็กเพื่อนในรูป${reward.generation ? `ของ${reward.generation}` : 'คลังภาพเก่า'} แท็กเพื่อนคนอื่นต่อได้ที่คลังภาพ`,
            '/gallery',
            String(tagId)
          )
          .catch(() => {});
      }
      return true;
    }
    const { rowCount: declined } = await pool.query(
      `UPDATE tr_photo_tags SET status = 'declined', responded_at = now()
       WHERE id = $1 AND tagged_user_id = $2 AND status = 'pending' AND source = 'face_match'`,
      [tagId, userId]
    );
    if (declined) return true;
    const { rowCount } = await pool.query(
      `DELETE FROM tr_photo_tags WHERE id = $1 AND tagged_user_id = $2 AND status = 'pending'`,
      [tagId, userId]
    );
    return Boolean(rowCount);
  }

  async remove(tagId: number, viewer: { id: number; role: string }): Promise<boolean> {
    const { rowCount } = await pool.query(
      `DELETE FROM tr_photo_tags
       WHERE id = $1 AND ($3 OR tagged_user_id = $2 OR (status = 'pending' AND tagged_by = $2))`,
      [tagId, viewer.id, viewer.role === 'admin']
    );
    return Boolean(rowCount);
  }

  async getAlbum(userId: number): Promise<{ tagged: AlbumPhoto[]; pending: AlbumPhoto[] }> {
    const { rows } = await pool.query(
      `SELECT t.id, p.nas_path AS photo_path, g.label AS generation, p.folder, t.status, t.source, t.created_at, tb.name AS tagged_by_name
       FROM tr_photo_tags t
       JOIN ms_gallery_photos p ON p.id = t.photo_id
       LEFT JOIN ms_generations g ON g.id = p.generation_id
       LEFT JOIN ms_users tb ON tb.id = t.tagged_by
       WHERE t.tagged_user_id = $1
       ORDER BY t.created_at DESC`,
      [userId]
    );
    const toPhoto = (r: any): AlbumPhoto => ({
      tagId: r.id,
      path: r.photo_path,
      imageUrl: nasImageUrl(r.photo_path),
      generation: r.generation,
      folder: r.folder,
      taggedByName: r.tagged_by_name,
      source: r.source,
      createdAt: r.created_at,
    });
    return {
      tagged: rows.filter((r) => r.status === 'accepted').map(toPhoto),
      pending: rows.filter((r) => r.status === 'pending').map(toPhoto),
    };
  }

  /** ค้นหาสมาชิกที่อนุมัติแล้วเพื่อแท็ก (ไม่รวมแอดมิน) */
  async searchMembers(query: string) {
    const q = query.trim();
    if (q.length < 1) return [];
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.nickname, g.label AS generation
       FROM ms_users u LEFT JOIN ms_generations g ON g.id = u.generation_id
       WHERE u.status = 'approved' AND ${alumniMemberSql('u')}
         AND (u.name ILIKE $1 OR u.nickname ILIKE $1 OR ($2 <> '' AND u.student_id LIKE $2 || '%'))
       ORDER BY u.name LIMIT 8`,
      // ค้นด้วยรหัสนักศึกษาเฉพาะเมื่อพิมพ์ตัวเลข (Postgres ไม่รับอักขระ \0 จึงใช้เงื่อนไขแทน)
      [`%${q}%`, q.replace(/\D/g, '')]
    );
    return rows.map((r) => ({ id: r.id, name: r.name, nickname: r.nickname, generation: r.generation }));
  }
}

export const nasTagService = new NasTagService();
