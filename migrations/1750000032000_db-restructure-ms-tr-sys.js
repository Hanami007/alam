/* eslint-disable camelcase */

/**
 * ปรับโครงสร้างฐานข้อมูลตามรายงานตรวจ DB (1 ธ.ค. 2569) และมาตรฐานชื่อที่ตกลงไว้ (24 พ.ย. 2569)
 *
 * 1. แยก lookup_options (ตารางตัวเลือกรวมทุกหมวด) เป็นตาราง master ของแต่ละหมวด id เดิมคงไว้ทุกแถว
 *      ms_generations   ← category 'generation' (ข้อมูลใน extra กลายเป็นคอลัมน์จริง)
 *      ms_countries     ← ประเทศ (ไทย + country_code ของเมืองต่างประเทศ) มีพิกัดกลางประเทศ
 *      ms_locations     ← category 'province' (จังหวัดไทย + เมืองต่างประเทศ) ชี้ไป ms_countries
 *      ms_career_types  ← category 'career_type'
 *      (category 'emoji' ไม่มีโค้ดใช้แล้ว ลบทิ้งพร้อม post_interactions.emoji_option_id)
 *    FK จึงบังคับหมวดได้เอง — เดิมต้องใช้ trigger check_users_lookup_categories คอยตรวจ
 *
 * 2. ชื่อ FK ให้ตรงตารางปลายทาง
 *      generation_option_id → generation_id · hometown_province_id → hometown_location_id
 *      work_province_id → work_location_id · career_option_id → career_type_id
 *    และรวม users.province_option_id (ข้อมูลซ้ำกับ hometown ทุกแถว) เข้า hometown_location_id
 *
 * 3. ลบของที่ไม่ได้ใช้: ระบบคลังภาพเก่า (media_assets, photo_tags, photo_view_verifications —
 *    ไม่มีโค้ดเพิ่มข้อมูลแล้ว ใช้ NAS + nas_photo_tags แทน), users.citizen_id_hash,
 *    hof_campaigns.start_date/end_date (ซ้ำกับ period_* และว่างทุกแถว),
 *    สถานะโพสต์ pending_request/rejected ของระบบอนุมัติโพสต์ที่ตัดไปแล้ว
 *
 * 4. ให้ DB บังคับกติกาเอง: ผู้เข้าชิง HOF ซ้ำในรอบเดียวกันไม่ได้, FK หลักห้ามว่าง,
 *    ลบโพสต์ = โพลหายตาม, wall_fortunes สร้างใน migration (เดิมสร้างตอนแอปรัน)
 *
 * 5. เปลี่ยนชื่อตารางเป็นมาตรฐาน ms_ (ข้อมูลหลัก) / tr_ (รายการที่เกิดจากการใช้งาน) / sys_ (ระบบ)
 *    พร้อม sequence ของ id และ function ของ trigger ที่อ้างชื่อตารางไว้ในตัว
 */

const RENAMES = [
  // ข้อมูลหลัก
  ['users', 'ms_users'],
  ['hof_campaigns', 'ms_hof_campaigns'],
  ['banned_keywords', 'ms_banned_keywords'],
  ['wall_fortunes', 'ms_wall_fortunes'],
  ['generation_leaders', 'ms_generation_leaders'],
  ['generation_unlock_questions', 'ms_generation_unlock_questions'],
  // รายการที่เกิดจากการใช้งาน
  ['posts', 'tr_posts'],
  ['post_images', 'tr_post_images'],
  ['polls', 'tr_polls'],
  ['poll_options', 'tr_poll_options'],
  ['poll_votes', 'tr_poll_votes'],
  ['post_interactions', 'tr_post_interactions'],
  ['comment_reactions', 'tr_comment_reactions'],
  ['content_reports', 'tr_content_reports'],
  ['point_transactions', 'tr_point_transactions'],
  ['hof_candidates', 'tr_hof_candidates'],
  ['hof_votes', 'tr_hof_votes'],
  ['hof_results', 'tr_hof_results'],
  ['nas_photo_tags', 'tr_photo_tags'],
  ['user_verifications', 'tr_user_verifications'],
  ['notifications', 'tr_notifications'],
  ['audit_logs', 'tr_audit_logs'],
  // ระบบ
  ['sessions', 'sys_sessions'],
  ['login_attempts', 'sys_login_attempts'],
  ['system_settings', 'sys_settings'],
];

