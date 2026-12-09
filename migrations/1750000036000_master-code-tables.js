/* eslint-disable camelcase */

/**
 * ค่าที่เป็นชุดตายตัวและถูกเขียนซ้ำทุกแถว → ตาราง master (ms_) ให้ตาราง tr_ ชี้ด้วย FK
 *
 * ใช้ "code" (ค่าเดิมที่เก็บอยู่) เป็นคีย์หลัก โค้ดที่เขียนค่าเป็นข้อความจึงทำงานต่อได้เหมือนเดิม
 * แต่ DB บังคับว่าต้องเป็นค่าที่อยู่ในตาราง master — พิมพ์ผิด/ค่าแปลกปลอมบันทึกไม่ได้
 * และดึงชื่อภาษาไทย/ค่าประกอบ (แต้มมาตรฐาน, โอกาสออก) จากที่เดียว
 *
 *   ms_audit_actions      ← tr_audit_logs.action          (+ target_type ใส่ CHECK)
 *   ms_notification_types ← tr_notifications.type
 *   ms_point_reasons      ← tr_point_transactions.reason  (+ counts_toward_lifetime แทนการเดาจากคำนำหน้า shop_)
 *   ms_post_categories    ← tr_posts.category
 *   ms_report_reasons     ← tr_content_reports.reason     (แทน CHECK เดิม)
 *   ms_sticker_rarities   ← ms_stickers.rarity            (+ odds_percent แทนค่าที่เขียนตายตัวในโค้ด)
 *
 * ค่าที่โค้ดใช้ตัดสินลอจิกโดยตรง (status, role, post_type, vote_category) คงเป็น CHECK
 * เพราะถ้าเพิ่มค่าใหม่ในตาราง โค้ดก็ไม่รู้ว่าต้องทำอะไรกับค่านั้น
 */

const AUDIT_ACTIONS = [
  ['register_consent', 'ยอมรับเงื่อนไขตอนสมัคร'],
  ['approve_user', 'อนุมัติสมาชิก'],
  ['reject_user', 'ปฏิเสธสมาชิก'],
  ['delete_user', 'ลบสมาชิก'],
  ['set_student_status', 'เปลี่ยนสถานะนักศึกษา'],
  ['change_password', 'เปลี่ยนรหัสผ่าน'],
  ['appoint_generation_leader', 'แต่งตั้งหัวหน้ารุ่น'],
  ['remove_generation_leader', 'ปลดหัวหน้ารุ่น'],
  ['create_post', 'สร้างโพสต์ (แอดมิน)'],
  ['approve_post', 'อนุมัติโพสต์ (ระบบเดิม)'],
  ['delete_post', 'ลบโพสต์'],
  ['pin_post', 'ปักหมุดโพสต์'],
  ['unpin_post', 'เลิกปักหมุดโพสต์'],
  ['delete_comment', 'ลบความคิดเห็น'],
  ['report_hide', 'ซ่อนเนื้อหาที่ถูกรายงาน'],
  ['report_unhide', 'เลิกซ่อนเนื้อหา'],
  ['report_delete', 'ลบเนื้อหาที่ถูกรายงาน'],
  ['report_dismiss', 'ยกเลิกรายงาน'],
  ['hof_create_cycle', 'สร้างรอบโหวต HOF'],
  ['hof_finalize', 'ประกาศผล HOF'],
  ['create_sticker', 'เพิ่มสติกเกอร์'],
  ['update_sticker', 'แก้ไขสติกเกอร์'],
  ['disable_sticker', 'ปิดการสุ่มสติกเกอร์'],
  ['delete_sticker', 'ลบสติกเกอร์'],
];

const NOTIFICATION_TYPES = [
  ['admin_pending', 'มีผู้สมัครรออนุมัติ (แอดมิน)'],
  ['batchmate_pending', 'มีเพื่อนร่วมรุ่นรอยืนยัน (หัวหน้ารุ่น)'],
  ['user_approved', 'บัญชีได้รับการอนุมัติ'],
  ['system', 'ข้อความจากระบบ'],
  ['comment', 'มีคนแสดงความคิดเห็นในโพสต์'],
  ['comment_reply', 'มีคนตอบกลับความคิดเห็น'],
  ['shop_star', 'คำคมได้ดาว'],
  ['shop_title', 'ฉายาจากเพื่อน'],
  ['shop_sticker', 'มีคนแปะสติกเกอร์บนคำคม'],
];

