/* eslint-disable camelcase */

/**
 * สมุดแต้ม (tr_point_transactions) เป็นแหล่งข้อมูลเดียวจริงๆ + เวลาที่ต้องมีเสมอ
 *
 * 1) reference_id รูปแบบเดียว: ตัวเลข id ของสิ่งที่อ้าง (ข้อมูลตัวอย่างเคยเขียน post:/poll:/campaign:)
 *    - hof_vote อ้าง id ผู้เข้าชิง (ตามที่แอปบันทึก) — แถว campaign:N แปลงเป็นผู้เข้าชิงที่คนนั้นโหวตในรอบนั้น
 *    - unlock_generation เก็บ id รุ่นแทนชื่อรุ่น — เปลี่ยนชื่อรุ่นแล้วสิทธิ์ดู/แท็กรูปไม่หาย
 * 2) กันแต้มคอมเมนต์แรกซ้ำที่ DB (เดิมเช็คในโค้ดอย่างเดียว ส่งพร้อมกันได้ 2 แต้ม)
 * 3) ตัดคอลัมน์แต้มที่ซ้ำกับสมุดแต้มและไม่ตรงกันแล้ว: tr_post_interactions.points_earned, tr_poll_votes.points_awarded
 * 4) คอลัมน์เวลาที่ยังยอมให้ว่าง → NOT NULL
 */

const ONCE_REASONS = `('unlock_generation', 'birthday_wish', 'comment_post', 'comment_poll')`;

exports.up = (pgm) => {
  pgm.sql(`
    -- 1) reference_id
    UPDATE tr_point_transactions SET reference_id = substring(reference_id FROM '^(?:post|poll):(\\d+)$')
    WHERE reference_id ~ '^(post|poll):\\d+$';
    UPDATE tr_point_transactions t SET reference_id = v.candidate_id::text
    FROM (
      SELECT DISTINCT ON (voter_id, campaign_id) voter_id, campaign_id, candidate_id
      FROM tr_hof_votes ORDER BY voter_id, campaign_id, id
    ) v
    WHERE t.reason = 'hof_vote' AND t.reference_id ~ '^campaign:\\d+$'
      AND v.voter_id = t.user_id AND v.campaign_id = substring(t.reference_id FROM '^campaign:(\\d+)$')::int;
    UPDATE tr_point_transactions t SET reference_id = g.id::text
    FROM ms_generations g
    WHERE t.reason = 'unlock_generation' AND t.reference_id = g.label;

    -- 2) แต้มครั้งเดียว: ปลดล็อกรุ่น, อวยพรวันเกิด (เดิม) + คอมเมนต์แรกของแต่ละโพสต์/โพล
    DROP INDEX point_transactions_once_uq;
    CREATE UNIQUE INDEX point_transactions_once_uq ON tr_point_transactions (user_id, reason, reference_id)
      WHERE reason IN ${ONCE_REASONS};

    -- 3) คอลัมน์แต้มซ้ำ
    ALTER TABLE tr_post_interactions DROP COLUMN points_earned;
    ALTER TABLE tr_poll_votes DROP COLUMN points_awarded;

    -- 4) เวลาต้องมีเสมอ
    -- tr_poll_options.created_at มีเฉพาะบาง DB (ไม่ได้มาจาก migration) — DB ที่สร้างจาก migration ล้วนไม่มีคอลัมน์เวลาเลย
    ALTER TABLE tr_poll_options ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();
    UPDATE ms_banned_keywords SET created_at = COALESCE(updated_at, now()) WHERE created_at IS NULL;
    UPDATE ms_wall_fortunes SET created_at = COALESCE(updated_at, now()) WHERE created_at IS NULL;
    UPDATE tr_poll_options o SET created_at = COALESCE(p.created_at, now()) FROM tr_polls p WHERE p.id = o.poll_id AND o.created_at IS NULL;
    UPDATE ms_users SET updated_at = created_at WHERE updated_at IS NULL;
    ALTER TABLE ms_banned_keywords ALTER COLUMN created_at SET NOT NULL;
    ALTER TABLE ms_wall_fortunes ALTER COLUMN created_at SET NOT NULL;
    ALTER TABLE tr_poll_options ALTER COLUMN created_at SET NOT NULL;
    ALTER TABLE ms_users ALTER COLUMN updated_at SET NOT NULL;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    ALTER TABLE ms_users ALTER COLUMN updated_at DROP NOT NULL;
    ALTER TABLE tr_poll_options ALTER COLUMN created_at DROP NOT NULL;
    ALTER TABLE ms_wall_fortunes ALTER COLUMN created_at DROP NOT NULL;
    ALTER TABLE ms_banned_keywords ALTER COLUMN created_at DROP NOT NULL;

    ALTER TABLE tr_poll_votes ADD COLUMN points_awarded integer NOT NULL DEFAULT 0;
    ALTER TABLE tr_post_interactions ADD COLUMN points_earned integer DEFAULT 0;

    DROP INDEX point_transactions_once_uq;
    CREATE UNIQUE INDEX point_transactions_once_uq ON tr_point_transactions (user_id, reason, reference_id)
      WHERE reason IN ('unlock_generation', 'birthday_wish');

    UPDATE tr_point_transactions t SET reference_id = g.label
    FROM ms_generations g
    WHERE t.reason = 'unlock_generation' AND t.reference_id = g.id::text;
  `);
};
