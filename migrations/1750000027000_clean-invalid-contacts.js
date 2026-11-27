/* eslint-disable camelcase */

/**
 * ล้าง Facebook / LINE ID ที่บันทึกไว้ก่อนมีการตรวจรูปแบบ (src/lib/contact-fields.ts)
 * เช่น Facebook "Jakapat Jaroen" (มีช่องว่าง ไม่ใช่ลิงก์/ชื่อผู้ใช้), LINE "ไร" (ภาษาไทย), อีเมลในช่อง LINE
 * ค่าพวกนี้กดเปิด/เพิ่มเพื่อนไม่ได้จริง — ตั้งเป็น NULL ให้เจ้าของกรอกใหม่ในหน้าแก้ไขโปรไฟล์
 * ค่าที่ถูกแต่รูปแบบยังไม่มาตรฐาน (เช่น facebook.com/x ไม่มี https, LINE ตัวพิมพ์ใหญ่) แปลงให้เป็นแบบมาตรฐาน
 *
 * กติกาเดียวกับ normalizeFacebook / normalizeLineId (แก้ที่นั่นต้องแก้ที่นี่ด้วย)
 */

const FACEBOOK_MAX = 100; // FIELD_LIMITS.facebookUrl
const LINE_MAX = 20; // FIELD_LIMITS.lineId

function normalizeFacebook(input) {
  const raw = String(input).trim();
  if (!raw || raw.length > FACEBOOK_MAX || /\s/.test(raw)) return null;
  if (/^[a-z0-9.]{5,50}$/i.test(raw)) return raw;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (/^((www|m|web|mbasic)\.)?(facebook\.com|fb\.com)$/i.test(url.hostname) && url.pathname.length > 1) {
      const normalized = `https://${url.hostname.toLowerCase()}${url.pathname}${url.search}`;
      if (normalized.length <= FACEBOOK_MAX) return normalized;
    }
  } catch {
    // ไม่ใช่ URL
  }
  return null;
}

function normalizeLineId(input) {
  const raw = String(input).trim().toLowerCase();
  return new RegExp(`^@?[a-z0-9._-]{4,${LINE_MAX}}$`).test(raw) ? raw : null;
}

exports.up = async (pgm) => {
  const { rows } = await pgm.db.query(
    `SELECT id, facebook_url, line_id FROM users WHERE facebook_url IS NOT NULL OR line_id IS NOT NULL`
  );
  for (const r of rows) {
    const fb = r.facebook_url == null ? null : normalizeFacebook(r.facebook_url);
    const line = r.line_id == null ? null : normalizeLineId(r.line_id);
    if (fb !== r.facebook_url || line !== r.line_id) {
      await pgm.db.query(`UPDATE users SET facebook_url = $2, line_id = $3 WHERE id = $1`, [r.id, fb, line]);
    }
  }
};

exports.down = () => {
  // ค่าที่ล้างไปเป็นข้อมูลที่ใช้ติดต่อไม่ได้อยู่แล้ว ไม่คืนค่า
};
