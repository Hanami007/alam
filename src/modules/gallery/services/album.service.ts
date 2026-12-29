import type { PoolClient } from 'pg';
import { publicErrorMessage } from '@/lib/api-error';
import type { UserSession } from '@/lib/auth';
import { pool } from '@/lib/db';
import { FIELD_LIMITS } from '@/lib/field-limits';
import { AlbumImageError, deleteAlbumImageFile, saveAlbumImageFromDataUrl } from '@/lib/upload-storage';
import { leaderService } from '@/modules/member/services/leader.service';

/**
 * อัลบั้มรูปของสมาชิก จัดตามรุ่น (tr_photo_albums / tr_album_photos) — แยกขาดจากคลังภาพ NAS
 * กฎสิทธิ์ทั้งหมดบังคับที่นี่จาก session + ค่าใน DB ไม่เชื่อรุ่นที่ client ส่งมา
 */
export class AlbumError extends Error {
  constructor(
    public status: 400 | 403 | 404 | 409 | 429,
    message: string
  ) {
    super(message);
    this.name = 'AlbumError';
  }
}

/** แปลง error ของ service เป็น response { success: false, error } — ใช้ร่วมกันทุก route ของอัลบั้ม */
export function albumErrorResponse(err: unknown): Response {
  if (err instanceof AlbumError) {
    return Response.json({ success: false, error: err.message }, { status: err.status });
  }
  console.error('[albums] request failed:', err);
  return Response.json({ success: false, error: publicErrorMessage(err) }, { status: 500 });
}

export interface AlbumSummary {
  id: number;
  name: string;
  description: string | null;
  photoCount: number;
  coverUrl: string | null;
  createdBy: { id: number; name: string } | null;
  updatedAt: string;
  canEdit: boolean;
  canDelete: boolean;
}

export interface AlbumListResult {
  generation: { id: number; genNumber: number; label: string };
  myGenNumber: number | null;
  canCreate: boolean;
  albums: AlbumSummary[];
  generations: { genNumber: number; label: string; albumCount: number }[];
}

export interface AlbumPhoto {
  id: number;
  url: string;
  width: number;
  height: number;
  uploadedBy: { id: number; name: string } | null;
  createdAt: string;
  isHidden: boolean;
  canDelete: boolean;
  canReport: boolean;
}

export interface AlbumPhotoPage {
  album: AlbumSummary & { generation: { genNumber: number; label: string } };
  canUpload: boolean;
  page: number;
  pageSize: 60;
  total: number;
  photos: AlbumPhoto[];
}

type Queryable = Pick<PoolClient, 'query'>;

const MAX_INT = 2147483647;
const DUPLICATE_NAME = 'มีอัลบั้มชื่อนี้ในรุ่นแล้ว';
const ALBUM_NOT_FOUND = 'ไม่พบอัลบั้มนี้';
const GENERATION_NOT_FOUND = 'ไม่พบรุ่นนี้ในระบบ';
const PHOTO_NOT_FOUND = 'ไม่พบรูปนี้';
const PHOTO_PAGE_SIZE = 60;
const MAX_PHOTOS_PER_ALBUM = 500;
const MAX_PHOTOS_PER_DAY = 100;

function isId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_INT;
}

function cleanName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) throw new AlbumError(400, 'กรุณาตั้งชื่ออัลบั้ม');
  if (name.length > FIELD_LIMITS.albumName) {
    throw new AlbumError(400, `ชื่ออัลบั้มต้องไม่เกิน ${FIELD_LIMITS.albumName} ตัวอักษร`);
  }
  return name;
}

function cleanDescription(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new AlbumError(400, 'คำอธิบายอัลบั้มไม่ถูกต้อง');
  const description = value.trim();
  if (description.length > FIELD_LIMITS.albumDescription) {
    throw new AlbumError(400, `คำอธิบายอัลบั้มต้องไม่เกิน ${FIELD_LIMITS.albumDescription} ตัวอักษร`);
  }
  return description || null;
}

function toDbError(err: unknown): unknown {
  return (err as { code?: string }).code === '23505' ? new AlbumError(409, DUPLICATE_NAME) : err;
}

async function inTransaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw toDbError(err);
  } finally {
    client.release();
  }
}

