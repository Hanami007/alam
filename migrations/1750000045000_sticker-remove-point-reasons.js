/* eslint-disable camelcase */

/**
 * รหัสแต้มของฟีเจอร์ "เจ้าของคำคมลบสติกเกอร์ที่เพื่อนแปะ" (branch feat/points-shop-game-ui)
 *
 * ตั้งแต่ migration 036 tr_point_transactions.reason มี FK ไป ms_point_reasons — reason ใหม่ต้องมีแถวใน
 * ตาราง master ก่อน ไม่งั้น INSERT ล้มทั้ง transaction (ลบสติกเกอร์ไม่ได้ ตอบ 500)
 * ทั้งสองรายการเป็นรายการในร้านค้า → counts_toward_lifetime = false (ไม่เพิ่ม/ลดแต้มสะสมตลอดกาล)
 */

exports.up = (pgm) => {
  pgm.sql(`
    INSERT INTO ms_point_reasons (code, label, default_points, counts_toward_lifetime) VALUES
      ('shop_sticker_remove', 'ลบสติกเกอร์ที่เพื่อนแปะบนคำคม', -5, false),
      ('shop_sticker_remove_refund', 'สติกเกอร์ที่แปะถูกเจ้าของคำคมลบ คืนแต้ม', 1, false)
    ON CONFLICT (code) DO UPDATE
      SET label = EXCLUDED.label,
          default_points = EXCLUDED.default_points,
          counts_toward_lifetime = EXCLUDED.counts_toward_lifetime
  `);
};

exports.down = (pgm) => {
  // ลบได้เฉพาะเมื่อยังไม่มีรายการแต้มอ้างถึง (FK กันไว้ — ถ้ามีแล้ว down จะล้ม ซึ่งถูกต้อง ไม่ควรทิ้งประวัติแต้ม)
  pgm.sql(`DELETE FROM ms_point_reasons WHERE code IN ('shop_sticker_remove', 'shop_sticker_remove_refund')`);
};
