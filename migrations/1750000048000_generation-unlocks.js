/* eslint-disable camelcase */

/**
 * สิทธิ์ดูคลังภาพทำเนียบรุ่น แยกออกจากสมุดแต้ม (ตัดสินใจโดยทีม 14 ธ.ค. 2569)
 *
 * เดิม "ปลดล็อกรุ่นแล้ว" = มีแถว tr_point_transactions reason 'unlock_generation' (+10 แต้ม)
 * ตอนนี้สมาชิกดูได้ทุกรุ่น (ต้องตอบคำถามของรุ่นนั้น) แต่ได้แต้มเฉพาะตอนปลดล็อกรุ่นของตัวเอง
 * รุ่นอื่นจึงต้องมีที่เก็บสิทธิ์ที่ไม่ใช่รายการแต้ม — ไม่งั้นต้องลงแถว 0 แต้มรกประวัติแต้ม
 *
 * สิทธิ์เดิมทั้งหมดย้ายมาจากสมุดแต้ม (คนที่เคยปลดล็อกไว้ยังดูได้เหมือนเดิม) · ประวัติแต้มเดิมไม่แตะ
 */

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE tr_generation_unlocks (
      user_id integer NOT NULL REFERENCES ms_users(id) ON DELETE CASCADE,
      generation_id integer NOT NULL REFERENCES ms_generations(id) ON DELETE CASCADE,
      unlocked_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, generation_id)
    );
    CREATE INDEX tr_generation_unlocks_generation_id_idx ON tr_generation_unlocks (generation_id);

    INSERT INTO tr_generation_unlocks (user_id, generation_id, unlocked_at)
    SELECT t.user_id, g.id, MIN(t.created_at)
    FROM tr_point_transactions t
    JOIN ms_generations g ON g.id::text = t.reference_id
    WHERE t.reason = 'unlock_generation'
    GROUP BY t.user_id, g.id
    ON CONFLICT DO NOTHING;
  `);
};

exports.down = (pgm) => {
  // สิทธิ์ที่ได้จากรุ่นอื่นหลัง migration นี้ (ไม่มีแถวแต้ม) จะหายไป — ส่วนรุ่นตัวเองยังอ่านจากสมุดแต้มได้เหมือนเดิม
  pgm.sql(`DROP TABLE IF EXISTS tr_generation_unlocks;`);
};
