/* eslint-disable camelcase */

/**
 * index เพิ่มเพื่อความเร็ว (21 ธ.ค. 2569) — เลือกจากคำสั่ง SQL จริงในโค้ดที่ค้น/กรอง/JOIN คอลัมน์เหล่านี้แต่ยังไม่มี index
 * เพิ่มอย่างเดียว ไม่แก้ข้อมูล · ifNotExists = รันซ้ำได้ปลอดภัย
 *
 * - tr_poll_options(poll_id): ฟีดดึงตัวเลือกโพล WHERE po.poll_id = ANY(...) (feed.service getPosts)
 * - tr_poll_votes(option_id): นับโหวตต่อตัวเลือก LEFT JOIN tr_poll_votes pv ON pv.option_id = po.id
 * - tr_point_transactions(user_id, created_at): รวมแต้ม/ประวัติแต้มของผู้ใช้ WHERE t.user_id = ... ORDER BY created_at
 *   (index เดิมของตารางนี้เป็น partial เฉพาะบาง reason ใช้กับคำสั่งทั่วไปไม่ได้)
 * - sys_sessions(user_id): ออกจากระบบเครื่องอื่น DELETE ... WHERE user_id = $1 AND id <> $2
 * - sys_sessions(expires_at): ล้าง session หมดอายุ DELETE ... WHERE expires_at < now()
 * - tr_posts(requested_by, created_at): โพสต์ของฉัน + จำกัดความถี่โพสต์ WHERE requested_by = $1 AND created_at > ...
 */

const INDEXES = [
  ['tr_poll_options', ['poll_id'], 'tr_poll_options_poll_id_index'],
  ['tr_poll_votes', ['option_id'], 'tr_poll_votes_option_id_index'],
  ['tr_point_transactions', ['user_id', 'created_at'], 'tr_point_transactions_user_id_created_at_index'],
  ['sys_sessions', ['user_id'], 'sys_sessions_user_id_index'],
  ['sys_sessions', ['expires_at'], 'sys_sessions_expires_at_index'],
  ['tr_posts', ['requested_by', 'created_at'], 'tr_posts_requested_by_created_at_index'],
];

exports.up = (pgm) => {
  for (const [table, columns, name] of INDEXES) {
    pgm.createIndex(table, columns, { name, ifNotExists: true });
  }
};

exports.down = (pgm) => {
  for (const [table, columns, name] of INDEXES) {
    pgm.dropIndex(table, columns, { name, ifExists: true });
  }
};