exports.up = (pgm) => {
  // ── 0. ตารางที่เดิมสร้างตอนแอปรัน ─────────────────────────────────
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS wall_fortunes (
      id SERIAL PRIMARY KEY,
      message TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now()
    )
  `);

  // ── 1. ตาราง master จาก lookup_options (id เดิม) ───────────────────
  pgm.sql(`
    CREATE TABLE ms_generations (
      id serial PRIMARY KEY,
      code varchar(50) NOT NULL UNIQUE,
      label varchar(100) NOT NULL,
      gen_number integer UNIQUE,
      entry_year_be integer,
      student_id_prefix varchar(4),
      year_start integer,
      year_end integer
    );
    INSERT INTO ms_generations (id, code, label, gen_number, entry_year_be, student_id_prefix, year_start, year_end)
    SELECT id, code, label, (extra->>'gen_number')::int, (extra->>'entry_year_be')::int,
           extra->>'prefix', (extra->>'year_start')::int, (extra->>'year_end')::int
    FROM lookup_options WHERE category = 'generation';
    SELECT setval(pg_get_serial_sequence('ms_generations', 'id'), GREATEST((SELECT MAX(id) FROM lookup_options), 1));

    CREATE TABLE ms_countries (
      id serial PRIMARY KEY,
      code varchar(8) NOT NULL UNIQUE,
      name varchar(100) NOT NULL,
      flag varchar(16),
      lat double precision,
      lng double precision
    );
    INSERT INTO ms_countries (code, name, flag, lat, lng) VALUES ('TH', 'ไทย', '🇹🇭', 13.7563, 100.5018);
    -- ประเทศของเมืองต่างประเทศ: ชื่อจาก label "เมือง, ประเทศ" · พิกัดกลาง = ค่าเฉลี่ยของเมืองในประเทศนั้น
    INSERT INTO ms_countries (code, name, flag, lat, lng)
    SELECT extra->>'country_code',
           MIN(COALESCE(NULLIF(split_part(label, ', ', 2), ''), 'ต่างประเทศอื่นๆ')),
           MIN(extra->>'flag'),
           AVG((extra->>'lat')::float), AVG((extra->>'lng')::float)
    FROM lookup_options
    WHERE category = 'province' AND COALESCE((extra->>'is_international')::boolean, false)
    GROUP BY extra->>'country_code';

    CREATE TABLE ms_locations (
      id serial PRIMARY KEY,
      code varchar(50) NOT NULL UNIQUE,
      label varchar(100) NOT NULL,
      country_id integer NOT NULL REFERENCES ms_countries(id),
      region varchar(50),
      is_metro boolean NOT NULL DEFAULT false,
      city varchar(100),
      lat double precision,
      lng double precision
    );
    INSERT INTO ms_locations (id, code, label, country_id, region, is_metro, city, lat, lng)
    SELECT lo.id, lo.code, lo.label,
           c.id,
           lo.extra->>'region',
           COALESCE((lo.extra->>'metro')::boolean, false),
           lo.extra->>'city',
           (lo.extra->>'lat')::float, (lo.extra->>'lng')::float
    FROM lookup_options lo
    JOIN ms_countries c ON c.code = CASE
      WHEN COALESCE((lo.extra->>'is_international')::boolean, false) THEN lo.extra->>'country_code'
      ELSE 'TH' END
    WHERE lo.category = 'province';
    SELECT setval(pg_get_serial_sequence('ms_locations', 'id'), GREATEST((SELECT MAX(id) FROM lookup_options), 1));
    CREATE INDEX ms_locations_country_id_index ON ms_locations (country_id);

    CREATE TABLE ms_career_types (
      id serial PRIMARY KEY,
      code varchar(50) NOT NULL UNIQUE,
      label varchar(100) NOT NULL
    );
    INSERT INTO ms_career_types (id, code, label)
    SELECT id, code, label FROM lookup_options WHERE category = 'career_type';
    SELECT setval(pg_get_serial_sequence('ms_career_types', 'id'), GREATEST((SELECT MAX(id) FROM lookup_options), 1));
  `);

  // ── 2. ชี้ FK ไปตาราง master ใหม่ + ตั้งชื่อคอลัมน์ให้ตรง ───────────
  pgm.sql(`
    DROP TRIGGER IF EXISTS users_check_lookup_categories ON users;
    DROP FUNCTION IF EXISTS check_users_lookup_categories();
    DROP TRIGGER IF EXISTS post_interactions_check_emoji_category ON post_interactions;
    DROP FUNCTION IF EXISTS check_post_interactions_emoji_category();

    -- users.province_option_id ซ้ำกับ hometown — รวมก่อนลบ
    UPDATE users SET hometown_province_id = COALESCE(hometown_province_id, province_option_id);
    ALTER TABLE users DROP COLUMN province_option_id;

    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_generation_option_id_fkey;
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_hometown_province_id_fkey;
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_work_province_id_fkey;
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_career_option_id_fkey;
    ALTER TABLE users RENAME COLUMN generation_option_id TO generation_id;
    ALTER TABLE users RENAME COLUMN hometown_province_id TO hometown_location_id;
    ALTER TABLE users RENAME COLUMN work_province_id TO work_location_id;
    ALTER TABLE users RENAME COLUMN career_option_id TO career_type_id;
    ALTER TABLE users ADD CONSTRAINT users_generation_id_fkey FOREIGN KEY (generation_id) REFERENCES ms_generations(id);
    ALTER TABLE users ADD CONSTRAINT users_hometown_location_id_fkey FOREIGN KEY (hometown_location_id) REFERENCES ms_locations(id);
    ALTER TABLE users ADD CONSTRAINT users_work_location_id_fkey FOREIGN KEY (work_location_id) REFERENCES ms_locations(id);
    ALTER TABLE users ADD CONSTRAINT users_career_type_id_fkey FOREIGN KEY (career_type_id) REFERENCES ms_career_types(id);
    ALTER INDEX IF EXISTS users_generation_option_id_index RENAME TO users_generation_id_index;
    ALTER INDEX IF EXISTS users_hometown_province_id_index RENAME TO users_hometown_location_id_index;
    ALTER INDEX IF EXISTS users_work_province_id_index RENAME TO users_work_location_id_index;
    ALTER INDEX IF EXISTS users_career_option_id_index RENAME TO users_career_type_id_index;

    ALTER TABLE generation_leaders DROP CONSTRAINT IF EXISTS generation_leaders_generation_option_id_fkey;
    ALTER TABLE generation_leaders RENAME COLUMN generation_option_id TO generation_id;
    ALTER TABLE generation_leaders ADD CONSTRAINT generation_leaders_generation_id_fkey
      FOREIGN KEY (generation_id) REFERENCES ms_generations(id) ON DELETE CASCADE;

    ALTER TABLE generation_unlock_questions DROP CONSTRAINT IF EXISTS generation_unlock_questions_generation_option_id_fkey;
    ALTER TABLE generation_unlock_questions RENAME COLUMN generation_option_id TO generation_id;
    ALTER TABLE generation_unlock_questions ADD CONSTRAINT generation_unlock_questions_generation_id_fkey
      FOREIGN KEY (generation_id) REFERENCES ms_generations(id) ON DELETE CASCADE;

    ALTER TABLE nas_photo_tags DROP CONSTRAINT IF EXISTS nas_photo_tags_generation_option_id_fkey;
    ALTER TABLE nas_photo_tags RENAME COLUMN generation_option_id TO generation_id;
    ALTER TABLE nas_photo_tags ADD CONSTRAINT nas_photo_tags_generation_id_fkey
      FOREIGN KEY (generation_id) REFERENCES ms_generations(id) ON DELETE SET NULL;

    ALTER TABLE post_interactions DROP COLUMN emoji_option_id;
  `);

  // ── 3. ลบของที่ไม่ได้ใช้ ───────────────────────────────────────────
  pgm.sql(`
    DROP TRIGGER IF EXISTS users_cleanup_media_assets ON users;
    DROP TRIGGER IF EXISTS posts_cleanup_media_assets ON posts;
    DROP FUNCTION IF EXISTS cleanup_media_assets_on_user_delete();
    DROP FUNCTION IF EXISTS cleanup_media_assets_on_post_delete();
    DROP TABLE IF EXISTS photo_view_verifications;
    DROP TABLE IF EXISTS photo_tags;
    DROP TABLE IF EXISTS media_assets;
    DROP FUNCTION IF EXISTS check_media_assets_generation_category();
    DROP FUNCTION IF EXISTS check_media_assets_owner();
    DROP TABLE lookup_options;

    ALTER TABLE users DROP COLUMN IF EXISTS citizen_id_hash;
    ALTER TABLE hof_campaigns DROP COLUMN IF EXISTS start_date;
    ALTER TABLE hof_campaigns DROP COLUMN IF EXISTS end_date;

    -- โพสต์ค้างจากระบบอนุมัติโพสต์ที่ตัดไปแล้ว (ไม่แสดงที่ไหน)
    DELETE FROM polls WHERE post_id IN (SELECT id FROM posts WHERE status <> 'published');
    DELETE FROM posts WHERE status <> 'published';
    ALTER TABLE posts DROP CONSTRAINT IF EXISTS chk_post_status;
    ALTER TABLE posts ADD CONSTRAINT chk_post_status CHECK (status = 'published');
  `);

  // ── 4. ให้ DB บังคับกติกาเอง ─────────────────────────────────────
  pgm.sql(`
    ALTER TABLE hof_candidates ADD CONSTRAINT hof_candidates_campaign_user_uq UNIQUE (campaign_id, user_id);
    ALTER TABLE hof_candidates ALTER COLUMN campaign_id SET NOT NULL, ALTER COLUMN user_id SET NOT NULL;
    ALTER TABLE hof_votes ALTER COLUMN campaign_id SET NOT NULL, ALTER COLUMN voter_id SET NOT NULL,
                          ALTER COLUMN candidate_id SET NOT NULL;
    ALTER TABLE poll_options ALTER COLUMN poll_id SET NOT NULL;
    ALTER TABLE poll_votes ALTER COLUMN poll_id SET NOT NULL, ALTER COLUMN option_id SET NOT NULL,
                           ALTER COLUMN user_id SET NOT NULL;
    ALTER TABLE polls ALTER COLUMN post_id SET NOT NULL;
    ALTER TABLE post_interactions ALTER COLUMN post_id SET NOT NULL, ALTER COLUMN user_id SET NOT NULL;
    UPDATE posts SET pinned = false WHERE pinned IS NULL;
    ALTER TABLE posts ALTER COLUMN pinned SET DEFAULT false, ALTER COLUMN pinned SET NOT NULL;
    ALTER TABLE hof_campaigns ADD COLUMN IF NOT EXISTS created_at timestamptz;
    UPDATE hof_campaigns SET created_at = now() WHERE created_at IS NULL;
    ALTER TABLE hof_campaigns ALTER COLUMN created_at SET DEFAULT now(), ALTER COLUMN created_at SET NOT NULL;

    ALTER TABLE polls DROP CONSTRAINT IF EXISTS polls_post_id_fkey;
    ALTER TABLE polls ADD CONSTRAINT polls_post_id_fkey FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE;

    -- ชื่อ FK ค้างจากชื่อคอลัมน์เดิม
    ALTER TABLE posts RENAME CONSTRAINT posts_admin_id_fkey TO posts_published_by_fkey;
    ALTER TABLE user_verifications RENAME CONSTRAINT user_verifications_admin_id_fkey TO user_verifications_verified_by_fkey;
  `);

  // ── 5. เปลี่ยนชื่อตาราง + sequence ────────────────────────────────
  for (const [from, to] of RENAMES) {
    pgm.sql(`ALTER TABLE ${from} RENAME TO ${to}`);
    pgm.sql(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM pg_class WHERE relkind = 'S' AND relname = '${from}_id_seq') THEN
          ALTER SEQUENCE ${from}_id_seq RENAME TO ${to}_id_seq;
        END IF;
      END $$;
    `);
  }

  // function ของ trigger อ้างชื่อตารางไว้ในตัว ต้องเขียนใหม่ให้ชี้ชื่อใหม่
  pgm.sql(`
    CREATE OR REPLACE FUNCTION sync_user_total_points() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE target_id integer;
    BEGIN
      target_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;
      UPDATE ms_users SET
        total_points = COALESCE((SELECT SUM(points) FROM tr_point_transactions WHERE user_id = target_id), 0),
        lifetime_points = COALESCE((SELECT SUM(points) FROM tr_point_transactions
                                    WHERE user_id = target_id AND reason NOT LIKE 'shop\\_%'), 0)
      WHERE id = target_id;
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END;
    $$;

    CREATE OR REPLACE FUNCTION check_hof_votes_no_self_vote() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE candidate_user_id integer;
    BEGIN
      SELECT user_id INTO candidate_user_id FROM tr_hof_candidates WHERE id = NEW.candidate_id;
      IF candidate_user_id IS NOT NULL AND candidate_user_id = NEW.voter_id THEN
        RAISE EXCEPTION 'tr_hof_votes: voter_id (%) cannot vote for their own candidacy', NEW.voter_id;
      END IF;
      RETURN NEW;
    END;
    $$;
  `);
};

exports.down = () => {
  // ย้อนไม่ได้โดยไม่เสียข้อมูล (ลบตารางคลังภาพเก่า โพสต์ค้าง และคอลัมน์ซ้ำ) — กู้จาก backup แทน
  throw new Error('migration 1750000032000 ย้อนกลับไม่ได้ ใช้ backup ของฐานข้อมูลก่อนรัน');
};
