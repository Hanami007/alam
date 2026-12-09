/* eslint-disable camelcase */

/**
 * แท็กแนะนำจากการจับคู่ใบหน้า (scripts/face-match) — ระบบเสนอ "รูปนี้น่าจะเป็นคุณ" ให้เจ้าตัวกดยอมรับ/ปฏิเสธเอง
 *
 *   tr_photo_tags.source   member = สมาชิกแท็ก · face_match = ระบบแนะนำจากใบหน้า (tagged_by ว่าง)
 *   tr_photo_tags.status   + declined — ปฏิเสธแท็กแนะนำแล้วเก็บแถวไว้ ระบบจะไม่เสนอรูปเดิมซ้ำ
 *                          (แท็กจากสมาชิก ปฏิเสธ = ลบแถวเหมือนเดิม)
 *   ms_audit_actions       import_face_suggestions — แอดมินนำเข้าผลจับคู่ใบหน้า
 *
 * ไม่เก็บข้อมูลใบหน้า (embedding) ใน DB — เก็บแค่ว่าใครถูกเสนอในรูปไหน
 */

exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE tr_photo_tags ADD COLUMN source varchar(20) NOT NULL DEFAULT 'member';
    ALTER TABLE tr_photo_tags ADD CONSTRAINT chk_tr_photo_tags_source CHECK (source IN ('member', 'face_match'));
    ALTER TABLE tr_photo_tags DROP CONSTRAINT chk_tr_photo_tags_status;
    ALTER TABLE tr_photo_tags ADD CONSTRAINT chk_tr_photo_tags_status CHECK (status IN ('pending', 'accepted', 'declined'));
    INSERT INTO ms_audit_actions (code, label) VALUES ('import_face_suggestions', 'นำเข้าแท็กแนะนำจากการจับคู่ใบหน้า')
    ON CONFLICT (code) DO NOTHING;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DELETE FROM tr_photo_tags WHERE status = 'declined';
    ALTER TABLE tr_photo_tags DROP CONSTRAINT chk_tr_photo_tags_status;
    ALTER TABLE tr_photo_tags ADD CONSTRAINT chk_tr_photo_tags_status CHECK (status IN ('pending', 'accepted'));
    ALTER TABLE tr_photo_tags DROP CONSTRAINT chk_tr_photo_tags_source;
    ALTER TABLE tr_photo_tags DROP COLUMN source;
  `);
};
