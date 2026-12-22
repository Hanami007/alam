import { readAvatarFile, readUploadVariant } from '@/lib/upload-storage';
import { parseImageWidth } from '@/lib/image-src';
import { NextResponse } from 'next/server';

/**
 * GET /api/uploads/avatars/<file> — ส่งไฟล์รูปโปรไฟล์จาก data/uploads/avatars
 * ชื่อไฟล์เป็น uuid/sha256 สุ่ม เดาไม่ได้ และไม่เปลี่ยนเนื้อหาหลังสร้าง จึง cache ได้ถาวร
 */
export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  // ?w=96/192/384/768/1280 = รูปย่อตามขนาดที่แสดง (ดู sizedSrc ใน src/lib/image-src.ts) · ไม่ส่ง = ไฟล์ต้นฉบับ
  const w = parseImageWidth(new URL(req.url).searchParams.get('w'));
  const result = w ? await readUploadVariant('avatars', file, w) : await readAvatarFile(file);
  if (!result) {
    return NextResponse.json({ error: 'ไม่พบไฟล์' }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(result.data), {
    headers: {
      'Content-Type': result.contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
