import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { AVATAR_URL_PREFIX, avatarUploadError } from '@/lib/avatar-policy';
import { IMAGE_WIDTHS, type ImageWidth } from '@/lib/image-src';

/**
 * เก็บไฟล์รูปที่ผู้ใช้อัปโหลดไว้บนดิสก์ (prod: ./data/uploads บน host mount เข้า /app/data/uploads)
 * แล้วเก็บแค่ path ลง DB — เดิมเก็บ base64 ลง users.avatar_url ตรงๆ ทำให้ทุก query ที่ select
 * avatar_url (ฟีด ทำเนียบรุ่น HoF ฯลฯ) ลากข้อมูลรูปหลายสิบ KB ต่อแถวไปด้วย
 *
 * ใช้ฝั่ง server เท่านั้น (fs + sharp)
 */
export const UPLOAD_ROOT = process.env.UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads');

const AVATAR_DIR = path.join(UPLOAD_ROOT, 'avatars');
// <uuid>.webp = อัปโหลดผ่านเว็บ, <sha256>.<ext> = ย้ายมาจาก base64 เดิมโดย migration 1750000017000
const AVATAR_FILE_RE = /^[a-f0-9-]{36}\.webp$|^[a-f0-9]{64}\.(webp|jpg|png|gif)$/;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const AVATAR_MAX_SIDE = 512;

const CONTENT_TYPES: Record<string, string> = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
};

export function isAvatarFileName(name: string): boolean {
  return AVATAR_FILE_RE.test(name);
}

/** แปลง data URL เป็นไฟล์ webp ขนาดไม่เกิน 512px แล้วคืน path สำหรับเก็บใน DB */
export async function saveAvatarFromDataUrl(dataUrl: string): Promise<string> {
  const match = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) throw new Error('รูปแบบรูปภาพประจำตัวไม่ถูกต้อง');

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) throw new Error('ไฟล์รูปภาพว่างเปล่า');
  if (buffer.length > MAX_UPLOAD_BYTES) throw new Error('รูปภาพประจำตัวต้องมีขนาดไม่เกิน 2MB');

  // sharp decode จริงก่อนเขียน — กันไฟล์ที่ไม่ใช่รูปแต่ปลอม prefix มา และตัด EXIF (พิกัด GPS ฯลฯ) ทิ้ง
  let output: Buffer;
  try {
    output = await sharp(buffer)
      .rotate()
      .resize(AVATAR_MAX_SIDE, AVATAR_MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    throw new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้');
  }

  const fileName = `${randomUUID()}.webp`;
  await mkdir(AVATAR_DIR, { recursive: true });
  await writeFile(path.join(AVATAR_DIR, fileName), output);
  return `${AVATAR_URL_PREFIX}${fileName}`;
}

/**
 * รูปโปรไฟล์ "ใหม่" ต้องเป็นรูปที่อัปโหลดจากเครื่อง (data:image/...) เท่านั้น → บันทึกเป็นไฟล์ คืน path
 * - ค่าว่าง → error (รูปโปรไฟล์บังคับมี)
 * - ลิงก์ภายนอก / รูปตัวเลือก / path ไฟล์ของคนอื่น → error (เดิมรับ https://... และ path ใดก็ได้ในระบบ
 *   ทำให้ตั้งรูปคนแปลกหน้าหรือหยิบรูปของสมาชิกคนอื่นมาใช้ได้) — ดูกติกาใน src/lib/avatar-policy.ts
 * ค่าเดิมที่ส่งกลับมาไม่เปลี่ยน ผู้เรียกต้องเช็กเองก่อนเรียก (ดู userDbService.updateProfile)
 */
export async function saveOwnAvatar(input: unknown): Promise<string> {
  const error = avatarUploadError(input);
  if (error) throw new Error(error);
  return saveAvatarFromDataUrl(String(input).trim());
}

/** ลบไฟล์รูปเดิมเมื่อผู้ใช้เปลี่ยนรูป (ข้ามถ้าไม่ใช่ไฟล์ที่ระบบเก็บเอง) */
export async function deleteAvatarFile(avatarUrl: string | null | undefined): Promise<void> {
  if (!avatarUrl?.startsWith(AVATAR_URL_PREFIX)) return;
  const fileName = avatarUrl.slice(AVATAR_URL_PREFIX.length);
  if (!isAvatarFileName(fileName)) return;
  await unlink(path.join(AVATAR_DIR, fileName)).catch(() => {});
  await deleteVariants(AVATAR_DIR, fileName);
}

