/**
 * ชนิดข้อมูลของอัลบั้มรูปที่ฝั่ง client ใช้ได้ — ห้าม import album.service.ts ตรงจาก client (ดึง pg ติดมาด้วย)
 * `export type` ถูกลบทิ้งตอนคอมไพล์ จึงไม่มีโค้ด service หลุดเข้า bundle ฝั่งเบราว์เซอร์ และชนิดตรงกับ service เสมอ
 */
export type {
  AlbumListResult,
  AlbumPhoto,
  AlbumPhotoPage,
  AlbumSummary,
} from '@/modules/gallery/services/album.service';
