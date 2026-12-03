/* eslint-disable camelcase */

/**
 * รหัสจากงาน SSO / ปรับยอดแต้ม (migration 033, 034 ของเพื่อนร่วมทีม) ให้อยู่ในตาราง master ด้วย
 * ตาราง tr_ ชี้ตาราง master ด้วย FK (migration 036) ถ้าไม่มีรหัส แอปจะบันทึกไม่ผ่าน
 *
 *   ms_audit_actions.sso_verified     — ยืนยันตัวตนผ่าน MJU SSO (src/app/api/auth/sso/callback)
 *   ms_point_reasons.legacy_balance   — ปรับยอดแต้มจากระบบเดิมก่อนมีสมุดแต้ม (migration 033) นับเป็นแต้มสะสม
 *
 * upsert: DB ที่รัน 036 หลังมีแถว legacy_balance แล้วจะได้รหัสนี้มาแบบชื่อดิบ — ตั้งชื่อไทยทับให้
 */

exports.up = (pgm) => {
  pgm.sql(`
    INSERT INTO ms_audit_actions (code, label) VALUES ('sso_verified', 'ยืนยันตัวตนผ่าน MJU SSO')
    ON CONFLICT (code) DO UPDATE SET label = EXCLUDED.label;
    INSERT INTO ms_point_reasons (code, label, default_points, counts_toward_lifetime)
    VALUES ('legacy_balance', 'ยอดแต้มสะสมจากระบบเดิม', NULL, true)
    ON CONFLICT (code) DO UPDATE SET label = EXCLUDED.label, counts_toward_lifetime = EXCLUDED.counts_toward_lifetime;
  `);
};

exports.down = () => {
  // ไม่ลบรหัส — อาจมีแถวใน tr_audit_logs / tr_point_transactions อ้างอยู่ (FK)
};