export async function readAvatarFile(
  fileName: string
): Promise<{ data: Buffer; contentType: string } | null> {
  if (!isAvatarFileName(fileName)) return null;
  try {
    const data = await readFile(path.join(AVATAR_DIR, fileName));
    const ext = fileName.split('.').pop() || 'webp';
    return { data, contentType: CONTENT_TYPES[ext] || 'application/octet-stream' };
  } catch {
    return null;
  }
}

// ─── รูปในโพสต์ (tr_post_images) ─────────────────────────────────────────────────

export const POST_IMAGE_URL_PREFIX = '/api/uploads/posts/';
const POST_IMAGE_DIR = path.join(UPLOAD_ROOT, 'posts');
const POST_IMAGE_FILE_RE = /^[a-f0-9-]{36}\.webp$/;
export const MAX_POST_IMAGES = 4;
// หน้าเว็บย่อรูปเหลือ ≤800KB ก่อนส่ง (post-image-picker.tsx) — เผื่อไว้ 1MB สำหรับคนที่ยิง API ตรง
const MAX_POST_IMAGE_BYTES = 1 * 1024 * 1024;
const POST_IMAGE_MAX_SIDE = 1600;

export function isPostImageFileName(name: string): boolean {
  return POST_IMAGE_FILE_RE.test(name);
}

/** แปลง data URL เป็น webp ด้านยาวไม่เกิน 1600px (ตัด EXIF/GPS ทิ้ง) แล้วคืน path สำหรับเก็บใน tr_post_images */
export async function savePostImageFromDataUrl(dataUrl: string): Promise<string> {
  const match = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) throw new Error('รองรับเฉพาะรูป JPG, PNG หรือ WebP');

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) throw new Error('ไฟล์รูปภาพว่างเปล่า');
  if (buffer.length > MAX_POST_IMAGE_BYTES) throw new Error('รูปในโพสต์ต้องมีขนาดไม่เกิน 1MB ต่อรูป (หลังย่อ)');

  let output: Buffer;
  try {
    output = await sharp(buffer)
      .rotate()
      .resize(POST_IMAGE_MAX_SIDE, POST_IMAGE_MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้');
  }

  const fileName = `${randomUUID()}.webp`;
  await mkdir(POST_IMAGE_DIR, { recursive: true });
  await writeFile(path.join(POST_IMAGE_DIR, fileName), output);
  return `${POST_IMAGE_URL_PREFIX}${fileName}`;
}

/** ลบไฟล์รูปโพสต์ (ข้ามค่าที่ไม่ใช่ไฟล์ที่ระบบเก็บเอง) */
export async function deletePostImageFile(imageUrl: string | null | undefined): Promise<void> {
  if (!imageUrl?.startsWith(POST_IMAGE_URL_PREFIX)) return;
  const fileName = imageUrl.slice(POST_IMAGE_URL_PREFIX.length);
  if (!isPostImageFileName(fileName)) return;
  await unlink(path.join(POST_IMAGE_DIR, fileName)).catch(() => {});
  await deleteVariants(POST_IMAGE_DIR, fileName);
}

export async function readPostImageFile(fileName: string): Promise<{ data: Buffer; contentType: string } | null> {
  if (!isPostImageFileName(fileName)) return null;
  try {
    return { data: await readFile(path.join(POST_IMAGE_DIR, fileName)), contentType: 'image/webp' };
  } catch {
    return null;
  }
}

// ─── รูปสติกเกอร์ (ms_stickers) — แอดมินอัปโหลด ─────────────────────────────

export const STICKER_URL_PREFIX = '/api/uploads/stickers/';
const STICKER_DIR = path.join(UPLOAD_ROOT, 'stickers');
const STICKER_FILE_RE = /^[a-f0-9-]{36}\.webp$/;
const MAX_STICKER_BYTES = 2 * 1024 * 1024;
const STICKER_SIDE = 512;

export function isStickerFileName(name: string): boolean {
  return STICKER_FILE_RE.test(name);
}

/** แปลงเป็น webp จัตุรัส 512px คงพื้นโปร่งใสไว้ (PNG ไดคัทหน้าอาจารย์) */
export async function saveStickerFromDataUrl(dataUrl: string): Promise<string> {
  const match = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) throw new Error('รองรับเฉพาะรูป PNG, JPG หรือ WebP');
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) throw new Error('ไฟล์รูปภาพว่างเปล่า');
  if (buffer.length > MAX_STICKER_BYTES) throw new Error('รูปสติกเกอร์ต้องมีขนาดไม่เกิน 2MB');

  let output: Buffer;
  try {
    output = await sharp(buffer)
      .rotate()
      .resize(STICKER_SIDE, STICKER_SIDE, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 88 })
      .toBuffer();
  } catch {
    throw new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้');
  }
  const fileName = `${randomUUID()}.webp`;
  await mkdir(STICKER_DIR, { recursive: true });
  await writeFile(path.join(STICKER_DIR, fileName), output);
  return `${STICKER_URL_PREFIX}${fileName}`;
}