/** รุ่นปัจจุบันของผู้ใช้ — อ่านจาก ms_users เพราะ session ไม่ได้ดึง generation_id มาด้วย */
async function myGeneration(db: Queryable, userId: number): Promise<{ id: number; genNumber: number | null } | null> {
  const { rows } = await db.query(
    `SELECT g.id, g.gen_number AS "genNumber"
     FROM ms_users u JOIN ms_generations g ON g.id = u.generation_id
     WHERE u.id = $1`,
    [userId]
  );
  return rows[0] ?? null;
}

/** ผู้กระทำ: แอดมิน และรุ่นที่เป็น Head (ถ้ามี) */
interface Actor {
  id: number;
  isAdmin: boolean;
  headOf: number | null;
}

async function toActor(viewer: UserSession): Promise<Actor> {
  const headOf = (await leaderService.getLeaderGeneration(viewer.id))?.id ?? null;
  return { id: viewer.id, isAdmin: viewer.role === 'admin', headOf };
}

function manages(actor: Actor, generationId: number): boolean {
  return actor.isAdmin || actor.headOf === generationId;
}

// รูปที่ถูกซ่อนไม่นับในจำนวน/ปก แต่ยังนับตอนตัดสินว่าคนสร้างลบอัลบั้มได้ไหม (has_others)
const SUMMARY_SQL = `
  SELECT a.id, a.generation_id, a.name, a.description, a.created_by, u.name AS creator_name, a.updated_at,
         (SELECT count(*)::int FROM tr_album_photos p WHERE p.album_id = a.id AND NOT p.is_hidden) AS photo_count,
         (SELECT p.image_path FROM tr_album_photos p WHERE p.album_id = a.id AND NOT p.is_hidden
           ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS cover_url,
         EXISTS (SELECT 1 FROM tr_album_photos p
                  WHERE p.album_id = a.id AND p.uploaded_by IS DISTINCT FROM a.created_by) AS has_others
  FROM tr_photo_albums a
  LEFT JOIN ms_users u ON u.id = a.created_by`;

interface SummaryRow {
  id: number;
  generation_id: number;
  name: string;
  description: string | null;
  created_by: number | null;
  creator_name: string | null;
  updated_at: Date;
  photo_count: number;
  cover_url: string | null;
  has_others: boolean;
}

function toSummary(row: SummaryRow, actor: Actor): AlbumSummary {
  const isCreator = row.created_by === actor.id;
  const isManager = manages(actor, row.generation_id);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    photoCount: row.photo_count,
    coverUrl: row.cover_url,
    createdBy: row.created_by === null ? null : { id: row.created_by, name: row.creator_name ?? '' },
    updatedAt: row.updated_at.toISOString(),
    canEdit: isCreator || isManager,
    canDelete: isManager || (isCreator && !row.has_others),
  };
}

async function getSummary(albumId: number, actor: Actor): Promise<AlbumSummary> {
  const { rows } = await pool.query<SummaryRow>(`${SUMMARY_SQL} WHERE a.id = $1`, [albumId]);
  if (rows.length === 0) throw new AlbumError(404, ALBUM_NOT_FOUND);
  return toSummary(rows[0], actor);
}

const PHOTO_SQL = `
  SELECT p.id, p.image_path, p.width, p.height, p.uploaded_by, u.name AS uploader_name,
         p.created_at, p.is_hidden
  FROM tr_album_photos p
  LEFT JOIN ms_users u ON u.id = p.uploaded_by`;

interface PhotoRow {
  id: number;
  image_path: string;
  width: number | null;
  height: number | null;
  uploaded_by: number | null;
  uploader_name: string | null;
  created_at: Date;
  is_hidden: boolean;
}

function toPhoto(row: PhotoRow, actor: Actor, generationId: number): AlbumPhoto {
  const isUploader = row.uploaded_by === actor.id;
  return {
    id: row.id,
    url: row.image_path,
    width: row.width ?? 0,
    height: row.height ?? 0,
    uploadedBy: row.uploaded_by === null ? null : { id: row.uploaded_by, name: row.uploader_name ?? '' },
    createdAt: row.created_at.toISOString(),
    isHidden: row.is_hidden,
    canDelete: isUploader || manages(actor, generationId),
    canReport: !isUploader,
  };
}

