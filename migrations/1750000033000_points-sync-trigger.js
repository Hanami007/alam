/* eslint-disable camelcase */

/**
 * สร้าง trigger trg_sync_total_points ที่โค้ดใช้อยู่แต่ไม่เคยมี migration สร้าง
 *
 * ปัญหา: feed/gallery/hof service เลิก UPDATE แต้มเองแล้ว โดยถือว่า trigger นี้คำนวณ
 * ms_users.total_points / lifetime_points จาก tr_point_transactions ให้อัตโนมัติ แต่ทั้ง repo มีแค่
 * function sync_user_total_points() (migration 030/032) — ไม่มี CREATE TRIGGER ที่ผูก function กับตาราง
 * (น่าจะเคยสร้างมือในฐานข้อมูลเครื่องใดเครื่องหนึ่ง) DB ที่สร้างจาก migration จึง "แต้มไม่ขยับเลย"
 * เช่น แสดงความคิดเห็นได้ +1 ในประวัติแต้ม แต่แต้มคงเหลือเท่าเดิม (พบตอนทดสอบระบบ 3 ธ.ค. 2569)
 *
 * ก่อนเปิด trigger ต้องปรับยอดก่อน: บางคนมีแต้มคงเหลือที่ไม่มีรายการรองรับ (แต้มจากระบบเดิมก่อนบันทึก
 * รายการแต้ม) trigger คำนวณใหม่จากผลรวมรายการทุกครั้งที่มีรายการใหม่ ถ้าไม่ปรับก่อน แต้มส่วนนั้นจะหาย
 * ทันทีที่ผู้ใช้ได้แต้มครั้งถัดไป → บันทึกส่วนต่างเป็นรายการ legacy_balance ให้ยอดคงเหลือเท่าเดิมทุกคน
 *
 * DB ที่มี trigger นี้อยู่แล้ว (สร้างมือ): ยอดตรงอยู่แล้ว จึงไม่มีรายการปรับยอด แค่สร้าง trigger ใหม่ทับ
 */

exports.up = (pgm) => {
  // 1. ปรับยอด: ส่วนต่างระหว่างแต้มคงเหลือกับผลรวมรายการ (ไม่ขึ้นต้น shop_ จึงนับเป็นแต้มสะสมด้วย)
  pgm.sql(`
    INSERT INTO tr_point_transactions (user_id, points, reason)
    SELECT u.id, u.total_points - COALESCE(t.sum_points, 0), 'legacy_balance'
    FROM ms_users u
    LEFT JOIN (
      SELECT user_id, SUM(points) AS sum_points FROM tr_point_transactions GROUP BY user_id
    ) t ON t.user_id = u.id
    WHERE u.total_points <> COALESCE(t.sum_points, 0);
  `);

  // 2. ผูก function เข้ากับตาราง (function มีอยู่แล้วจาก migration 032)
  pgm.sql(`
    DROP TRIGGER IF EXISTS trg_sync_total_points ON tr_point_transactions;
    CREATE TRIGGER trg_sync_total_points
      AFTER INSERT OR UPDATE OR DELETE ON tr_point_transactions
      FOR EACH ROW EXECUTE FUNCTION sync_user_total_points();
  `);

  // 3. คำนวณใหม่ทุกคนหนึ่งรอบด้วยสูตรเดียวกับ trigger ให้ทุกแถวตรงกันตั้งแต่ตอนนี้
  pgm.sql(`
    UPDATE ms_users u SET
      total_points = COALESCE((SELECT SUM(points) FROM tr_point_transactions t WHERE t.user_id = u.id), 0),
      lifetime_points = COALESCE((SELECT SUM(points) FROM tr_point_transactions t
                                  WHERE t.user_id = u.id AND t.reason NOT LIKE 'shop\\_%'), 0);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`DROP TRIGGER IF EXISTS trg_sync_total_points ON tr_point_transactions;`);
  // ไม่มี trigger แล้ว ลบรายการปรับยอดได้โดยยอดคงเหลือไม่เปลี่ยน (lifetime_points ไม่ถูกคำนวณกลับ)
  pgm.sql(`DELETE FROM tr_point_transactions WHERE reason = 'legacy_balance';`);
};
