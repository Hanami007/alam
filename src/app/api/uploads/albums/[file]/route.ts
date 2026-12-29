import { readAlbumImageFile, readUploadVariant } from '@/lib/upload-storage';
import { parseImageWidth } from '@/lib/image-src';
import { NextResponse } from 'next/server';

/**
 * GET /api/uploads/albums/<file> — ส่งไฟล์รูปในอัลบั้มจาก data/uploads/albums
 * ชื่อไฟล์เป็น uuid สุ่ม และไม่เปลี่ยนเนื้อหาหลังสร้าง จึง cache ในเบราว์เซอร์ได้ถาวร
 * แต่ต้อง private: ไฟล์ต้องล็อกอินก่อน (src/middleware.ts) — ถ้า public, Cloudflare จะเก็บไว้ที่ edge
 * แล้วส่งให้ใครก็ได้ที่มี URL รวมถึงรูปที่ถูกซ่อน/ลบจากคิวรายงาน หรือลบไปพร้อมบัญชีแล้ว
 */
export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  // ?w=96/192/384/768/1280 = รูปย่อตามขนาดที่แสดง (ดู sizedSrc ใน src/lib/image-src.ts) · ไม่ส่ง = ไฟล์ต้นฉบับ
  const w = parseImageWidth(new URL(req.url).searchParams.get('w'));
  const result = w ? await readUploadVariant('albums', file, w) : await readAlbumImageFile(file);
  if (!result) {
    return NextResponse.json({ error: 'ไม่พบไฟล์' }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(result.data), {
    headers: {
      'Content-Type': result.contentType,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
