/* eslint-disable camelcase */

/**
 * แจกแต้มโดยแอดมิน (ผู้ใช้สั่ง 18 ธ.ค. 2569 — แจกคนละ 30 แต้มฉลองเปิดเว็บใหม่)
 *
 * แอดมินสร้าง "รอบแจก" (ชื่อ ข้อความ จำนวนแต้ม วันสิ้นสุด) → สมาชิกที่อนุมัติแล้วได้แต้มทันทีพร้อมแจ้งเตือน
 * และใครได้รับอนุมัติก่อนวันสิ้นสุดก็ได้ด้วย (trigger บน ms_users — ครอบทุกทางที่อนุมัติ: แอดมิน/Head/ในอนาคต)
 * แต่ละคนได้รอบละครั้งเดียว (unique index) · หยุดรอบแจกได้ แต่แต้มที่แจกไปแล้วไม่ถูกดึงคืน
 *
 * แต้มแจกไม่นับเป็น "แต้มสะสม" (counts_toward_lifetime = false) เพราะทุกคนได้เท่ากัน ไม่ได้มาจากการมีส่วนร่วม
 * → ใช้จ่ายในร้านแต้มได้ แต่ไม่ดันอันดับ/สถิติแต้มสะสม
 */

exports.up = (pgm) => {
  pgm.createTable('ms_point_campaigns', {
    id: 'id',
    title: { type: 'varchar(120)', notNull: true },
    message: { type: 'varchar(300)' },
    points: { type: 'integer', notNull: true, check: 'points BETWEEN 1 AND 500' },
    ends_at: { type: 'timestamptz', notNull: true },
    created_by: { type: 'integer', references: 'ms_users', onDelete: 'SET NULL' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    cancelled_at: { type: 'timestamptz' },
    cancelled_by: { type: 'integer', references: 'ms_users', onDelete: 'SET NULL' },
  });

  pgm.sql(`
    INSERT INTO ms_point_reasons (code, label, default_points, counts_toward_lifetime)
    VALUES ('admin_grant', 'แต้มแจกจากผู้ดูแลระบบ', NULL, false)
    ON CONFLICT (code) DO NOTHING;

    INSERT INTO ms_audit_actions (code, label) VALUES
      ('create_point_campaign', 'แจกแต้มให้สมาชิก'),
      ('cancel_point_campaign', 'หยุดรอบแจกแต้ม')
    ON CONFLICT (code) DO NOTHING;

    -- คนละครั้งต่อรอบ (reference_id = id รอบแจก)
    CREATE UNIQUE INDEX point_transactions_admin_grant_uq
      ON tr_point_transactions (user_id, reference_id) WHERE reason = 'admin_grant';

    -- แจกแต้มรอบ p_campaign ให้สมาชิกที่อนุมัติแล้ว (p_user NULL = ทุกคน) พร้อมแจ้งเตือน · คืนจำนวนคนที่ได้รอบนี้
    CREATE OR REPLACE FUNCTION grant_point_campaign(p_campaign integer, p_user integer DEFAULT NULL)
    RETURNS integer AS $$
    DECLARE n integer;
    BEGIN
      WITH c AS (
        SELECT id, title, message, points FROM ms_point_campaigns
        WHERE id = p_campaign AND cancelled_at IS NULL AND now() < ends_at
      ), ins AS (
        INSERT INTO tr_point_transactions (user_id, points, reason, reference_id)
        SELECT u.id, c.points, 'admin_grant', c.id::text
        FROM c JOIN ms_users u ON u.status = 'approved' AND (p_user IS NULL OR u.id = p_user)
        ON CONFLICT (user_id, reference_id) WHERE reason = 'admin_grant' DO NOTHING
        RETURNING user_id
      ), notif AS (
        INSERT INTO tr_notifications (user_id, type, title, message, link, reference_id)
        SELECT ins.user_id, 'system',
               'ได้รับ ' || c.points || ' แต้ม · ' || c.title,
               COALESCE(NULLIF(btrim(c.message), ''), 'ผู้ดูแลระบบแจกแต้มให้สมาชิก')
                 || ' — ใช้สุ่มสติกเกอร์ ให้ดาว และตั้งฉายาได้ที่เมนูละลายแต้ม',
               '/shop', 'point_campaign:' || c.id
        FROM ins CROSS JOIN c
        RETURNING 1
      )
      SELECT count(*) INTO n FROM ins;
      RETURN n;
    END $$ LANGUAGE plpgsql;

    -- สมาชิกได้รับอนุมัติระหว่างที่รอบแจกยังเปิดอยู่ → ได้แต้มทุกรอบที่เปิดอยู่ (ซ้ำไม่ได้ เพราะ unique index)
    -- พังเมื่อไร แค่ WARN — ห้ามทำให้การอนุมัติสมาชิกล้ม
    CREATE OR REPLACE FUNCTION grant_open_point_campaigns() RETURNS trigger AS $$
    DECLARE c record;
    BEGIN
      FOR c IN SELECT id FROM ms_point_campaigns WHERE cancelled_at IS NULL AND now() < ends_at LOOP
        PERFORM grant_point_campaign(c.id, NEW.id);
      END LOOP;
      RETURN NULL;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'grant_open_point_campaigns failed for user %: %', NEW.id, SQLERRM;
      RETURN NULL;
    END $$ LANGUAGE plpgsql;

    CREATE TRIGGER ms_users_grant_point_campaigns
      AFTER INSERT OR UPDATE OF status ON ms_users
      FOR EACH ROW WHEN (NEW.status = 'approved')
      EXECUTE FUNCTION grant_open_point_campaigns();
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER IF EXISTS ms_users_grant_point_campaigns ON ms_users;
    DROP FUNCTION IF EXISTS grant_open_point_campaigns();
    DROP FUNCTION IF EXISTS grant_point_campaign(integer, integer);
    DROP INDEX IF EXISTS point_transactions_admin_grant_uq;
    DELETE FROM tr_notifications WHERE reference_id LIKE 'point_campaign:%';
    DELETE FROM tr_point_transactions WHERE reason = 'admin_grant';
    DELETE FROM ms_point_reasons WHERE code = 'admin_grant';
    DELETE FROM tr_audit_logs WHERE action IN ('create_point_campaign', 'cancel_point_campaign');
    DELETE FROM ms_audit_actions WHERE code IN ('create_point_campaign', 'cancel_point_campaign');
  `);
  pgm.dropTable('ms_point_campaigns');
};
