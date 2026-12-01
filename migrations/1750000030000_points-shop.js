/* eslint-disable camelcase */

/**
 * ละลายแต้ม — ใช้แต้มซื้อดาวให้คำคม / ฉายาจากเพื่อน / สุ่มสติกเกอร์
 * ตารางใหม่ใช้ชื่อตามมาตรฐานใหม่ของระบบ: ms_ = ข้อมูลหลัก, tr_ = รายการที่เกิดจากการใช้งาน
 *
 * แต้มแยก 2 ตัว (ทั้งคู่คำนวณจาก point_transactions ด้วย trigger เดิม):
 *   - users.total_points    = แต้มคงเหลือ (ใช้ซื้อของ ลดได้)
 *   - users.lifetime_points = แต้มสะสมตลอดกาล (ใช้จัดอันดับ/เลเวล ไม่ลดเมื่อใช้แต้ม)
 *     = ผลรวมทุกรายการยกเว้นรายการของร้าน (reason ขึ้นต้น shop_) — ยกเลิกถูกใจ (-1) ยังหักตามจริง
 *   แต้มที่ได้จากร้าน เช่น คำคมได้ดาว (star_received) ไม่ขึ้นต้น shop_ จึงนับเป็นแต้มสะสมด้วย
 *
 * การไหลของข้อมูล (ทุกการซื้อ = 1 transaction: ล็อกแถว users → ตรวจแต้ม → บันทึกของ → บันทึกแต้ม):
 *   ดาว     tr_quote_stars (+ point_transactions: shop_star -2 ผู้ให้, star_received +1 เจ้าของคำคม) — กดให้ดาวอย่างเดียว
 *   ฉายา    tr_user_titles ← tr_title_votes (shop_title_create -3, shop_title_agree -1, shop_title_remove -มูลค่า)
 *   สติกเกอร์ ms_stickers → tr_sticker_draws → tr_user_stickers (คลัง) → ใช้ที่ tr_quote_stickers / post_interactions.sticker_id
 */

