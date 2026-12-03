/* eslint-disable camelcase */

/**
 * เก็บเวลาให้ครบทุกตาราง
 *
 *   ทุกตาราง ms_ : created_at + updated_at (updated_at อัปเดตเองด้วย trigger set_updated_at() ตัวเดียวกับ ms_users)
 *                  ยกเว้น ms_generation_leaders ใช้ appointed_at เป็นเวลาสร้าง (เปลี่ยนหัวหน้า = ลบแถวแล้วเพิ่มใหม่)
 *   ตาราง tr_ ที่ยังไม่มีเวลาสร้าง: tr_polls, tr_hof_candidates, tr_user_verifications (เวลายื่นคำขอ แยกจาก decided_at)
 *   เวลาของเหตุการณ์ที่ขาด: tr_notifications.read_at, tr_user_stickers.last_obtained_at
 *
 * แถวเดิมเติมเวลาจากข้อมูลที่ใกล้เคียงที่สุด (เช่น โพลใช้เวลาโพสต์) ถ้าไม่มีจะเป็นเวลาที่รัน migration
 */

const MASTERS = [
  'ms_audit_actions', 'ms_banned_keywords', 'ms_career_types', 'ms_countries', 'ms_generation_unlock_questions',
  'ms_generations', 'ms_hof_campaigns', 'ms_locations', 'ms_notification_types', 'ms_point_reasons',
  'ms_post_categories', 'ms_report_reasons', 'ms_sticker_rarities', 'ms_stickers', 'ms_wall_fortunes',
];

exports.up = (pgm) => {
  for (const t of MASTERS) {
    pgm.sql(`
      ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
      ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
      DROP TRIGGER IF EXISTS ${t}_set_updated_at ON ${t};
      CREATE TRIGGER ${t}_set_updated_at BEFORE UPDATE ON ${t} FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    `);
  }
  pgm.sql(`
    -- เวลาสร้างเดิมของคำถามปลดล็อก = เวลาแก้ล่าสุด (ไม่มีข้อมูลที่เก่ากว่านี้)
    UPDATE ms_generation_unlock_questions SET created_at = updated_at;
    UPDATE ms_hof_campaigns SET updated_at = GREATEST(created_at, COALESCE(finalized_at, created_at));
    UPDATE ms_stickers SET updated_at = created_at;
    UPDATE ms_banned_keywords SET updated_at = created_at;
    UPDATE ms_wall_fortunes SET updated_at = created_at;

    ALTER TABLE sys_settings ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
    UPDATE sys_settings SET created_at = updated_at;
    CREATE TRIGGER sys_settings_set_updated_at BEFORE UPDATE ON sys_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    ALTER TABLE tr_polls ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
    UPDATE tr_polls pl SET created_at = p.created_at FROM tr_posts p WHERE p.id = pl.post_id;

    ALTER TABLE tr_hof_candidates ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
    UPDATE tr_hof_candidates hc SET created_at = c.created_at FROM ms_hof_campaigns c WHERE c.id = hc.campaign_id;

    -- เวลายื่นคำขอยืนยันตัวตน (decided_at = เวลาที่มีคนตัดสิน)
    ALTER TABLE tr_user_verifications ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
    UPDATE tr_user_verifications v SET created_at = LEAST(u.created_at, COALESCE(v.decided_at, u.created_at))
      FROM ms_users u WHERE u.id = v.user_id;

    ALTER TABLE tr_notifications ADD COLUMN read_at timestamptz;

    ALTER TABLE tr_user_stickers ADD COLUMN last_obtained_at timestamptz NOT NULL DEFAULT now();
    UPDATE tr_user_stickers us SET last_obtained_at = COALESCE(
      (SELECT MAX(d.created_at) FROM tr_sticker_draws d WHERE d.user_id = us.user_id AND d.sticker_id = us.sticker_id),
      us.first_obtained_at);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    ALTER TABLE tr_user_stickers DROP COLUMN last_obtained_at;
    ALTER TABLE tr_notifications DROP COLUMN read_at;
    ALTER TABLE tr_user_verifications DROP COLUMN created_at;
    ALTER TABLE tr_hof_candidates DROP COLUMN created_at;
    ALTER TABLE tr_polls DROP COLUMN created_at;
    DROP TRIGGER sys_settings_set_updated_at ON sys_settings;
    ALTER TABLE sys_settings DROP COLUMN created_at;
  `);
  for (const t of MASTERS) {
    pgm.sql(`DROP TRIGGER IF EXISTS ${t}_set_updated_at ON ${t};`);
    // คอลัมน์ที่มีอยู่ก่อน migration นี้ ไม่ลบ
    if (!['ms_banned_keywords', 'ms_hof_campaigns', 'ms_stickers', 'ms_wall_fortunes'].includes(t)) {
      pgm.sql(`ALTER TABLE ${t} DROP COLUMN IF EXISTS created_at;`);
    }
    if (t !== 'ms_generation_unlock_questions') pgm.sql(`ALTER TABLE ${t} DROP COLUMN IF EXISTS updated_at;`);
  }
};
