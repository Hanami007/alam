/* eslint-disable camelcase */

/**
 * หัวหน้ารุ่น: ตาราง ms_generation_leaders → คอลัมน์ของ ms_generations
 *
 * ตารางเดิมเป็น 1:1 ทั้งสองฝั่ง และ generation_id ซ้ำกับ ms_users.generation_id ของหัวหน้า (DB ไม่บังคับให้ตรงกัน)
 * ตอนนี้ "รุ่นนี้มีหัวหน้าคือใคร" เป็นข้อมูลของรุ่นเอง และ DB บังคับครบ:
 *   รุ่นละ 1 คน         — คอลัมน์เดียวต่อแถวรุ่น
 *   คนละ 1 รุ่น         — UNIQUE (leader_user_id)
 *   หัวหน้าต้องอยู่รุ่นนั้น — FK (leader_user_id, id) → ms_users (id, generation_id)
 *                          (ย้ายรุ่นของหัวหน้าไม่ได้จนกว่าจะปลด · ลบสมาชิก = รุ่นนั้นไม่มีหัวหน้า)
 * ประวัติการแต่งตั้ง/ปลดยังอยู่ใน tr_audit_logs (appoint_generation_leader / remove_generation_leader)
 */

exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE ms_users ADD CONSTRAINT ms_users_id_generation_uq UNIQUE (id, generation_id);

    ALTER TABLE ms_generations
      ADD COLUMN leader_user_id integer,
      ADD COLUMN leader_appointed_by integer REFERENCES ms_users(id) ON DELETE SET NULL,
      ADD COLUMN leader_appointed_at timestamptz;

    UPDATE ms_generations g SET
      leader_user_id = gl.user_id,
      leader_appointed_by = gl.appointed_by,
      leader_appointed_at = gl.appointed_at
    FROM ms_generation_leaders gl
    JOIN ms_users u ON u.id = gl.user_id AND u.generation_id = gl.generation_id
    WHERE g.id = gl.generation_id;

    -- หัวหน้าที่รุ่นในตารางเดิมไม่ตรงกับรุ่นของตัวเอง ย้ายมาไม่ได้ (ผิดกติกาใหม่) — บันทึกการปลดไว้ใน audit log
    -- ให้แอดมินเห็นในหน้าประวัติและแต่งตั้งใหม่ได้ ไม่หายไปเงียบๆ
    INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
    SELECT NULL, 'remove_generation_leader', 'user', gl.user_id,
           jsonb_build_object('source', 'migration 039', 'generation', g.label,
                              'reason', 'รุ่นของสมาชิกไม่ตรงกับรุ่นที่เป็นหัวหน้า ต้องแต่งตั้งใหม่')
    FROM ms_generation_leaders gl
    JOIN ms_generations g ON g.id = gl.generation_id
    JOIN ms_users u ON u.id = gl.user_id
    WHERE u.generation_id IS DISTINCT FROM gl.generation_id;

    ALTER TABLE ms_generations ADD CONSTRAINT ms_generations_leader_user_uq UNIQUE (leader_user_id);
    ALTER TABLE ms_generations ADD CONSTRAINT ms_generations_leader_in_generation_fkey
      FOREIGN KEY (leader_user_id, id) REFERENCES ms_users (id, generation_id)
      ON DELETE SET NULL (leader_user_id);
    ALTER TABLE ms_generations ADD CONSTRAINT chk_ms_generations_leader_fields
      CHECK (leader_user_id IS NOT NULL OR (leader_appointed_by IS NULL AND leader_appointed_at IS NULL));

    -- ลบสมาชิกที่เป็นหัวหน้า → ล้างผู้แต่งตั้ง/เวลาไปด้วย ให้ผ่าน CHECK ด้านบน
    CREATE OR REPLACE FUNCTION clear_generation_leader_fields() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.leader_user_id IS NULL THEN
        NEW.leader_appointed_by := NULL;
        NEW.leader_appointed_at := NULL;
      END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER ms_generations_clear_leader_fields BEFORE UPDATE OF leader_user_id ON ms_generations
      FOR EACH ROW EXECUTE FUNCTION clear_generation_leader_fields();

    DROP TABLE ms_generation_leaders;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    CREATE TABLE ms_generation_leaders (
      id serial PRIMARY KEY,
      generation_id integer NOT NULL UNIQUE REFERENCES ms_generations(id) ON DELETE CASCADE,
      user_id integer NOT NULL UNIQUE REFERENCES ms_users(id) ON DELETE CASCADE,
      appointed_by integer REFERENCES ms_users(id) ON DELETE SET NULL,
      appointed_at timestamptz NOT NULL DEFAULT now()
    );
    INSERT INTO ms_generation_leaders (generation_id, user_id, appointed_by, appointed_at)
    SELECT id, leader_user_id, leader_appointed_by, COALESCE(leader_appointed_at, now())
    FROM ms_generations WHERE leader_user_id IS NOT NULL;
    DROP TRIGGER ms_generations_clear_leader_fields ON ms_generations;
    DROP FUNCTION clear_generation_leader_fields();
    ALTER TABLE ms_generations DROP CONSTRAINT chk_ms_generations_leader_fields;
    ALTER TABLE ms_generations DROP CONSTRAINT ms_generations_leader_in_generation_fkey;
    ALTER TABLE ms_generations DROP CONSTRAINT ms_generations_leader_user_uq;
    ALTER TABLE ms_generations DROP COLUMN leader_user_id, DROP COLUMN leader_appointed_by, DROP COLUMN leader_appointed_at;
    ALTER TABLE ms_users DROP CONSTRAINT ms_users_id_generation_uq;
  `);
};