export async function deleteStickerFile(imageUrl: string | null | undefined): Promise<void> {
  if (!imageUrl?.startsWith(STICKER_URL_PREFIX)) return;
  const fileName = imageUrl.slice(STICKER_URL_PREFIX.length);
  if (!isStickerFileName(fileName)) return;
  await unlink(path.join(STICKER_DIR, fileName)).catch(() => {});
  await deleteVariants(STICKER_DIR, fileName);
}

export async function readStickerFile(fileName: string): Promise<{ data: Buffer; contentType: string } | null> {
  if (!isStickerFileName(fileName)) return null;
  try {
    return { data: await readFile(path.join(STICKER_DIR, fileName)), contentType: 'image/webp' };
  } catch {
    return null;
  }
}

// ─── รูปในอัลบั้มของสมาชิก (tr_album_photos) ─────────────────────────────────────

export const ALBUM_IMAGE_URL_PREFIX = '/api/uploads/albums/';
const ALBUM_IMAGE_DIR = path.join(UPLOAD_ROOT, 'albums');
const ALBUM_IMAGE_FILE_RE = /^[a-f0-9-]{36}\.webp$/;
// หน้าเว็บย่อรูปเหลือ ≤1.5MB ก่อนส่ง — เผื่อไว้ 2MB สำหรับคนที่ยิง API ตรง
const MAX_ALBUM_IMAGE_BYTES = 2 * 1024 * 1024;
const ALBUM_IMAGE_MAX_SIDE = 2048;
// PNG สีพื้นไม่กี่ร้อย KB ประกาศขนาดได้หลายสิบล้านพิกเซล — sharp ปฏิเสธตั้งแต่อ่าน header ก่อนถอดรหัสจริง
const ALBUM_IMAGE_MAX_PIXELS = 25_000_000;
const ALBUM_IMAGE_TYPE_ERROR = 'รองรับเฉพาะรูป JPG, PNG หรือ WebP';

/** ไฟล์ที่ผู้ใช้ส่งมาใช้ไม่ได้ (ตอบ 400) — แยกจาก error ของดิสก์ซึ่งเป็นความผิดฝั่งเซิร์ฟเวอร์ */
export class AlbumImageError extends Error {}

export function isAlbumImageFileName(name: string): boolean {
  return ALBUM_IMAGE_FILE_RE.test(name);
}

/** แปลง data URL เป็น webp ด้านยาวไม่เกิน 2048px (ตัด EXIF/GPS ทิ้ง) แล้วคืน path กับขนาดสำหรับเก็บใน tr_album_photos */
export async function saveAlbumImageFromDataUrl(
  dataUrl: string
): Promise<{ path: string; width: number; height: number; sizeBytes: number }> {
  const match = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) throw new AlbumImageError(ALBUM_IMAGE_TYPE_ERROR);

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) throw new AlbumImageError('ไฟล์รูปภาพว่างเปล่า');
  if (buffer.length > MAX_ALBUM_IMAGE_BYTES) throw new AlbumImageError('รูปต้องมีขนาดไม่เกิน 2MB ต่อรูป (หลังย่อ)');

  let output: { data: Buffer; info: { width: number; height: number; size: number } };
  const input = { limitInputPixels: ALBUM_IMAGE_MAX_PIXELS };
  try {
    // เช็กชนิดจริงจากเนื้อไฟล์ด้วย — prefix ปลอมได้ (sharp อ่าน SVG/GIF/TIFF ได้ด้วย)
    const { format } = await sharp(buffer, input).metadata();
    if (!['jpeg', 'png', 'webp'].includes(format ?? '')) throw new AlbumImageError(ALBUM_IMAGE_TYPE_ERROR);
    output = await sharp(buffer, input)
      .rotate()
      .resize(ALBUM_IMAGE_MAX_SIDE, ALBUM_IMAGE_MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
  } catch (err) {
    if (err instanceof AlbumImageError) throw err;
    // sharp: "Input image exceeds pixel limit" (เกิน limitInputPixels) — เทสต์ใน photos.api.test.mjs จับถ้าข้อความเปลี่ยน
    if (err instanceof Error && /pixel limit/i.test(err.message)) {
      throw new AlbumImageError('รูปมีความละเอียดสูงเกินไป');
    }
    throw new AlbumImageError('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้');
  }

  const fileName = `${randomUUID()}.webp`;
  const filePath = path.join(ALBUM_IMAGE_DIR, fileName);
  await mkdir(ALBUM_IMAGE_DIR, { recursive: true });
  try {
    await writeFile(filePath, output.data);
  } catch (err) {
    await unlink(filePath).catch(() => {}); // ดิสก์เต็มกลางทาง = ไฟล์ค้างครึ่งเดียว
    throw err;
  }
  const { width, height, size } = output.info;
  return { path: `${ALBUM_IMAGE_URL_PREFIX}${fileName}`, width, height, sizeBytes: size };
}