// [code, label, default_points, counts_toward_lifetime]
const POINT_REASONS = [
  ['comment_post', 'แสดงความคิดเห็นในโพสต์', 1, true],
  ['like_post', 'ถูกใจโพสต์', 1, true],
  ['unlike_post', 'ยกเลิกถูกใจโพสต์', -1, true],
  ['poll_vote', 'โหวตโพล', null, true],
  ['hof_vote', 'โหวตศิษย์เก่าดีเด่น', 10, true],
  ['unlock_generation', 'ตอบคำถามปลดล็อกคลังภาพรุ่น', 10, true],
  ['birthday_wish', 'ส่งคำอวยพรวันเกิด', null, true],
  ['star_received', 'คำคมได้ดาว', 1, true],
  ['shop_star', 'ให้ดาวคำคมเพื่อน', -2, false],
  ['shop_title_create', 'ตั้งฉายาให้เพื่อน', -3, false],
  ['shop_title_agree', 'เห็นด้วยกับฉายา', -1, false],
  ['shop_title_remove', 'ลบฉายาของตัวเอง', null, false],
  ['shop_sticker_draw', 'สุ่มสติกเกอร์', -5, false],
  ['shop_sticker_refund', 'สุ่มได้สติกเกอร์ซ้ำ คืนแต้ม', 1, false],
];

// [name, sort_order, admin_only]
const POST_CATEGORIES = [
  ['ทั่วไป', 1, false], ['กิจกรรม', 2, false], ['ประชาสัมพันธ์', 3, false], ['ประกาศ', 4, false],
  ['ถาม-ตอบ', 5, false], ['โพลสำรวจความเห็น', 6, false],
  ['ประกาศทางการ', 10, true], ['กิจกรรมศิษย์เก่า', 11, true], ['รับสมัครงาน', 12, true], ['ทุนการศึกษา', 13, true],
];

const REPORT_REASONS = [
  ['inappropriate', 'ถ้อยคำไม่เหมาะสม'],
  ['spam', 'สแปม / โฆษณา'],
  ['harassment', 'กลั่นแกล้ง / คุกคาม'],
  ['misinformation', 'ข้อมูลเท็จ'],
  ['other', 'อื่นๆ'],
];

// [code, label, odds_percent, sort_order]
const STICKER_RARITIES = [
  ['common', 'ธรรมดา', 70, 1],
  ['rare', 'หายาก', 25, 2],
  ['legendary', 'ตำนาน', 5, 3],
];

