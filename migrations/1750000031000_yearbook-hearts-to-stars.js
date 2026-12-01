/* eslint-disable camelcase */

/**
 * รวม "หัวใจหนังสือรุ่น" (yearbook_likes) เข้ากับ "ดาวให้คำคม" (tr_quote_stars) เป็นระบบเดียว
 * หน้าหนังสือรุ่นเปลี่ยนจากหัวใจเป็นดาว — ให้ดาว 2 แต้ม วันละ 1 ดวงต่อคำคม และสะสมได้
 *
 * หัวใจเดิมย้ายมาเป็นดาว 1 ดวง (วันที่ตามวันที่กดใจ) โดยไม่หัก/ไม่ให้แต้มย้อนหลัง
 * เพราะตอนกดหัวใจไม่มีใครเสียแต้ม — จากนั้นลบตาราง yearbook_likes
 */

exports.up = (pgm) => {
  pgm.sql(`
    INSERT INTO tr_quote_stars (giver_id, receiver_id, given_on, created_at)
    SELECT liked_by, user_id, (created_at AT TIME ZONE 'Asia/Bangkok')::date, created_at
    FROM yearbook_likes
    ON CONFLICT ON CONSTRAINT tr_quote_stars_once_per_day_uq DO NOTHING
  `);
  pgm.dropTable('yearbook_likes');
};

exports.down = (pgm) => {
  // สร้างโครงตารางเดิมคืน (ข้อมูลดาวไม่ย้ายกลับ เพราะแยกไม่ได้ว่าดวงไหนมาจากหัวใจ)
  pgm.createTable('yearbook_likes', {
    id: 'id',
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    liked_by: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('yearbook_likes', 'yearbook_likes_user_liked_by_uq', { unique: ['user_id', 'liked_by'] });
  pgm.addConstraint('yearbook_likes', 'chk_yearbook_likes_not_self', 'CHECK (user_id <> liked_by)');
  pgm.createIndex('yearbook_likes', 'liked_by');
};
