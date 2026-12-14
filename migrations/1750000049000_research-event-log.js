/* eslint-disable camelcase */

/**
 * บันทึกเหตุการณ์เพื่อการวิจัย — "ใคร ทำอะไร กับใคร เมื่อไร" ทุกการกระทำ (ช่วงเก็บข้อมูล 15 ธ.ค. 2569 – 13 ม.ค. 2570)
 *
 *   ms_event_types   ประเภทเหตุการณ์ 13 แบบ (has_recipient = มีผู้รับ, is_social_reward = รางวัลทางสังคม)
 *   tr_event_logs    ผู้กระทำ ผู้รับ ประเภท รหัสอ้างอิง เวลา — เขียนเพิ่มอย่างเดียว ไม่มีโค้ดไหน UPDATE/DELETE
 *                    ยกเลิกถูกใจ ลบความคิดเห็น ลบสติกเกอร์ภายหลัง ประวัติในตารางนี้ยังอยู่
 *   log_research_event()  trigger AFTER INSERT บนตารางต้นทางทุกตาราง — เขียนลง tr_event_logs เอง ไม่พึ่งโค้ดแอปทีละจุด
 *                    บันทึกพลาดแค่เตือน (WARNING) ไม่ทำให้การกระทำของผู้ใช้ล้ม
 *   "เข้าใช้ระบบ" (visit) บันทึกจากแอป ทุกครั้งที่เปิดระบบ (POST /api/events/visit นับซ้ำได้ทุก 30 นาที)
 *
 * ผู้รับ = คนที่ถูกกระทำ (เจ้าของโพสต์/ความคิดเห็น คนที่ถูกตอบ ผู้ได้ดาว ฯลฯ) — ทำกับตัวเองบันทึกผู้รับเป็นว่าง
 * ลบผู้ใช้ → actor_id/recipient_id เป็น NULL (ON DELETE SET NULL) เหตุการณ์ยังนับได้แต่ไม่ผูกกับคนนั้นอีก
 *
 * "ปลดล็อกคลังภาพ" นับจาก tr_generation_unlocks (migration 048) ไม่ใช่แต้ม unlock_generation
 * — ปลดล็อกได้ทุกรุ่นแต่ได้แต้มเฉพาะรุ่นตัวเอง นับจากแต้มจะตกหล่นการปลดล็อกรุ่นอื่น
 */

const TYPES = [
  ['visit', 'เข้าใช้ระบบ', false, false, 10],
  ['post', 'โพสต์', false, false, 20],
  ['comment', 'ความคิดเห็น', true, false, 30],
  ['like', 'ถูกใจ', true, false, 40],
  ['birthday_wish', 'อวยพรวันเกิด', true, false, 50],
  ['poll_vote', 'โหวตโพล', true, false, 60],
  ['hof_vote', 'ลงคะแนนศิษย์เก่าดีเด่น', true, false, 70],
  ['unlock_gallery', 'ปลดล็อกคลังภาพ', false, false, 80],
  ['give_star', 'ให้ดาว', true, true, 90],
  ['create_title', 'ตั้งฉายา', true, true, 100],
  ['agree_title', 'เห็นด้วยฉายา', true, true, 110],
  ['draw_sticker', 'สุ่มสติกเกอร์', false, true, 120],
  ['send_sticker', 'ส่งสติกเกอร์', true, true, 130],
];

const SOURCES = [
  ['tr_posts', ''],
  ['tr_polls', ''],
  ['tr_post_interactions', ''],
  ['tr_comment_reactions', ''],
  ['tr_point_transactions', `WHEN (NEW.reason = 'birthday_wish')`],
  ['tr_generation_unlocks', ''],
  ['tr_poll_votes', ''],
  ['tr_hof_votes', ''],
  ['tr_quote_stars', ''],
  ['tr_user_titles', ''],
  ['tr_title_votes', ''],
  ['tr_sticker_draws', ''],
  ['tr_quote_stickers', ''],
];

