/* eslint-disable camelcase */

/**
 * ข้อความเรื่องสติกเกอร์: "แปะบนคำคม" → "แปะในหนังสือรุ่น" ให้ตรงกับหน้าเว็บทั้งหมด
 * - ms_point_reasons: ผู้ใช้เห็นชื่อรายการนี้ในประวัติแต้มหน้าโปรไฟล์
 * - ms_notification_types: ชื่อประเภทการแจ้งเตือน
 * การแจ้งเตือนที่ส่งไปแล้วคงข้อความเดิมไว้ (เป็นประวัติ) · ระบบดาว ("ให้ดาวคำคม") ไม่เกี่ยว ไม่แก้
 */

const LABELS = [
  ['ms_point_reasons', 'shop_sticker_remove', 'ลบสติกเกอร์ที่เพื่อนแปะบนคำคม', 'ลบสติกเกอร์ที่เพื่อนแปะในหนังสือรุ่น'],
  [
    'ms_point_reasons',
    'shop_sticker_remove_refund',
    'สติกเกอร์ที่แปะถูกเจ้าของคำคมลบ คืนแต้ม',
    'สติกเกอร์ที่คุณแปะในหนังสือรุ่นเพื่อนถูกลบ คืนแต้ม',
  ],
  ['ms_notification_types', 'shop_sticker', 'มีคนแปะสติกเกอร์บนคำคม', 'มีคนแปะสติกเกอร์ในหนังสือรุ่น'],
];

exports.up = (pgm) => {
  for (const [table, code, , to] of LABELS) {
    pgm.sql(`UPDATE ${table} SET label = '${to}', updated_at = now() WHERE code = '${code}'`);
  }
};

exports.down = (pgm) => {
  for (const [table, code, from] of LABELS) {
    pgm.sql(`UPDATE ${table} SET label = '${from}', updated_at = now() WHERE code = '${code}'`);
  }
};
