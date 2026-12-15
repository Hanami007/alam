import { FIELD_LIMITS } from './field-limits';

/**
 * ตรวจ/ทำความสะอาดช่องทางติดต่อ (Facebook, LINE ID) — ใช้ทั้งหน้าสมัคร, แก้โปรไฟล์ และฝั่ง API
 * คืน { value } (null = ไม่ได้กรอก) หรือ { error } เป็นข้อความภาษาไทย
 */
type Result = { value: string | null; error?: string };

const FACEBOOK_ERROR = `Facebook ยาวได้ไม่เกิน ${FIELD_LIMITS.facebookUrl} ตัวอักษร`;
const LINE_ERROR = `LINE ID ใช้ได้เฉพาะ a-z, 0-9, จุด, ขีด, ขีดล่าง ยาว 4–${FIELD_LIMITS.lineId} ตัว (บัญชีทางการขึ้นต้นด้วย @ ได้)`;

/**
 * ใส่อะไรก็ได้ (ผู้ใช้สั่ง 15 ธ.ค. 2569 — เดิมบังคับลิงก์/ชื่อผู้ใช้ a-z จนกรอกชื่อจริงไม่ได้) จำกัดแค่ความยาว
 *  - ลิงก์ facebook.com / fb.com (มี https:// หรือไม่ก็ได้) → เก็บเป็นลิงก์เต็ม https://...
 *  - อย่างอื่น (ชื่อผู้ใช้, ชื่อจริงภาษาไทย/อังกฤษ มีเว้นวรรค ฯลฯ) → เก็บตามที่กรอก
 * ตอนกดเปิดดู facebookProfileUrl ตัดสินว่าเปิดโปรไฟล์ตรง หรือค้นหาชื่อใน Facebook
 */
export function normalizeFacebook(input: unknown): Result {
  if (input === undefined || input === null) return { value: null };
  const raw = String(input).trim().replace(/\s+/g, ' ');
  if (!raw) return { value: null };
  if (raw.length > FIELD_LIMITS.facebookUrl) return { value: null, error: FACEBOOK_ERROR };

  if (!/\s/.test(raw) && /^(https?:\/\/)?((www|m|web|mbasic)\.)?(facebook\.com|fb\.com)\//i.test(raw)) {
    try {
      const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      if (url.pathname.length > 1) {
        const normalized = `https://${url.hostname.toLowerCase()}${url.pathname}${url.search}`;
        if (normalized.length <= FIELD_LIMITS.facebookUrl) return { value: normalized };
      }
    } catch {
      // ลิงก์เพี้ยน → เก็บตามที่กรอก
    }
  }
  return { value: raw };
}

export function normalizeLineId(input: unknown): Result {
  if (input === undefined || input === null) return { value: null };
  const raw = String(input).trim().toLowerCase();
  if (!raw) return { value: null };
  const re = new RegExp(`^@?[a-z0-9._-]{4,${FIELD_LIMITS.lineId}}$`);
  if (!re.test(raw)) return { value: null, error: LINE_ERROR };
  return { value: raw };
}

/**
 * ค่าที่พร้อมแสดงให้คนอื่นเห็น — Facebook รับทุกค่า (ยกเว้นยาวเกิน) · LINE ที่ไม่ผ่านกฎ (LINE ภาษาไทย,
 * อีเมลในช่อง LINE ที่บันทึกไว้ก่อนมีการตรวจ) คืน null เพื่อไม่ให้ปุ่มเพิ่มเพื่อนที่ใช้ไม่ได้จริง
 */
export function displayFacebook(input: unknown): string | null {
  const r = normalizeFacebook(input);
  return r.error ? null : r.value;
}

export function displayLineId(input: unknown): string | null {
  const r = normalizeLineId(input);
  return r.error ? null : r.value;
}

/**
 * ลิงก์เปิด Facebook จากค่าที่ผ่าน normalizeFacebook แล้ว:
 * ลิงก์เต็ม → เปิดตรง · ชื่อผู้ใช้ (a-z 0-9 จุด 5–50 ตัว) → facebook.com/ชื่อ · อย่างอื่น (ชื่อจริง) → ค้นหาชื่อนั้นใน Facebook
 */
export function facebookProfileUrl(value: string): string {
  if (/^https:\/\//i.test(value)) return value;
  if (/^[a-z0-9.]{5,50}$/i.test(value)) return `https://www.facebook.com/${value}`;
  return `https://www.facebook.com/search/top?q=${encodeURIComponent(value)}`;
}

/** ลิงก์เพิ่มเพื่อนใน LINE: บัญชีทางการ (@xxx) ใช้ /@, บัญชีส่วนตัวใช้ /~ */
export function lineAddFriendUrl(lineId: string): string {
  return lineId.startsWith('@')
    ? `https://line.me/R/ti/p/${encodeURIComponent(lineId)}`
    : `https://line.me/R/ti/p/~${encodeURIComponent(lineId)}`;
}