exports.up = (pgm) => {
  const values = TYPES.map(([code, label, rec, social, sort]) => `('${code}', '${label}', ${rec}, ${social}, ${sort})`).join(',\n      ');
  pgm.sql(`
    CREATE TABLE ms_event_types (
      code varchar(30) PRIMARY KEY,
      label varchar(60) NOT NULL,
      has_recipient boolean NOT NULL DEFAULT false,
      is_social_reward boolean NOT NULL DEFAULT false,
      sort_order integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TRIGGER ms_event_types_set_updated_at BEFORE UPDATE ON ms_event_types FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    INSERT INTO ms_event_types (code, label, has_recipient, is_social_reward, sort_order) VALUES
      ${values};

    CREATE TABLE tr_event_logs (
      id bigserial PRIMARY KEY,
      actor_id integer REFERENCES ms_users(id) ON DELETE SET NULL,
      recipient_id integer REFERENCES ms_users(id) ON DELETE SET NULL,
      event_type varchar(30) NOT NULL REFERENCES ms_event_types(code),
      reference_id varchar(60),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_tr_event_logs_created_at ON tr_event_logs (created_at);
    CREATE INDEX idx_tr_event_logs_actor ON tr_event_logs (actor_id, event_type, created_at);

    INSERT INTO ms_audit_actions (code, label) VALUES ('export_research_data', 'ส่งออกข้อมูลวิจัย (Excel)')
    ON CONFLICT (code) DO NOTHING;

    CREATE OR REPLACE FUNCTION log_research_event() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      v_type text;
      v_actor integer;
      v_recipient integer;
      v_ref text;
    BEGIN
      BEGIN
        CASE TG_TABLE_NAME
          WHEN 'tr_posts' THEN
            v_type := 'post'; v_actor := COALESCE(NEW.requested_by, NEW.published_by); v_ref := 'post:' || NEW.id;
          WHEN 'tr_polls' THEN
            v_type := 'post'; v_actor := NEW.author_id; v_ref := 'poll:' || NEW.id;
          WHEN 'tr_post_interactions' THEN
            v_actor := NEW.user_id;
            IF NEW.type = 'comment' THEN
              v_type := 'comment'; v_ref := 'comment:' || NEW.id;
              v_recipient := COALESCE(
                NEW.reply_to_user_id,
                (SELECT COALESCE(p.requested_by, p.published_by) FROM tr_posts p WHERE p.id = NEW.post_id),
                (SELECT pl.author_id FROM tr_polls pl WHERE pl.id = NEW.poll_id));
            ELSIF NEW.type IN ('reaction', 'like') THEN
              v_type := 'like';
              v_ref := CASE WHEN NEW.post_id IS NOT NULL THEN 'post:' || NEW.post_id ELSE 'poll:' || NEW.poll_id END;
              v_recipient := COALESCE(
                (SELECT COALESCE(p.requested_by, p.published_by) FROM tr_posts p WHERE p.id = NEW.post_id),
                (SELECT pl.author_id FROM tr_polls pl WHERE pl.id = NEW.poll_id));
            ELSE
              RETURN NEW;
            END IF;
          WHEN 'tr_comment_reactions' THEN
            v_type := 'like'; v_actor := NEW.user_id; v_ref := 'comment:' || NEW.comment_id;
            v_recipient := (SELECT c.user_id FROM tr_post_interactions c WHERE c.id = NEW.comment_id);
          WHEN 'tr_point_transactions' THEN
            -- trigger ติดเฉพาะ reason = 'birthday_wish' — reference_id = "<ผู้รับ>:<วันที่>"
            v_actor := NEW.user_id;
            v_type := 'birthday_wish'; v_ref := 'birthday:' || NEW.reference_id;
            IF split_part(NEW.reference_id, ':', 1) ~ '^[0-9]+$' THEN
              v_recipient := split_part(NEW.reference_id, ':', 1)::integer;
            END IF;
          WHEN 'tr_generation_unlocks' THEN
            v_type := 'unlock_gallery'; v_actor := NEW.user_id; v_ref := 'generation:' || NEW.generation_id;
          WHEN 'tr_poll_votes' THEN
            v_type := 'poll_vote'; v_actor := NEW.user_id; v_ref := 'poll:' || NEW.poll_id;
            v_recipient := (SELECT pl.author_id FROM tr_polls pl WHERE pl.id = NEW.poll_id);
          WHEN 'tr_hof_votes' THEN
            v_type := 'hof_vote'; v_actor := NEW.voter_id; v_ref := 'candidate:' || NEW.candidate_id;
            v_recipient := (SELECT hc.user_id FROM tr_hof_candidates hc WHERE hc.id = NEW.candidate_id);
          WHEN 'tr_quote_stars' THEN
            v_type := 'give_star'; v_actor := NEW.giver_id; v_recipient := NEW.receiver_id; v_ref := 'star:' || NEW.id;
          WHEN 'tr_user_titles' THEN
            v_type := 'create_title'; v_actor := NEW.created_by; v_recipient := NEW.owner_id; v_ref := 'title:' || NEW.id;
          WHEN 'tr_title_votes' THEN
            v_type := 'agree_title'; v_actor := NEW.voter_id; v_ref := 'title:' || NEW.title_id;
            v_recipient := (SELECT t.owner_id FROM tr_user_titles t WHERE t.id = NEW.title_id);
          WHEN 'tr_sticker_draws' THEN
            v_type := 'draw_sticker'; v_actor := NEW.user_id; v_ref := 'sticker:' || NEW.sticker_id;
          WHEN 'tr_quote_stickers' THEN
            v_type := 'send_sticker'; v_actor := NEW.from_user_id; v_recipient := NEW.to_user_id; v_ref := 'sticker:' || NEW.sticker_id;
          ELSE
            RETURN NEW;
        END CASE;

        INSERT INTO tr_event_logs (actor_id, recipient_id, event_type, reference_id)
        VALUES (v_actor, NULLIF(v_recipient, v_actor), v_type, v_ref);
      EXCEPTION WHEN OTHERS THEN
        -- บันทึกเพื่อการวิจัยพลาด ต้องไม่ทำให้การกระทำจริงของผู้ใช้ล้ม
        RAISE WARNING 'log_research_event on %: %', TG_TABLE_NAME, SQLERRM;
      END;
      RETURN NEW;
    END $$;
  `);

  for (const [table, when] of SOURCES) {
    pgm.sql(`CREATE TRIGGER ${table}_research_event AFTER INSERT ON ${table} FOR EACH ROW ${when} EXECUTE FUNCTION log_research_event();`);
  }
};

exports.down = (pgm) => {
  for (const [table] of SOURCES) {
    pgm.sql(`DROP TRIGGER IF EXISTS ${table}_research_event ON ${table};`);
  }
  pgm.sql(`
    DROP FUNCTION IF EXISTS log_research_event();
    DROP TABLE tr_event_logs;
    DROP TABLE ms_event_types;
    DELETE FROM tr_audit_logs WHERE action = 'export_research_data';
    DELETE FROM ms_audit_actions WHERE code = 'export_research_data';
  `);
};