/** ลบไฟล์รูปอัลบั้มพร้อมรูปย่อ (ข้ามค่าที่ไม่ใช่ไฟล์ที่ระบบเก็บเอง) */
export async function deleteAlbumImageFile(imagePath: string | null | undefined): Promise<void> {
  if (!imagePath?.startsWith(ALBUM_IMAGE_URL_PREFIX)) return;
  const fileName = imagePath.slice(ALBUM_IMAGE_URL_PREFIX.length);
  if (!isAlbumImageFileName(fileName)) return;
  await unlink(path.join(ALBUM_IMAGE_DIR, fileName)).catch(() => {});
  await deleteVariants(ALBUM_IMAGE_DIR, fileName);
}

export async function readAlbumImageFile(fileName: string): Promise<{ data: Buffer; contentType: string } | null> {
  if (!isAlbumImageFileName(fileName)) return null;
  try {
    return { data: await readFile(path.join(ALBUM_IMAGE_DIR, fileName)), contentType: 'image/webp' };
  } catch {
    return null;
  }
}

// ─── รูปย่อตามขนาดที่แสดง (?w=96 ฯลฯ) ─────────────────────────────────────────────
// ไฟล์ต้นฉบับไม่ถูกแตะ: สร้างรูปย่อครั้งแรกที่มีคนขอ แล้วเก็บไว้ที่ <โฟลเดอร์>/_w<กว้าง>/<ชื่อไฟล์>.webp
// ครั้งต่อไปอ่านไฟล์ที่ทำไว้เลย (ลบรูปต้นฉบับ = ลบรูปย่อทุกขนาดด้วย — deleteVariants)

const VARIANT_SOURCES = {
  avatars: { dir: AVATAR_DIR, valid: isAvatarFileName },
  posts: { dir: POST_IMAGE_DIR, valid: isPostImageFileName },
  stickers: { dir: STICKER_DIR, valid: isStickerFileName },
  albums: { dir: ALBUM_IMAGE_DIR, valid: isAlbumImageFileName },
} as const;
export type UploadKind = keyof typeof VARIANT_SOURCES;

const variantPath = (dir: string, w: number, fileName: string) =>
  path.join(dir, `_w${w}`, fileName.replace(/\.[a-z]+$/, '.webp'));

async function deleteVariants(dir: string, fileName: string): Promise<void> {
  await Promise.all(IMAGE_WIDTHS.map((w) => rm(variantPath(dir, w, fileName), { force: true }).catch(() => {})));
}

/** อ่านรูปย่อกว้าง w px (ไม่ขยายรูปเล็กกว่านี้) — ยังไม่มีก็สร้างจากต้นฉบับแล้วเก็บไว้ */
export async function readUploadVariant(
  kind: UploadKind,
  fileName: string,
  w: ImageWidth
): Promise<{ data: Buffer; contentType: string } | null> {
  const src = VARIANT_SOURCES[kind];
  if (!src.valid(fileName)) return null;
  const out = variantPath(src.dir, w, fileName);
  try {
    return { data: await readFile(out), contentType: 'image/webp' };
  } catch {
    // ยังไม่เคยสร้าง → ทำด้านล่าง
  }
  let original: Buffer;
  try {
    original = await readFile(path.join(src.dir, fileName));
  } catch {
    return null;
  }
  const data = await sharp(original)
    .resize({ width: w, withoutEnlargement: true })
    .webp({ quality: kind === 'posts' ? 80 : 82 })
    .toBuffer();
  // เขียนไฟล์ชั่วคราวแล้ว rename — คำขอพร้อมกันจะไม่อ่านเจอไฟล์ที่เขียนไม่ครบ
  try {
    await mkdir(path.dirname(out), { recursive: true });
    const tmp = `${out}.${randomUUID()}.tmp`;
    await writeFile(tmp, data);
    await rename(tmp, out);
  } catch (err) {
    console.error('[uploads] เก็บรูปย่อไม่สำเร็จ (ยังส่งรูปให้ผู้ใช้ได้):', err);
  }
  return { data, contentType: 'image/webp' };
}