exports.up = (pgm) => {
  // ── แต้มสะสมตลอดกาล ──────────────────────────────────────────────
  pgm.addColumns('users', { lifetime_points: { type: 'integer', notNull: true, default: 0 } });
  pgm.sql(`
    CREATE OR REPLACE FUNCTION sync_user_total_points() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE target_id integer;
    BEGIN
      target_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;
      UPDATE users SET
        total_points = COALESCE((SELECT SUM(points) FROM point_transactions WHERE user_id = target_id), 0),
        lifetime_points = COALESCE((SELECT SUM(points) FROM point_transactions
                                    WHERE user_id = target_id AND reason NOT LIKE 'shop\\_%'), 0)
      WHERE id = target_id;
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END;
    $$;
  `);
  pgm.sql(`
    UPDATE users u SET lifetime_points = COALESCE((
      SELECT SUM(points) FROM point_transactions t WHERE t.user_id = u.id AND t.reason NOT LIKE 'shop\\_%'
    ), 0)
  `);
  pgm.createIndex('users', 'lifetime_points');

  // ── สติกเกอร์ (ข้อมูลหลัก — แอดมินจัดการ) ───────────────────────────
  pgm.createTable('ms_stickers', {
    id: 'id',
    name: { type: 'varchar(50)', notNull: true },
    // รูปที่แอดมินอัปโหลด (data/uploads/stickers) หรืออีโมจิชั่วคราว อย่างน้อยต้องมีอย่างใดอย่างหนึ่ง
    image_url: { type: 'varchar(255)' },
    emoji: { type: 'varchar(16)' },
    rarity: { type: 'varchar(10)', notNull: true },
    is_active: { type: 'boolean', notNull: true, default: true },
    created_by: { type: 'integer', references: 'users', onDelete: 'SET NULL' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('ms_stickers', 'chk_ms_stickers_rarity', "CHECK (rarity IN ('common', 'rare', 'legendary'))");
  pgm.addConstraint('ms_stickers', 'chk_ms_stickers_visual', 'CHECK (image_url IS NOT NULL OR emoji IS NOT NULL)');
  pgm.sql(`
    INSERT INTO ms_stickers (name, emoji, rarity) VALUES
      ('กาแฟคณะ', '☕', 'common'), ('ติวคืนสอบ', '📚', 'common'), ('โค้ดไม่มีบั๊ก', '🐞', 'common'),
      ('ข้าวโรงอาหาร', '🍛', 'common'), ('หมวกรับปริญญา', '🎓', 'rare'), ('ดอกไม้แม่โจ้', '🌼', 'rare'),
      ('แชมป์กีฬาคณะ', '🏆', 'rare'), ('โปรเจกต์จบผ่าน', '🚀', 'legendary'), ('ดาวประจำรุ่น', '🌟', 'legendary')
  `);

  // ── ประวัติการสุ่ม (ใช้อ้างอิงในรายการแต้ม และตรวจสอบอัตราออกย้อนหลังได้) ──
  pgm.createTable('tr_sticker_draws', {
    id: 'id',
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    sticker_id: { type: 'integer', notNull: true, references: 'ms_stickers', onDelete: 'RESTRICT' },
    is_duplicate: { type: 'boolean', notNull: true, default: false },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('tr_sticker_draws', 'user_id');

  // ── คลังสติกเกอร์ของแต่ละคน ──────────────────────────────────────
  // quantity = ชิ้นที่เหลือใช้ได้, total_obtained = เคยได้ทั้งหมด (อัลบั้มนับว่าสะสมแล้วแม้ใช้หมด)
  pgm.createTable('tr_user_stickers', {
    user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE', primaryKey: true },
    sticker_id: { type: 'integer', notNull: true, references: 'ms_stickers', onDelete: 'RESTRICT', primaryKey: true },
    quantity: { type: 'integer', notNull: true, default: 0 },
    total_obtained: { type: 'integer', notNull: true, default: 0 },
    first_obtained_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('tr_user_stickers', 'chk_tr_user_stickers_qty', 'CHECK (quantity >= 0 AND total_obtained >= quantity)');

  // ── สติกเกอร์ที่แปะบนคำคมของเพื่อน ───────────────────────────────
  pgm.createTable('tr_quote_stickers', {
    id: 'id',
    sticker_id: { type: 'integer', notNull: true, references: 'ms_stickers', onDelete: 'RESTRICT' },
    from_user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    to_user_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('tr_quote_stickers', 'chk_tr_quote_stickers_not_self', 'CHECK (from_user_id <> to_user_id)');
  pgm.createIndex('tr_quote_stickers', 'to_user_id');

  // ── สติกเกอร์ในความคิดเห็นหน้าฟีด ──────────────────────────────────
  pgm.addColumns('post_interactions', {
    sticker_id: { type: 'integer', references: 'ms_stickers', onDelete: 'RESTRICT' },
  });

  // ── ดาวให้คำคม (คำคม = users.bio ของหนังสือรุ่น) ─────────────────────
  pgm.createTable('tr_quote_stars', {
    id: 'id',
    giver_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    receiver_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    // วันตามเวลาไทย — คำคมเดียวกันให้ได้วันละ 1 ดวงต่อคน
    given_on: { type: 'date', notNull: true, default: pgm.func("(now() AT TIME ZONE 'Asia/Bangkok')::date") },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('tr_quote_stars', 'chk_tr_quote_stars_not_self', 'CHECK (giver_id <> receiver_id)');
  pgm.addConstraint('tr_quote_stars', 'tr_quote_stars_once_per_day_uq', { unique: ['giver_id', 'receiver_id', 'given_on'] });
  pgm.createIndex('tr_quote_stars', 'receiver_id');

  // ── ฉายาจากเพื่อน ────────────────────────────────────────────────
  pgm.createTable('tr_user_titles', {
    id: 'id',
    owner_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE' },
    created_by: { type: 'integer', references: 'users', onDelete: 'SET NULL' },
    label: { type: 'varchar(30)', notNull: true },
    status: { type: 'varchar(10)', notNull: true, default: 'pending' },
    is_featured: { type: 'boolean', notNull: true, default: false },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    activated_at: { type: 'timestamptz' },
    removed_at: { type: 'timestamptz' },
  });
  pgm.addConstraint('tr_user_titles', 'chk_tr_user_titles_status', "CHECK (status IN ('pending', 'active', 'removed'))");
  // ฉายาเดิมของคนเดียวกันตั้งซ้ำไม่ได้ — รวมฉายาที่เจ้าของจ่ายแต้มลบไปแล้วด้วย (กันตั้งกลับมาแกล้ง)
  pgm.createIndex('tr_user_titles', ['owner_id', { name: 'lower(label)', sort: 'ASC' }], {
    name: 'tr_user_titles_owner_label_uq',
    unique: true,
  });
  pgm.createIndex('tr_user_titles', 'owner_id', {
    name: 'tr_user_titles_one_featured_uq',
    unique: true,
    where: 'is_featured',
  });

  pgm.createTable('tr_title_votes', {
    title_id: { type: 'integer', notNull: true, references: 'tr_user_titles', onDelete: 'CASCADE', primaryKey: true },
    voter_id: { type: 'integer', notNull: true, references: 'users', onDelete: 'CASCADE', primaryKey: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
};

exports.down = (pgm) => {
  pgm.dropTable('tr_title_votes');
  pgm.dropTable('tr_user_titles');
  pgm.dropTable('tr_quote_stars');
  pgm.dropColumns('post_interactions', ['sticker_id']);
  pgm.dropTable('tr_quote_stickers');
  pgm.dropTable('tr_user_stickers');
  pgm.dropTable('tr_sticker_draws');
  pgm.dropTable('ms_stickers');
  pgm.sql(`
    CREATE OR REPLACE FUNCTION sync_user_total_points() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF TG_OP = 'DELETE' THEN
        UPDATE users SET total_points = COALESCE((SELECT SUM(points) FROM point_transactions WHERE user_id = OLD.user_id), 0)
        WHERE id = OLD.user_id;
        RETURN OLD;
      ELSE
        UPDATE users SET total_points = COALESCE((SELECT SUM(points) FROM point_transactions WHERE user_id = NEW.user_id), 0)
        WHERE id = NEW.user_id;
        RETURN NEW;
      END IF;
    END;
    $$;
  `);
  pgm.dropColumns('users', ['lifetime_points']);
};
