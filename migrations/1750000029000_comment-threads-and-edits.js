/* eslint-disable camelcase */

/**
 * ตอบกลับความคิดเห็นแบบเธรด + แก้ไขความคิดเห็น/โพสต์
 *
 * post_interactions (type = 'comment'):
 *   - parent_id: ความคิดเห็นหลักที่คำตอบนี้อยู่ใต้ (ซ้อนได้ 1 ชั้นแบบ Facebook — ตอบคำตอบก็ยังชี้ไปที่
 *     ความคิดเห็นหลักเดิม) ลบความคิดเห็นหลัก = คำตอบใต้มันหายไปด้วย (CASCADE)
 *   - reply_to_user_id: คนที่ถูกตอบกลับ (ใช้แสดง @ชื่อ และแจ้งเตือน) ผู้ใช้ถูกลบ → NULL
 *   - edited_at: เวลาที่แก้ไขล่าสุด แสดงป้าย "แก้ไขแล้ว"
 * posts.edited_at: เวลาที่เจ้าของแก้ไขโพสต์ล่าสุด
 */

exports.up = (pgm) => {
  pgm.addColumns('post_interactions', {
    parent_id: { type: 'integer', references: 'post_interactions', onDelete: 'CASCADE' },
    reply_to_user_id: { type: 'integer', references: 'users', onDelete: 'SET NULL' },
    edited_at: { type: 'timestamptz' },
  });
  pgm.createIndex('post_interactions', 'parent_id', { where: 'parent_id IS NOT NULL' });
  pgm.addColumns('posts', { edited_at: { type: 'timestamptz' } });
};

exports.down = (pgm) => {
  pgm.dropColumns('posts', ['edited_at']);
  pgm.dropColumns('post_interactions', ['parent_id', 'reply_to_user_id', 'edited_at']);
};
