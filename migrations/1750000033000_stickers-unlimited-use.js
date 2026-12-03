/* eslint-disable camelcase */

/**
 * สติกเกอร์ใช้ได้ไม่จำกัด (เดิมใช้ 1 ครั้งหัก 1 ชิ้น)
 * - ได้สติกเกอร์มาแล้วเป็นของเจ้าตัวถาวร → ไม่ต้องนับจำนวนชิ้นเหลือ (ลบ tr_user_stickers.quantity)
 *   total_obtained ยังเก็บว่าสุ่มได้กี่ครั้ง (ได้ซ้ำยังคืน 1 แต้มเหมือนเดิม)
 * - คอมเมนต์ในฟีดด้วยสติกเกอร์ได้ไม่จำกัด
 * - แปะบนคำคม: สติกเกอร์แต่ละแบบแปะได้ที่คำคมของเพื่อนคนเดียว → UNIQUE (from_user_id, sticker_id)
 */

exports.up = (pgm) => {
  // กันข้อมูลเดิมชนกติกาใหม่: เก็บการแปะครั้งแรกของแต่ละ (ผู้แปะ, สติกเกอร์)
  pgm.sql(`
    DELETE FROM tr_quote_stickers a
    USING tr_quote_stickers b
    WHERE a.from_user_id = b.from_user_id AND a.sticker_id = b.sticker_id AND a.id > b.id
  `);
  pgm.addConstraint('tr_quote_stickers', 'tr_quote_stickers_one_per_sticker_uq', {
    unique: ['from_user_id', 'sticker_id'],
  });

  pgm.dropConstraint('tr_user_stickers', 'chk_tr_user_stickers_qty', { ifExists: true });
  pgm.dropColumns('tr_user_stickers', ['quantity']);
  pgm.addConstraint('tr_user_stickers', 'chk_tr_user_stickers_obtained', 'CHECK (total_obtained >= 1)');
};

exports.down = (pgm) => {
  pgm.dropConstraint('tr_user_stickers', 'chk_tr_user_stickers_obtained', { ifExists: true });
  pgm.addColumns('tr_user_stickers', { quantity: { type: 'integer', notNull: true, default: 1 } });
  pgm.addConstraint('tr_user_stickers', 'chk_tr_user_stickers_qty', 'CHECK (quantity >= 0 AND total_obtained >= quantity)');
  pgm.dropConstraint('tr_quote_stickers', 'tr_quote_stickers_one_per_sticker_uq', { ifExists: true });
};
