/* eslint-disable camelcase */

/**
 * เปลี่ยนชื่อเรียก "หัวหน้ารุ่น" เป็น "Head" ในป้ายที่เก็บใน DB (ประวัติการดำเนินการ / ประเภทการแจ้งเตือน)
 * ข้อความในหน้าเว็บเปลี่ยนในโค้ด · การแจ้งเตือนที่ส่งไปแล้วคงข้อความเดิมไว้ (เป็นประวัติ)
 */

const LABELS = [
  ['ms_audit_actions', 'appoint_generation_leader', 'แต่งตั้งหัวหน้ารุ่น', 'แต่งตั้ง Head'],
  ['ms_audit_actions', 'remove_generation_leader', 'ปลดหัวหน้ารุ่น', 'ปลด Head'],
  ['ms_notification_types', 'batchmate_pending', 'มีเพื่อนร่วมรุ่นรอยืนยัน (หัวหน้ารุ่น)', 'มีเพื่อนร่วมรุ่นรอยืนยัน (Head)'],
];

exports.up = (pgm) => {
  for (const [table, code, , to] of LABELS) {
    pgm.sql(`UPDATE ${table} SET label = '${to}' WHERE code = '${code}'`);
  }
};

exports.down = (pgm) => {
  for (const [table, code, from] of LABELS) {
    pgm.sql(`UPDATE ${table} SET label = '${from}' WHERE code = '${code}'`);
  }
};
