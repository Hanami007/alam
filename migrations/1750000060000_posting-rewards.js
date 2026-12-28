/* eslint-disable camelcase */

/**
 * รางวัลกระตุ้นการโพสต์ + แท็กรูป (ผู้ใช้สั่ง 24 ธ.ค. 2569)
 *
 * 1) first_post — โพสต์/โพลแรกของสมาชิก +20 แต้ม (ครั้งเดียวต่อคน ไม่ให้แอดมิน)
 * 2) weekly_top_post — โพสต์ยอดนิยมประจำสัปดาห์ อันดับ 1/2/3 ได้ 30/20/10 แต้ม
 *    - นับเฉพาะ "ถูกใจที่กดในสัปดาห์นั้น" (จันทร์ 00:00 – อาทิตย์ 23:59 เวลาไทย) ไม่ใช่ยอดสะสม → ไม่มีโพสต์ค้ำฟ้า
 *    - ไม่นับถูกใจของเจ้าของโพสต์เอง · ต้องได้อย่างน้อย 3 ถูกใจ · ไม่นับโพสต์ของแอดมิน · 1 คนได้อันดับเดียว
 *    - ปิดรอบแบบ lazy: คำขอแรกหลังสิ้นสัปดาห์เป็นคนปิด (เว็บไม่มี cron) — ดู weekly-top.service.ts
 *    - sys_settings 'weekly_top_finalized_through' = วันจันทร์ของสัปดาห์ล่าสุดที่ปิดรอบแล้ว
 * 3) photo_tag_accepted — แท็กเพื่อนในคลังรูปเก่า แล้วเพื่อนกดยอมรับ คนแท็กได้ +5
 *    แท็กตัวเอง / แท็กแนะนำจากใบหน้า ไม่ได้แต้ม
 *    กันปั๊มแต้ม: ได้ครั้งเดียวต่อ (คนแท็ก, รูป, คนถูกแท็ก) — reference_id = "photo_id:tagged_user_id"
 *    (ถ้าอ้าง id แท็ก: ยอมรับ → ลบแท็ก → แท็กใหม่ ได้ id ใหม่ วนรับแต้มได้ไม่จำกัด)
 * 4) batchmate_post — แจ้งเตือนเพื่อนร่วมรุ่นเมื่อมีโพสต์ใหม่ (ผู้โพสต์คนเดียวกันแจ้งได้ไม่เกิน 1 ครั้งต่อ 12 ชม.)
 */

exports.up = (pgm) => {
  pgm.sql(`
    INSERT INTO ms_point_reasons (code, label, default_points, counts_toward_lifetime) VALUES
      ('first_post', 'โบนัสโพสต์แรก', 20, true),
      ('weekly_top_post', 'โพสต์ยอดนิยมประจำสัปดาห์', NULL, true),
      ('photo_tag_accepted', 'เพื่อนยอมรับแท็กในคลังรูปเก่า', 5, true)
    ON CONFLICT (code) DO NOTHING;

    INSERT INTO ms_notification_types (code, label) VALUES
      ('batchmate_post', 'เพื่อนร่วมรุ่นโพสต์ใหม่'),
      ('weekly_top_post', 'โพสต์ติดอันดับประจำสัปดาห์'),
      ('photo_tag_accepted', 'เพื่อนยอมรับแท็กในรูป')
    ON CONFLICT (code) DO NOTHING;

    -- กันแจกซ้ำที่ระดับ DB (ส่งพร้อมกัน / ปิดรอบซ้อนกัน)
    CREATE UNIQUE INDEX point_transactions_first_post_uq ON tr_point_transactions (user_id) WHERE reason = 'first_post';
    CREATE UNIQUE INDEX point_transactions_weekly_top_uq ON tr_point_transactions (user_id, reference_id) WHERE reason = 'weekly_top_post';
    CREATE UNIQUE INDEX point_transactions_photo_tag_uq ON tr_point_transactions (user_id, reference_id) WHERE reason = 'photo_tag_accepted';
  `);

  pgm.createTable('tr_weekly_top_posts', {
    week_start: { type: 'date', notNull: true, comment: 'วันจันทร์ของสัปดาห์ (เวลาไทย)' },
    rank: { type: 'smallint', notNull: true, check: 'rank BETWEEN 1 AND 3' },
    user_id: { type: 'integer', notNull: true, references: 'ms_users', onDelete: 'CASCADE' },
    post_id: { type: 'integer', references: 'tr_posts', onDelete: 'SET NULL' },
    poll_id: { type: 'integer', references: 'tr_polls', onDelete: 'SET NULL' },
    title_snapshot: { type: 'varchar(100)', notNull: true, comment: 'หัวข้อ ณ วันปิดรอบ (โพสต์อาจถูกลบภายหลัง)' },
    like_count: { type: 'integer', notNull: true },
    points: { type: 'integer', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('tr_weekly_top_posts', 'tr_weekly_top_posts_pkey', { primaryKey: ['week_start', 'rank'] });
  pgm.addConstraint('tr_weekly_top_posts', 'tr_weekly_top_posts_user_uq', { unique: ['week_start', 'user_id'] });
  pgm.sql(`COMMENT ON TABLE tr_weekly_top_posts IS 'ผลโพสต์ยอดนิยมประจำสัปดาห์ อันดับ 1–3 (migration 060)'`);
};

exports.down = (pgm) => {
  pgm.dropTable('tr_weekly_top_posts');
  pgm.sql(`
    DROP INDEX IF EXISTS point_transactions_first_post_uq;
    DROP INDEX IF EXISTS point_transactions_weekly_top_uq;
    DROP INDEX IF EXISTS point_transactions_photo_tag_uq;
    DELETE FROM sys_settings WHERE key = 'weekly_top_finalized_through';
    DELETE FROM tr_notifications WHERE type IN ('batchmate_post', 'weekly_top_post', 'photo_tag_accepted');
    DELETE FROM ms_notification_types WHERE code IN ('batchmate_post', 'weekly_top_post', 'photo_tag_accepted');
    DELETE FROM tr_point_transactions WHERE reason IN ('first_post', 'weekly_top_post', 'photo_tag_accepted');
    DELETE FROM ms_point_reasons WHERE code IN ('first_post', 'weekly_top_post', 'photo_tag_accepted');
  `);
};
