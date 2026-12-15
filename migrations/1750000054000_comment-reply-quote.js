/* eslint-disable camelcase */

/**
 * ตอบกลับคอมเมนต์: เก็บว่าตอบ "คอมเมนต์ไหน" (เดิมเก็บแค่ตอบใคร — reply_to_user_id)
 * หน้าฟีดใช้โชว์กล่องอ้างข้อความที่ตอบ (เลือกโดยผู้ใช้ 15 ธ.ค. 2569: ซ้อน 2 ชั้นแบบ Facebook + อ้างข้อความ)
 * - การซ้อนยังเหมือนเดิม: parent_id = ความคิดเห็นหลักของเธรดเสมอ ไม่ซ้อนลึกจนล้นกรอบ
 * - คอมเมนต์ที่ถูกอ้างโดนลบ → SET NULL (ยังเหลือ @ชื่อ จาก reply_to_user_id)
 * - คำตอบเก่าก่อน migration นี้ไม่เดาย้อนหลัง (เดาผิดแย่กว่าไม่มี) — ยังโชว์ @ชื่อ แบบเดิม
 */

exports.up = (pgm) => {
  pgm.addColumns('tr_post_interactions', {
    reply_to_comment_id: { type: 'integer', references: 'tr_post_interactions', onDelete: 'SET NULL' },
  });
  // ตอนลบคอมเมนต์ ฐานข้อมูลต้องหาแถวที่อ้างถึงเพื่อ SET NULL — มี index จะไม่ต้องไล่ทั้งตาราง
  pgm.createIndex('tr_post_interactions', 'reply_to_comment_id', {
    name: 'tr_post_interactions_reply_to_comment_id_index',
    where: 'reply_to_comment_id IS NOT NULL',
  });
};

exports.down = (pgm) => {
  // ลบคอลัมน์แล้ว index และ FK หายไปด้วย
  pgm.dropColumns('tr_post_interactions', ['reply_to_comment_id']);
};
