/* eslint-disable camelcase */

/**
 * คลังภาพรุ่น: แยก "รูป" ออกจาก "แท็ก"
 *
 * เดิม tr_photo_tags เก็บ photo_path + generation_id ซ้ำทุกแถวแท็ก (รูปเดียวแท็ก 5 คน = path ซ้ำ 5 แถว
 * และรุ่นขึ้นกับรูป ไม่ได้ขึ้นกับแท็ก → ผิด 3NF)
 *
 *   ms_gallery_photos  รูป 1 รูป = 1 แถว (ไฟล์จริงอยู่บน NAS เก็บแค่ path) ลงทะเบียนตอนถูกแท็กครั้งแรก
 *   tr_photo_tags      ใครอยู่ในรูปไหน ชี้ photo_id → ms_gallery_photos
 *
 * แจ้งเตือนการแท็กใช้ชนิดของตัวเอง (photo_tag) แทน system
 */

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE ms_gallery_photos (
      id serial PRIMARY KEY,
      nas_path varchar(500) NOT NULL UNIQUE,
      generation_id integer REFERENCES ms_generations(id) ON DELETE SET NULL,
      folder varchar(300) NOT NULL DEFAULT '',
      file_name varchar(255) NOT NULL,
      registered_by integer REFERENCES ms_users(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ms_gallery_photos_generation_id_index ON ms_gallery_photos (generation_id);
    CREATE TRIGGER ms_gallery_photos_set_updated_at BEFORE UPDATE ON ms_gallery_photos
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    -- ย้ายรูปจากแท็กเดิม (path รูปแบบ "รุ่น 28/โฟลเดอร์/ไฟล์.jpg")
    INSERT INTO ms_gallery_photos (nas_path, generation_id, folder, file_name, registered_by, created_at)
    SELECT DISTINCT ON (t.photo_path)
      t.photo_path, t.generation_id,
      COALESCE(substring(t.photo_path FROM '^[^/]+/(.+)/[^/]+$'), ''),
      regexp_replace(t.photo_path, '^.*/', ''),
      t.tagged_by, t.created_at
    FROM tr_photo_tags t
    ORDER BY t.photo_path, t.created_at;

    ALTER TABLE tr_photo_tags ADD COLUMN photo_id integer REFERENCES ms_gallery_photos(id) ON DELETE CASCADE;
    UPDATE tr_photo_tags t SET photo_id = p.id FROM ms_gallery_photos p WHERE p.nas_path = t.photo_path;
    ALTER TABLE tr_photo_tags ALTER COLUMN photo_id SET NOT NULL;
    ALTER TABLE tr_photo_tags DROP CONSTRAINT nas_photo_tags_photo_user_uq;
    ALTER TABLE tr_photo_tags DROP COLUMN photo_path;
    ALTER TABLE tr_photo_tags DROP COLUMN generation_id;
    ALTER TABLE tr_photo_tags ADD CONSTRAINT tr_photo_tags_photo_user_uq UNIQUE (photo_id, tagged_user_id);

    -- ชื่อ constraint/index ที่ค้างจากชื่อตารางเดิม nas_photo_tags
    ALTER TABLE tr_photo_tags RENAME CONSTRAINT nas_photo_tags_pkey TO tr_photo_tags_pkey;
    ALTER TABLE tr_photo_tags RENAME CONSTRAINT chk_nas_photo_tags_status TO chk_tr_photo_tags_status;
    ALTER TABLE tr_photo_tags RENAME CONSTRAINT nas_photo_tags_tagged_by_fkey TO tr_photo_tags_tagged_by_fkey;
    ALTER TABLE tr_photo_tags RENAME CONSTRAINT nas_photo_tags_tagged_user_id_fkey TO tr_photo_tags_tagged_user_id_fkey;
    ALTER INDEX nas_photo_tags_tagged_user_id_status_index RENAME TO tr_photo_tags_tagged_user_id_status_index;

    INSERT INTO ms_notification_types (code, label) VALUES ('photo_tag', 'มีคนแท็กในรูปคลังภาพรุ่น')
    ON CONFLICT (code) DO NOTHING;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    ALTER TABLE tr_photo_tags ADD COLUMN photo_path varchar(500);
    ALTER TABLE tr_photo_tags ADD COLUMN generation_id integer REFERENCES ms_generations(id) ON DELETE SET NULL;
    UPDATE tr_photo_tags t SET photo_path = p.nas_path, generation_id = p.generation_id
      FROM ms_gallery_photos p WHERE p.id = t.photo_id;
    ALTER TABLE tr_photo_tags ALTER COLUMN photo_path SET NOT NULL;
    ALTER TABLE tr_photo_tags DROP CONSTRAINT tr_photo_tags_photo_user_uq;
    ALTER TABLE tr_photo_tags DROP COLUMN photo_id;
    ALTER TABLE tr_photo_tags ADD CONSTRAINT nas_photo_tags_photo_user_uq UNIQUE (photo_path, tagged_user_id);
    ALTER TABLE tr_photo_tags RENAME CONSTRAINT tr_photo_tags_pkey TO nas_photo_tags_pkey;
    ALTER TABLE tr_photo_tags RENAME CONSTRAINT chk_tr_photo_tags_status TO chk_nas_photo_tags_status;
    ALTER TABLE tr_photo_tags RENAME CONSTRAINT tr_photo_tags_tagged_by_fkey TO nas_photo_tags_tagged_by_fkey;
    ALTER TABLE tr_photo_tags RENAME CONSTRAINT tr_photo_tags_tagged_user_id_fkey TO nas_photo_tags_tagged_user_id_fkey;
    ALTER INDEX tr_photo_tags_tagged_user_id_status_index RENAME TO nas_photo_tags_tagged_user_id_status_index;
    UPDATE tr_notifications SET type = 'system' WHERE type = 'photo_tag';
    DELETE FROM ms_notification_types WHERE code = 'photo_tag';
    DROP TABLE ms_gallery_photos;
  `);
};
