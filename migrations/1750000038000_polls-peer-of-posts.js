/* eslint-disable camelcase */

/**
 * แยกโพลออกจากโพสต์ — tr_polls กับ tr_posts เป็นตารางระดับเดียวกัน (ทั้งคู่ชี้มาจาก ms_users)
 *
 * เดิม: โพล = แถว tr_posts (post_type = 'poll') + tr_polls.post_id ชี้กลับ 1 ต่อ 1 (โพลเป็นสับเซตของโพสต์)
 * ตอนนี้: tr_polls มีคนสร้าง หมวด ปักหมุด ซ่อน เวลา ของตัวเอง · tr_posts ไม่มี post_type แล้ว
 *   tr_post_interactions / tr_post_images ชี้ได้ทั้งโพสต์และโพล (post_id หรือ poll_id อย่างใดอย่างหนึ่ง — DB บังคับ)
 *   แต้มครั้งแรกของคอมเมนต์/ถูกใจโพลใช้ reason *_poll กัน reference_id ชนกับโพสต์ id เดียวกัน
 *
 * ย้อนไม่ได้ — สำรอง DB ก่อนรัน (spec: docs/superpowers/specs/2026-12-03-polls-peer-of-posts-design.md)
 */

exports.up = (pgm) => {
  pgm.sql(`
    -- ── ค่าใน master ─────────────────────────────────────────────
    INSERT INTO ms_point_reasons (code, label, default_points, counts_toward_lifetime) VALUES
      ('comment_poll', 'แสดงความคิดเห็นในโพล', 1, true),
      ('like_poll', 'ถูกใจโพล', 1, true),
      ('unlike_poll', 'ยกเลิกถูกใจโพล', -1, true);
    INSERT INTO ms_audit_actions (code, label) VALUES
      ('pin_poll', 'ปักหมุดโพล'), ('unpin_poll', 'เลิกปักหมุดโพล'), ('delete_poll', 'ลบโพล');

    -- ── tr_polls: ข้อมูลของตัวเอง ─────────────────────────────────
    ALTER TABLE tr_polls
      ADD COLUMN author_id integer REFERENCES ms_users(id),
      ADD COLUMN category varchar(50) REFERENCES ms_post_categories(name) ON UPDATE CASCADE,
      ADD COLUMN description varchar(1000),
      ADD COLUMN pinned boolean NOT NULL DEFAULT false,
      ADD COLUMN is_hidden boolean NOT NULL DEFAULT false,
      ADD COLUMN edited_at timestamptz;

    -- หัวเรื่องที่การ์ดแสดง = title ของโพสต์ → question; คำถามเดิมที่ไม่ซ้ำ และเนื้อหาที่ไม่ซ้ำ → description
    UPDATE tr_polls pl SET
      author_id = COALESCE(p.requested_by, p.published_by,
                           (SELECT id FROM ms_users WHERE role = 'admin' ORDER BY id LIMIT 1)),
      category = p.category,
      pinned = p.pinned,
      is_hidden = p.is_hidden,
      edited_at = p.edited_at,
      created_at = COALESCE(p.published_at, p.created_at),
      question = p.title,
      -- คำถาม (≤100) + ขึ้นบรรทัด + เนื้อหา (≤1000) อาจยาวเกินคอลัมน์ — ตัดที่ 1000 ไม่ให้ migration ล้มบน DB ที่มีโพลยาว
      description = left(NULLIF(concat_ws(E'\\n',
        CASE WHEN pl.question <> p.title THEN pl.question END,
        CASE WHEN NULLIF(btrim(p.content), '') IS NOT NULL AND p.content <> p.title AND p.content <> pl.question
             THEN p.content END), ''), 1000)
    FROM tr_posts p WHERE p.id = pl.post_id;
    ALTER TABLE tr_polls ALTER COLUMN author_id SET NOT NULL;

    -- ── ของที่ผูกกับโพสต์ชนิดโพล → ผูกกับโพล ─────────────────────
    ALTER TABLE tr_post_interactions ALTER COLUMN post_id DROP NOT NULL,
      ADD COLUMN poll_id integer REFERENCES tr_polls(id) ON DELETE CASCADE;
    UPDATE tr_post_interactions i SET poll_id = pl.id, post_id = NULL FROM tr_polls pl WHERE i.post_id = pl.post_id;

    ALTER TABLE tr_post_images ALTER COLUMN post_id DROP NOT NULL,
      ADD COLUMN poll_id integer REFERENCES tr_polls(id) ON DELETE CASCADE;
    UPDATE tr_post_images i SET poll_id = pl.id, post_id = NULL FROM tr_polls pl WHERE i.post_id = pl.post_id;

    UPDATE tr_point_transactions t
    SET reason = replace(t.reason, '_post', '_poll'), reference_id = pl.id::text
    FROM tr_polls pl
    WHERE t.reason IN ('comment_post', 'like_post', 'unlike_post') AND t.reference_id = pl.post_id::text;

    ALTER TABLE tr_content_reports DROP CONSTRAINT chk_report_target_type;
    ALTER TABLE tr_content_reports ADD CONSTRAINT chk_report_target_type CHECK (target_type IN ('post', 'poll', 'comment'));
    UPDATE tr_content_reports r SET target_type = 'poll', target_id = pl.id
    FROM tr_polls pl WHERE r.target_type = 'post' AND r.target_id = pl.post_id;

    ALTER TABLE tr_audit_logs DROP CONSTRAINT chk_tr_audit_logs_target_type;
    ALTER TABLE tr_audit_logs ADD CONSTRAINT chk_tr_audit_logs_target_type
      CHECK (target_type IS NULL OR target_type IN ('user', 'post', 'poll', 'comment', 'campaign', 'sticker'));
    UPDATE tr_audit_logs a SET target_type = 'poll', target_id = pl.id,
      action = CASE a.action WHEN 'delete_post' THEN 'delete_poll' WHEN 'pin_post' THEN 'pin_poll'
                             WHEN 'unpin_post' THEN 'unpin_poll' ELSE a.action END
    FROM tr_polls pl WHERE a.target_type = 'post' AND a.target_id = pl.post_id;

    UPDATE tr_notifications n SET link = '/feed#poll-' || pl.id
    FROM tr_polls pl WHERE n.link = '/feed#post-' || pl.post_id;

    -- ── ตัดความเป็นสับเซต: โพลไม่ชี้โพสต์ แล้วลบแถวโพสต์ชนิดโพล ──
    CREATE TEMP TABLE _poll_posts ON COMMIT DROP AS SELECT post_id FROM tr_polls;
    ALTER TABLE tr_polls DROP COLUMN post_id;
    DELETE FROM tr_posts WHERE id IN (SELECT post_id FROM _poll_posts);
    ALTER TABLE tr_posts DROP CONSTRAINT IF EXISTS chk_posts_post_type; -- มีเฉพาะบาง DB (ไม่ได้มาจาก migration)
    ALTER TABLE tr_posts DROP COLUMN post_type;

    -- ── กติกาใหม่ ───────────────────────────────────────────────
    ALTER TABLE tr_post_interactions ADD CONSTRAINT chk_tr_post_interactions_target CHECK (num_nonnulls(post_id, poll_id) = 1);
    CREATE UNIQUE INDEX tr_post_interactions_one_poll_reaction_uq ON tr_post_interactions (poll_id, user_id) WHERE type = 'reaction';
    CREATE INDEX tr_post_interactions_poll_id_index ON tr_post_interactions (poll_id) WHERE poll_id IS NOT NULL;

    ALTER TABLE tr_post_images ADD CONSTRAINT chk_tr_post_images_target CHECK (num_nonnulls(post_id, poll_id) = 1);
    ALTER TABLE tr_post_images ADD CONSTRAINT tr_post_images_poll_order_uq UNIQUE (poll_id, sort_order);

    CREATE INDEX tr_polls_author_id_index ON tr_polls (author_id);
  `);
};

exports.down = () => {
  throw new Error('1750000038000_polls-peer-of-posts ย้อนไม่ได้ — กู้จากไฟล์สำรอง DB');
};