/** อัลบั้มอยู่รุ่นไหน — ใช้ตัดสินสิทธิ์เพิ่ม/ลบรูป */
async function albumGeneration(albumId: number) {
  if (!isId(albumId)) throw new AlbumError(404, ALBUM_NOT_FOUND);
  const { rows } = await pool.query<{ id: number; genNumber: number; label: string }>(
    `SELECT g.id, g.gen_number AS "genNumber", g.label
     FROM tr_photo_albums a JOIN ms_generations g ON g.id = a.generation_id
     WHERE a.id = $1`,
    [albumId]
  );
  if (rows.length === 0) throw new AlbumError(404, ALBUM_NOT_FOUND);
  return rows[0];
}

/** เพิ่มรูปได้: แอดมิน หรือรุ่นปัจจุบันของผู้ใช้ตรงกับรุ่นของอัลบั้ม */
async function canUploadTo(actor: Actor, generationId: number): Promise<boolean> {
  return actor.isAdmin || (await myGeneration(pool, actor.id))?.id === generationId;
}

/** ปิดรายงานที่ค้างของรูปที่ถูกลบ — ต้องอยู่ใน transaction เดียวกับการลบ */
export async function closePhotoReports(
  client: PoolClient,
  photoIds: number[],
  actorId: number | null
): Promise<void> {
  await client.query(
    `UPDATE tr_content_reports SET status = 'deleted', resolved_by = $2, resolved_at = now()
     WHERE target_type = 'album_photo' AND target_id = ANY($1::int[]) AND status = 'pending'`,
    [photoIds, actorId]
  );
}

/** อัลบั้มมีรูปครบ 500 แล้ว (นับรวมรูปที่ถูกซ่อน) → 409 */
async function assertAlbumHasRoom(db: Queryable, albumId: number): Promise<void> {
  const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM tr_album_photos WHERE album_id = $1`, [
    albumId,
  ]);
  if (rows[0].n >= MAX_PHOTOS_PER_ALBUM) {
    throw new AlbumError(409, `อัลบั้มนี้มีรูปครบ ${MAX_PHOTOS_PER_ALBUM} รูปแล้ว`);
  }
}

/** วันนี้ (ตามเวลาไทย) ผู้ใช้เพิ่มรูปครบ 100 แล้ว → 429 */
async function assertDailyCapLeft(db: Queryable, userId: number): Promise<void> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tr_album_photos
     WHERE uploaded_by = $1
       AND created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok')`,
    [userId]
  );
  if (rows[0].n >= MAX_PHOTOS_PER_DAY) {
    throw new AlbumError(429, `วันนี้เพิ่มรูปครบ ${MAX_PHOTOS_PER_DAY} รูปแล้ว ลองใหม่พรุ่งนี้`);
  }
}

/**
 * ล็อกแถวอัลบั้มจนจบ transaction — FOR UPDATE กันการเพิ่มรูปแทรกระหว่างตัดสินสิทธิ์ลบ
 * ลำดับล็อกทั้งระบบ: แถวอัลบั้มก่อนแถวรูปเสมอ (ที่นี่ · ลบจากคิวรายงาน · adminDbService.deleteUser) กัน deadlock
 */
async function lockAlbum(client: PoolClient, albumId: number) {
  if (!isId(albumId)) throw new AlbumError(404, ALBUM_NOT_FOUND);
  const { rows } = await client.query<{
    generation_id: number;
    name: string;
    description: string | null;
    created_by: number | null;
  }>(`SELECT generation_id, name, description, created_by FROM tr_photo_albums WHERE id = $1 FOR UPDATE`, [albumId]);
  if (rows.length === 0) throw new AlbumError(404, ALBUM_NOT_FOUND);
  return rows[0];
}

