/* eslint-disable camelcase */

/**
 * สติกเกอร์กลับเป็น "ใช้แล้วหมด" และได้ซ้ำเก็บซ้อนเป็นจำนวนชิ้น (ตัดสินใจโดยผู้ใช้ 15 ธ.ค. 2569 — ย้อนกติกา migration 035)
 * - tr_user_stickers.quantity = ชิ้นที่เหลือใช้ได้ · total_obtained = สุ่มได้กี่ครั้งทั้งหมด
 *   ใช้จนเหลือ 0 แถวยังอยู่ = ยังนับว่าสะสมแล้วในอัลบั้ม (เลือกไปใช้ไม่ได้จนกว่าจะสุ่มได้อีก)
 * - ของเดิม: ได้ชิ้นเท่าจำนวนครั้งที่เคยสุ่มได้ (quantity = total_obtained) ไม่หักที่ใช้ไปตอนยังใช้ได้ไม่จำกัด
 * - คอมเมนต์ในฟีด/แปะในหนังสือรุ่น ใช้ 1 ชิ้นต่อครั้ง
 * - แปะได้ตามจำนวนชิ้น แบบเดียวกันให้เพื่อนคนเดิมซ้ำได้ → ยกเลิก UNIQUE (from_user_id, sticker_id)
 * - ได้ซ้ำยังคืน 1 แต้มเหมือนเดิม (อยู่ในโค้ด shop.service)
 */

exports.up = (pgm) => {
  pgm.addColumns('tr_user_stickers', { quantity: { type: 'integer', notNull: true, default: 0 } });
  pgm.sql(`UPDATE tr_user_stickers SET quantity = total_obtained`);
  pgm.addConstraint('tr_user_stickers', 'chk_tr_user_stickers_qty', 'CHECK (quantity >= 0 AND quantity <= total_obtained)');

  pgm.dropConstraint('tr_quote_stickers', 'tr_quote_stickers_one_per_sticker_uq');
  // UNIQUE เดิมเป็น index ของ from_user_id ไปในตัว (ใช้ตอนลบบัญชีคนแปะ — FK ON DELETE CASCADE) จึงทำ index แทน
  pgm.createIndex('tr_quote_stickers', 'from_user_id', { name: 'tr_quote_stickers_from_user_id_index' });
};

exports.down = (pgm) => {
  pgm.dropIndex('tr_quote_stickers', 'from_user_id', { name: 'tr_quote_stickers_from_user_id_index' });
  // กลับไปกติกาแบบละ 1 คน: เก็บการแปะครั้งแรกของแต่ละ (คนแปะ, สติกเกอร์) แบบเดียวกับ migration 035 — ที่แปะซ้ำจะหายไป
  pgm.sql(`
    DELETE FROM tr_quote_stickers a
    USING tr_quote_stickers b
    WHERE a.from_user_id = b.from_user_id AND a.sticker_id = b.sticker_id AND a.id > b.id
  `);
  pgm.addConstraint('tr_quote_stickers', 'tr_quote_stickers_one_per_sticker_uq', { unique: ['from_user_id', 'sticker_id'] });

  pgm.dropConstraint('tr_user_stickers', 'chk_tr_user_stickers_qty');
  pgm.dropColumns('tr_user_stickers', ['quantity']);
};
