/* eslint-disable camelcase */

/**
 * โพสต์/โพลเจาะจงกลุ่มผู้อ่าน (เจ้าของเว็บขอ 28 ธ.ค. 2569 — เฉพาะแอดมินตั้งได้)
 *   all      = ทุกคนเห็น (ค่าเดิมของทุกโพสต์)
 *   alumni   = เฉพาะศิษย์เก่า (ms_users.student_status = 'alumni')
 *   studying = เฉพาะศิษย์ปัจจุบัน (ms_users.student_status = 'studying')
 * แอดมิน/อาจารย์ และเจ้าของโพสต์เห็นเสมอ — กรองตอนดึงฟีดใน feed.service.ts
 */

exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE tr_posts ADD COLUMN IF NOT EXISTS audience varchar(20) NOT NULL DEFAULT 'all';
    ALTER TABLE tr_polls ADD COLUMN IF NOT EXISTS audience varchar(20) NOT NULL DEFAULT 'all';
    ALTER TABLE tr_posts ADD CONSTRAINT chk_post_audience CHECK (audience IN ('all', 'alumni', 'studying'));
    ALTER TABLE tr_polls ADD CONSTRAINT chk_poll_audience CHECK (audience IN ('all', 'alumni', 'studying'));
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    ALTER TABLE tr_posts DROP COLUMN IF EXISTS audience;
    ALTER TABLE tr_polls DROP COLUMN IF EXISTS audience;
  `);
};