export const albumService = {
  /** อัลบั้มของรุ่น — ไม่ระบุ genNumber: รุ่นของฉัน → (ไม่มีรุ่น) รุ่นล่าสุดที่มีอัลบั้ม → รุ่นล่าสุด */
  async listForGeneration(viewer: UserSession, genNumber: number | null): Promise<AlbumListResult> {
    if (genNumber !== null && !isId(genNumber)) throw new AlbumError(400, 'หมายเลขรุ่นไม่ถูกต้อง');

    const [actor, mine] = await Promise.all([toActor(viewer), myGeneration(pool, viewer.id)]);
    const myGenNumber = mine?.genNumber ?? null;

    const { rows: generations } = await pool.query<{
      id: number;
      genNumber: number;
      label: string;
      albumCount: number;
    }>(
      `SELECT g.id, g.gen_number AS "genNumber", g.label, count(a.id)::int AS "albumCount"
       FROM ms_generations g
       LEFT JOIN tr_photo_albums a ON a.generation_id = g.id
       WHERE g.gen_number IS NOT NULL
       GROUP BY g.id
       ORDER BY (g.gen_number = $1) DESC NULLS LAST, g.gen_number DESC`,
      [myGenNumber]
    );

    let wanted = genNumber ?? myGenNumber;
    if (wanted === null) {
      // ผู้ใช้ไม่มีรุ่น ($1 เป็น NULL) รายการจึงเรียง gen_number มากไปน้อยล้วน
      // → รุ่นล่าสุดที่มีอัลบั้มอย่างน้อย 1 อัน · ไม่มีอัลบั้มเลย → รุ่นล่าสุด
      wanted = (generations.find((g) => g.albumCount > 0) ?? generations[0])?.genNumber ?? null;
    }
    const generation = generations.find((g) => g.genNumber === wanted);
    if (!generation) throw new AlbumError(404, GENERATION_NOT_FOUND);

    const { rows } = await pool.query<SummaryRow>(
      `${SUMMARY_SQL} WHERE a.generation_id = $1 ORDER BY a.updated_at DESC, a.id DESC`,
      [generation.id]
    );

    return {
      generation: { id: generation.id, genNumber: generation.genNumber, label: generation.label },
      myGenNumber,
      canCreate: actor.isAdmin || mine?.id === generation.id,
      albums: rows.map((r) => toSummary(r, actor)),
      generations: generations.map(({ genNumber, label, albumCount }) => ({ genNumber, label, albumCount })),
    };
  },

  async createAlbum(
    viewer: UserSession,
    input: { genNumber: number; name: string; description?: string | null }
  ): Promise<AlbumSummary> {
    if (!isId(input.genNumber)) throw new AlbumError(400, 'หมายเลขรุ่นไม่ถูกต้อง');
    const actor = await toActor(viewer);

    const albumId = await inTransaction(async (client) => {
      const { rows: gen } = await client.query<{ id: number }>(`SELECT id FROM ms_generations WHERE gen_number = $1`, [
        input.genNumber,
      ]);
      if (gen.length === 0) throw new AlbumError(404, GENERATION_NOT_FOUND);
      if (!actor.isAdmin && (await myGeneration(client, viewer.id))?.id !== gen[0].id) {
        throw new AlbumError(403, 'สร้างอัลบั้มได้เฉพาะรุ่นของคุณ');
      }

      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO tr_photo_albums (generation_id, name, description, created_by)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [gen[0].id, cleanName(input.name), cleanDescription(input.description), viewer.id]
      );
      return rows[0].id;
    });

    return getSummary(albumId, actor);
  },

  async updateAlbum(
    viewer: UserSession,
    albumId: number,
    input: { name?: string; description?: string | null }
  ): Promise<AlbumSummary> {
    const actor = await toActor(viewer);

    await inTransaction(async (client) => {
      const album = await lockAlbum(client, albumId);
      if (album.created_by !== viewer.id && !manages(actor, album.generation_id)) {
        throw new AlbumError(403, 'คุณไม่มีสิทธิ์แก้ไขอัลบั้มนี้');
      }
      if (input.name === undefined && input.description === undefined) {
        throw new AlbumError(400, 'ไม่มีข้อมูลที่จะแก้ไข');
      }
      await client.query(`UPDATE tr_photo_albums SET name = $2, description = $3 WHERE id = $1`, [
        albumId,
        input.name === undefined ? album.name : cleanName(input.name),
        input.description === undefined ? album.description : cleanDescription(input.description),
      ]);
    });

    return getSummary(albumId, actor);
  },

  async deleteAlbum(viewer: UserSession, albumId: number): Promise<void> {
    const actor = await toActor(viewer);

    const imagePaths = await inTransaction(async (client) => {
      const album = await lockAlbum(client, albumId);
      const isCreator = album.created_by === viewer.id;
      if (!manages(actor, album.generation_id)) {
        if (!isCreator) throw new AlbumError(403, 'คุณไม่มีสิทธิ์ลบอัลบั้มนี้');
        const { rows: others } = await client.query(
          `SELECT 1 FROM tr_album_photos WHERE album_id = $1 AND uploaded_by IS DISTINCT FROM $2 LIMIT 1`,
          [albumId, viewer.id]
        );
        if (others.length > 0) throw new AlbumError(403, 'ลบอัลบั้มไม่ได้ เพราะมีรูปของคนอื่นอยู่ในอัลบั้ม');
      }

      const { rows: photos } = await client.query<{ id: number; image_path: string; uploaded_by: number | null }>(
        `DELETE FROM tr_album_photos WHERE album_id = $1 RETURNING id, image_path, uploaded_by`,
        [albumId]
      );
      await client.query(`DELETE FROM tr_photo_albums WHERE id = $1`, [albumId]);
      await closePhotoReports(client, photos.map((p) => p.id), viewer.id);

      // ลบของคนอื่น (ตัวอัลบั้ม หรือรูปที่คนอื่นอัปโหลดไว้) เก็บประวัติไว้ตรวจย้อนหลัง
      if (!isCreator || photos.some((p) => p.uploaded_by !== viewer.id)) {
        await client.query(
          `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
           VALUES ($1, 'delete_album', 'album', $2, $3)`,
          [
            viewer.id,
            albumId,
            JSON.stringify({
              name: album.name,
              generationId: album.generation_id,
              createdBy: album.created_by,
              photoCount: photos.length,
            }),
          ]
        );
      }
      return photos.map((p) => p.image_path);
    });

    // ลบไฟล์หลัง COMMIT เท่านั้น — ถ้า transaction ล้ม รูปยังอยู่ครบ
    await Promise.all(imagePaths.map(deleteAlbumImageFile));
  },

  /** รูปในอัลบั้มทีละหน้า เรียงตามลำดับอัปโหลด — รูปที่ถูกซ่อนเห็นเฉพาะแอดมิน */
  async listPhotos(viewer: UserSession, albumId: number, page: number): Promise<AlbumPhotoPage> {
    if (!isId(page)) throw new AlbumError(400, 'หมายเลขหน้าไม่ถูกต้อง');
    const actor = await toActor(viewer);
    const generation = await albumGeneration(albumId);
    const visible = `p.album_id = $1 AND ($2 OR NOT p.is_hidden)`;

    const [album, canUpload, count, photos] = await Promise.all([
      getSummary(albumId, actor),
      canUploadTo(actor, generation.id),
      pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM tr_album_photos p WHERE ${visible}`, [
        albumId,
        actor.isAdmin,
      ]),
      pool.query<PhotoRow>(`${PHOTO_SQL} WHERE ${visible} ORDER BY p.created_at ASC, p.id ASC LIMIT $3 OFFSET $4`, [
        albumId,
        actor.isAdmin,
        PHOTO_PAGE_SIZE,
        (page - 1) * PHOTO_PAGE_SIZE,
      ]),
    ]);

    return {
      album: { ...album, generation: { genNumber: generation.genNumber, label: generation.label } },
      canUpload,
      page,
      pageSize: PHOTO_PAGE_SIZE,
      total: count.rows[0].total,
      photos: photos.rows.map((r) => toPhoto(r, actor, generation.id)),
    };
  },

  async addPhoto(viewer: UserSession, albumId: number, dataUrl: string): Promise<AlbumPhoto> {
    const actor = await toActor(viewer);
    const generation = await albumGeneration(albumId);
    if (!(await canUploadTo(actor, generation.id))) {
      throw new AlbumError(403, 'เพิ่มรูปได้เฉพาะอัลบั้มของรุ่นคุณ');
    }

    // เช็กเพดานก่อนแบบไม่ล็อก — เต็มแล้วไม่ต้องเสีย CPU ถอด/เข้ารหัสรูป
    // ตัวตัดสินจริงคือรอบที่ล็อกใน transaction ด้านล่าง (คำขอพร้อมกันผ่านรอบนี้ได้ทั้งคู่)
    await assertAlbumHasRoom(pool, albumId);
    await assertDailyCapLeft(pool, viewer.id);

    const image = await saveAlbumImageFromDataUrl(dataUrl).catch((err) => {
      throw err instanceof AlbumImageError ? new AlbumError(400, err.message) : err;
    });

    let photoId: number;
    try {
      photoId = await inTransaction(async (client) => {
        await lockAlbum(client, albumId);
        await assertAlbumHasRoom(client, albumId);

        // ล็อกรายคน — อัปโหลดพร้อมกันคนละอัลบั้มต้องนับเพดานรายวันทีละคำขอ
        await client.query(`SELECT pg_advisory_xact_lock(hashtext('album-upload'), $1)`, [viewer.id]);
        await assertDailyCapLeft(client, viewer.id);

        const { rows } = await client.query<{ id: number }>(
          `INSERT INTO tr_album_photos (album_id, uploaded_by, image_path, width, height, size_bytes)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [albumId, viewer.id, image.path, image.width, image.height, image.sizeBytes]
        );
        await client.query(`UPDATE tr_photo_albums SET updated_at = now() WHERE id = $1`, [albumId]);
        return rows[0].id;
      });
    } catch (err) {
      // ไม่ได้บันทึกลง DB — อย่าทิ้งไฟล์กำพร้า
      await deleteAlbumImageFile(image.path);
      throw err;
    }

    const { rows } = await pool.query<PhotoRow>(`${PHOTO_SQL} WHERE p.id = $1`, [photoId]);
    return toPhoto(rows[0], actor, generation.id);
  },

  async deletePhoto(viewer: UserSession, photoId: number): Promise<void> {
    if (!isId(photoId)) throw new AlbumError(404, PHOTO_NOT_FOUND);
    const actor = await toActor(viewer);

    const imagePath = await inTransaction(async (client) => {
      // ลำดับล็อก: แถวอัลบั้มก่อนแถวรูป (ดู lockAlbum) — จึงอ่านว่ารูปอยู่อัลบั้มไหนก่อนแบบไม่ล็อก
      const { rows: found } = await client.query<{ album_id: number }>(
        `SELECT album_id FROM tr_album_photos WHERE id = $1`,
        [photoId]
      );
      if (found.length === 0) throw new AlbumError(404, PHOTO_NOT_FOUND);
      const albumId = found[0].album_id;
      const { rows: albums } = await client.query<{ generation_id: number }>(
        `SELECT generation_id FROM tr_photo_albums WHERE id = $1 FOR UPDATE`,
        [albumId]
      );
      // ระหว่างรอล็อก ทั้งอัลบั้มอาจถูกลบไปแล้ว (รูปหายตาม cascade)
      if (albums.length === 0) throw new AlbumError(404, PHOTO_NOT_FOUND);

      // ล็อกแถวรูปแล้วอ่านซ้ำ — อาจถูกลบหรือย้ายอัลบั้มไประหว่างนั้น
      const { rows } = await client.query<{ album_id: number; uploaded_by: number | null; image_path: string }>(
        `SELECT album_id, uploaded_by, image_path FROM tr_album_photos WHERE id = $1 FOR UPDATE`,
        [photoId]
      );
      if (rows.length === 0 || rows[0].album_id !== albumId) throw new AlbumError(404, PHOTO_NOT_FOUND);
      const photo = rows[0];
      const isUploader = photo.uploaded_by === viewer.id;
      if (!isUploader && !manages(actor, albums[0].generation_id)) {
        throw new AlbumError(403, 'คุณไม่มีสิทธิ์ลบรูปนี้');
      }

      await client.query(`DELETE FROM tr_album_photos WHERE id = $1`, [photoId]);
      await client.query(`UPDATE tr_photo_albums SET updated_at = now() WHERE id = $1`, [albumId]);
      await closePhotoReports(client, [photoId], viewer.id);
      if (!isUploader) {
        await client.query(
          `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
           VALUES ($1, 'delete_album_photo', 'album_photo', $2, $3)`,
          [viewer.id, photoId, JSON.stringify({ albumId: photo.album_id, uploadedBy: photo.uploaded_by })]
        );
      }
      return photo.image_path;
    });

    await deleteAlbumImageFile(imagePath);
  },
};