const q = (v) => (v === null ? 'NULL' : typeof v === 'string' ? `'${v.replace(/'/g, "''")}'` : String(v));
const values = (rows) => rows.map((r) => `(${r.map(q).join(', ')})`).join(',\n      ');

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE ms_audit_actions (code varchar(40) PRIMARY KEY, label varchar(100) NOT NULL);
    INSERT INTO ms_audit_actions (code, label) VALUES
      ${values(AUDIT_ACTIONS)};
    UPDATE tr_audit_logs SET action = 'register_consent' WHERE action = 'USER_REGISTER_CONSENT';
    -- ค่าที่เคยบันทึกแต่ไม่อยู่ในรายการ (ถ้ามี) เก็บไว้ให้ประวัติเดิมยังอยู่ครบ
    INSERT INTO ms_audit_actions (code, label)
    SELECT DISTINCT action, action FROM tr_audit_logs ON CONFLICT (code) DO NOTHING;
    ALTER TABLE tr_audit_logs ALTER COLUMN action TYPE varchar(40);
    ALTER TABLE tr_audit_logs ADD CONSTRAINT tr_audit_logs_action_fkey FOREIGN KEY (action) REFERENCES ms_audit_actions(code);
    ALTER TABLE tr_audit_logs ADD CONSTRAINT chk_tr_audit_logs_target_type
      CHECK (target_type IS NULL OR target_type IN ('user', 'post', 'comment', 'campaign', 'sticker'));

    CREATE TABLE ms_notification_types (code varchar(40) PRIMARY KEY, label varchar(100) NOT NULL);
    INSERT INTO ms_notification_types (code, label) VALUES
      ${values(NOTIFICATION_TYPES)};
    INSERT INTO ms_notification_types (code, label)
    SELECT DISTINCT type, type FROM tr_notifications ON CONFLICT (code) DO NOTHING;
    ALTER TABLE tr_notifications ALTER COLUMN type TYPE varchar(40);
    ALTER TABLE tr_notifications ADD CONSTRAINT tr_notifications_type_fkey FOREIGN KEY (type) REFERENCES ms_notification_types(code);

    CREATE TABLE ms_point_reasons (
      code varchar(40) PRIMARY KEY,
      label varchar(100) NOT NULL,
      default_points integer,
      counts_toward_lifetime boolean NOT NULL DEFAULT true
    );
    INSERT INTO ms_point_reasons (code, label, default_points, counts_toward_lifetime) VALUES
      ${values(POINT_REASONS)};
    INSERT INTO ms_point_reasons (code, label, counts_toward_lifetime)
    SELECT DISTINCT reason, reason, reason NOT LIKE 'shop\\_%' FROM tr_point_transactions ON CONFLICT (code) DO NOTHING;
    ALTER TABLE tr_point_transactions ALTER COLUMN reason TYPE varchar(40);
    ALTER TABLE tr_point_transactions ADD CONSTRAINT tr_point_transactions_reason_fkey FOREIGN KEY (reason) REFERENCES ms_point_reasons(code);

    CREATE TABLE ms_post_categories (
      name varchar(50) PRIMARY KEY,
      sort_order integer NOT NULL DEFAULT 0,
      admin_only boolean NOT NULL DEFAULT false
    );
    INSERT INTO ms_post_categories (name, sort_order, admin_only) VALUES
      ${values(POST_CATEGORIES)};
    INSERT INTO ms_post_categories (name, sort_order)
    SELECT DISTINCT category, 99 FROM tr_posts WHERE category IS NOT NULL ON CONFLICT (name) DO NOTHING;
    ALTER TABLE tr_posts ADD CONSTRAINT tr_posts_category_fkey FOREIGN KEY (category) REFERENCES ms_post_categories(name) ON UPDATE CASCADE;

    CREATE TABLE ms_report_reasons (code varchar(30) PRIMARY KEY, label varchar(100) NOT NULL);
    INSERT INTO ms_report_reasons (code, label) VALUES
      ${values(REPORT_REASONS)};
    ALTER TABLE tr_content_reports DROP CONSTRAINT IF EXISTS chk_report_reason;
    ALTER TABLE tr_content_reports ADD CONSTRAINT tr_content_reports_reason_fkey FOREIGN KEY (reason) REFERENCES ms_report_reasons(code);

    CREATE TABLE ms_sticker_rarities (
      code varchar(10) PRIMARY KEY,
      label varchar(30) NOT NULL,
      odds_percent integer NOT NULL CHECK (odds_percent BETWEEN 0 AND 100),
      sort_order integer NOT NULL DEFAULT 0
    );
    INSERT INTO ms_sticker_rarities (code, label, odds_percent, sort_order) VALUES
      ${values(STICKER_RARITIES)};
    ALTER TABLE ms_stickers DROP CONSTRAINT IF EXISTS chk_ms_stickers_rarity;
    ALTER TABLE ms_stickers ADD CONSTRAINT ms_stickers_rarity_fkey FOREIGN KEY (rarity) REFERENCES ms_sticker_rarities(code);

    -- แต้มสะสม: นับตามธงในตาราง master แทนการเดาจากคำนำหน้า shop_
    CREATE OR REPLACE FUNCTION sync_user_total_points() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE target_id integer;
    BEGIN
      target_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;
      UPDATE ms_users SET
        total_points = COALESCE((SELECT SUM(points) FROM tr_point_transactions WHERE user_id = target_id), 0),
        lifetime_points = COALESCE((
          SELECT SUM(t.points) FROM tr_point_transactions t
          JOIN ms_point_reasons r ON r.code = t.reason
          WHERE t.user_id = target_id AND r.counts_toward_lifetime
        ), 0)
      WHERE id = target_id;
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END;
    $$;
  `);
};

exports.down = (pgm) => {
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
    ALTER TABLE ms_stickers DROP CONSTRAINT ms_stickers_rarity_fkey;
    ALTER TABLE ms_stickers ADD CONSTRAINT chk_ms_stickers_rarity CHECK (rarity IN ('common', 'rare', 'legendary'));
    DROP TABLE ms_sticker_rarities;
    ALTER TABLE tr_content_reports DROP CONSTRAINT tr_content_reports_reason_fkey;
    ALTER TABLE tr_content_reports ADD CONSTRAINT chk_report_reason
      CHECK (reason IN ('inappropriate', 'spam', 'harassment', 'misinformation', 'other'));
    DROP TABLE ms_report_reasons;
    ALTER TABLE tr_posts DROP CONSTRAINT tr_posts_category_fkey;
    DROP TABLE ms_post_categories;
    ALTER TABLE tr_point_transactions DROP CONSTRAINT tr_point_transactions_reason_fkey;
    DROP TABLE ms_point_reasons;
    ALTER TABLE tr_notifications DROP CONSTRAINT tr_notifications_type_fkey;
    DROP TABLE ms_notification_types;
    ALTER TABLE tr_audit_logs DROP CONSTRAINT chk_tr_audit_logs_target_type;
    ALTER TABLE tr_audit_logs DROP CONSTRAINT tr_audit_logs_action_fkey;
    DROP TABLE ms_audit_actions;
  `);
};
