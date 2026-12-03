/* eslint-disable camelcase */

/**
 * สมุดแต้ม (tr_point_transactions) เป็นแหล่งข้อมูลเดียวจริงๆ + เวลาที่ต้องมีเสมอ
 *
 * 0) trigger trg_sync_total_points — เดิมมีเฉพาะบาง DB (ไม่มี migration ไหนสร้าง) DB ที่สร้างจาก migration ล้วน
 *    แต้มลงสมุดแต่ ms_users.total_points / lifetime_points ไม่ขยับเลย → สร้างให้ทุก DB แล้วคำนวณยอดใหม่ครั้งเดียว
 * 1) reference_id เป็น id ของสิ่งที่อ้าง (ข้อมูลตัวอย่างเคยเขียน post:/poll:/campaign:)
 *    - hof_vote อ้าง id ผู้เข้าชิง (ตามที่แอปบันทึก) — แถว campaign:N แปลงเป็นผู้เข้าชิงที่คนนั้นโหวตในรอบนั้น
 *    - unlock_generation เก็บ id รุ่นแทนชื่อรุ่น
 *    - birthday_wish คงรูปแบบ "id ผู้รับ:วันที่" (หนึ่งคนต่อวัน)
 * 2) กันแต้มคอมเมนต์แรกซ้ำที่ DB (เดิมเช็คในโค้ดอย่างเดียว ส่งพร้อมกันได้ 2 แต้ม)
 *    โค้ดเก่า (ส.ค.–พ.ย. 2569) ให้แต้มทุกคอมเมนต์ → รวมแถวซ้ำเป็นแถวแรกก่อนสร้าง unique index (ยอดแต้มไม่เปลี่ยน)
 * 3) ตัดคอลัมน์แต้มที่ซ้ำกับสมุดแต้มและไม่ตรงกันแล้ว: tr_post_interactions.points_earned, tr_poll_votes.points_awarded
 * 4) คอลัมน์เวลาที่ยังยอมให้ว่าง → NOT NULL (+ default now())
 */

const ONCE_REASONS = `('unlock_generation', 'birthday_wish', 'comment_post', 'comment_poll')`;

const RECOMPUTE_TOTALS = `
    UPDATE ms_users u SET total_points = s.total, lifetime_points = s.lifetime
    FROM (
      SELECT u2.id,
             COALESCE((SELECT SUM(t.points) FROM tr_point_transactions t WHERE t.user_id = u2.id), 0) AS total,
             COALESCE((SELECT SUM(t.points) FROM tr_point_transactions t
                       JOIN ms_point_reasons r ON r.code = t.reason
                       WHERE t.user_id = u2.id AND r.counts_toward_lifetime), 0) AS lifetime
      FROM ms_users u2
    ) s
    WHERE u.id = s.id AND (u.total_points IS DISTINCT FROM s.total OR u.lifetime_points IS DISTINCT FROM s.lifetime);`;

exports.up = (pgm) => {
  pgm.sql(`
    -- 0) trigger ซิงก์แต้ม (function สร้างไว้แล้วใน 030/032/034)
    DROP TRIGGER IF EXISTS trg_sync_total_points ON tr_point_transactions;
    CREATE TRIGGER trg_sync_total_points AFTER INSERT OR DELETE OR UPDATE ON tr_point_transactions
      FOR EACH ROW EXECUTE FUNCTION sync_user_total_points();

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

    -- 2) แต้มครั้งเดียว: รวมแถวซ้ำของคอมเมนต์เป็นแถวแรก (คงยอดเดิม) แล้วค่อยสร้าง unique index
    UPDATE tr_point_transactions k SET points = d.total
    FROM (
      SELECT min(id) AS keep_id, sum(points) AS total FROM tr_point_transactions
      WHERE reason IN ('comment_post', 'comment_poll')
      GROUP BY user_id, reason, reference_id HAVING count(*) > 1
    ) d
    WHERE k.id = d.keep_id;
    DELETE FROM tr_point_transactions t USING tr_point_transactions k
    WHERE t.reason IN ('comment_post', 'comment_poll')
      AND k.user_id = t.user_id AND k.reason = t.reason AND k.reference_id = t.reference_id AND k.id < t.id;

    DROP INDEX point_transactions_once_uq;
    CREATE UNIQUE INDEX point_transactions_once_uq ON tr_point_transactions (user_id, reason, reference_id)
      WHERE reason IN ${ONCE_REASONS};

    -- 3) คอลัมน์แต้มซ้ำ
    ALTER TABLE tr_post_interactions DROP COLUMN points_earned;
    ALTER TABLE tr_poll_votes DROP COLUMN points_awarded;

    -- 4) เวลาต้องมีเสมอ
    -- tr_poll_options.created_at มีเฉพาะบาง DB — เพิ่มแบบไม่มี default ก่อน แถวเดิมจะได้เวลาของโพล (ไม่ใช่เวลารัน migration)
    ALTER TABLE tr_poll_options ADD COLUMN IF NOT EXISTS created_at timestamptz;
    UPDATE tr_poll_options o SET created_at = COALESCE(p.created_at, now()) FROM tr_polls p WHERE p.id = o.poll_id AND o.created_at IS NULL;
    UPDATE ms_banned_keywords SET created_at = COALESCE(updated_at, now()) WHERE created_at IS NULL;
    UPDATE ms_wall_fortunes SET created_at = COALESCE(updated_at, now()) WHERE created_at IS NULL;
    UPDATE ms_users SET updated_at = created_at WHERE updated_at IS NULL;
    ALTER TABLE tr_poll_options ALTER COLUMN created_at SET DEFAULT now(), ALTER COLUMN created_at SET NOT NULL;
    ALTER TABLE ms_banned_keywords ALTER COLUMN created_at SET DEFAULT now(), ALTER COLUMN created_at SET NOT NULL;
    ALTER TABLE ms_wall_fortunes ALTER COLUMN created_at SET DEFAULT now(), ALTER COLUMN created_at SET NOT NULL;
    ALTER TABLE ms_users ALTER COLUMN updated_at SET DEFAULT now(), ALTER COLUMN updated_at SET NOT NULL;

    -- 0) ยอดแต้มให้ตรงสมุดแต้ม (DB ที่เคยไม่มี trigger ยอดค้างเป็น 0)
    ${RECOMPUTE_TOTALS}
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
    -- trigger ซิงก์แต้มคงไว้ (เป็นสิ่งที่ระบบต้องมีอยู่แล้ว)
  `);
};
