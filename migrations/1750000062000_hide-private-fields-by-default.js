/* eslint-disable camelcase */

/**
 * ซ่อนอีเมล รหัสนักศึกษา และวันเกิด จากสมาชิกคนอื่นเป็นค่าเริ่มต้น — ปิดของทุกคนที่สมัครไปแล้ว (ผู้ใช้เลือก 28 ธ.ค. 2569)
 *
 * เดิม migration 018 ตั้งให้วันเกิดเปิดสำหรับทุกคนที่มีอยู่ และหน้าสมัครตั้งค่าเริ่มต้นวันเกิด = เปิด
 * ระบบไม่ได้บันทึกว่าใครเปิดเองกับใครได้ค่าเริ่มต้น จึงปิดทั้งหมดแล้วแจ้งเตือนให้เปิดเองได้
 *
 * - วิดเจ็ต "สุขสันต์วันเกิด" หน้าฟีดยังแสดงวัน/เดือน (ไม่มีปี) — ไม่ขึ้นกับ show_birth_date แล้ว (admin.service getTodaysBirthdays)
 * - แจ้งเตือนเฉพาะคนที่เคยเปิดไว้อย่างน้อย 1 ช่อง (คนที่ปิดอยู่แล้วไม่มีอะไรเปลี่ยน)
 */

const AFFECTED = `SELECT id FROM ms_users WHERE show_email OR show_student_id OR show_birth_date`;

exports.up = (pgm) => {
  // แจ้งเตือนก่อน (ต้องรู้ว่าใครถูกปิด ก่อนอัปเดตค่า)
  pgm.sql(`
    INSERT INTO tr_notifications (user_id, type, title, message, link)
    SELECT a.id, 'system',
           'ซ่อนข้อมูลส่วนตัวของคุณแล้ว',
           'เพื่อความเป็นส่วนตัว ตอนนี้อีเมล รหัสนักศึกษา และวันเกิดของคุณ สมาชิกคนอื่นจะไม่เห็นในหน้าโปรไฟล์ (วิดเจ็ตอวยพรวันเกิดหน้าฟีดยังแสดงแค่วันและเดือน) ถ้าต้องการให้เห็นเหมือนเดิม เปิดได้ที่ โปรไฟล์ › แท็บความเป็นส่วนตัว',
           '/profile'
    FROM (${AFFECTED}) a
  `);
  pgm.sql(`
    UPDATE ms_users
    SET show_email = false, show_student_id = false, show_birth_date = false, updated_at = now()
    WHERE show_email OR show_student_id OR show_birth_date
  `);
};

// ย้อนแล้วจะเปิดเผยข้อมูลส่วนตัวกลับโดยเจ้าของไม่ได้ยินยอม และไม่รู้ค่าเดิมรายคน — down ไม่ทำอะไร
exports.down = () => {};
