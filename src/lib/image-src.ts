/**
 * ขนาดรูปย่อที่เซิร์ฟเวอร์ทำให้ได้ (ความกว้าง px) — ใช้ร่วมกันทั้งหน้าเว็บและ route /api/uploads/*
 * จำกัดเป็นชุดตายตัว ไม่ให้ใครขอขนาดแปลกๆ จนเซิร์ฟเวอร์ต้องสร้างไฟล์ไม่รู้จบ
 */
export const IMAGE_WIDTHS = [96, 192, 384, 768, 1280] as const;
export type ImageWidth = (typeof IMAGE_WIDTHS)[number];

/** รูปที่ระบบเก็บเอง (ย่อได้) — รูปจาก NAS / ลิงก์ภายนอก / data URL ส่งกลับตามเดิม */
const RESIZABLE_PREFIXES = ['/api/uploads/avatars/', '/api/uploads/posts/', '/api/uploads/stickers/', '/api/uploads/albums/'];

/**
 * URL รูปขนาดพอดีที่แสดง: cssPx = ด้านที่ใหญ่สุดที่รูปกินพื้นที่บนจอ (px) → ขอกว้าง ≥ 2 เท่า (จอ retina)
 * เช่น รูปโปรไฟล์ h-10 w-10 (40px) → ?w=96 แทนไฟล์เต็ม 512px
 */
export function sizedSrc<T extends string | null | undefined>(url: T, cssPx: number): T {
  if (!url || url.includes('?') || !RESIZABLE_PREFIXES.some((p) => url.startsWith(p))) return url;
  const w = IMAGE_WIDTHS.find((x) => x >= cssPx * 2);
  return (w ? `${url}?w=${w}` : url) as T;
}

/** อ่าน ?w= จาก request — คืนค่าเฉพาะขนาดที่อนุญาต (ค่าอื่น = ส่งไฟล์ต้นฉบับ) */
export function parseImageWidth(raw: string | null): ImageWidth | null {
  const n = Number(raw);
  return (IMAGE_WIDTHS as readonly number[]).includes(n) ? (n as ImageWidth) : null;
}
