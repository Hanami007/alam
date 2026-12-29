/* eslint-disable camelcase */

/**
 * อัลบั้มรูปของสมาชิก จัดตามรุ่น — แยกขาดจากคลังภาพ NAS (ms_gallery_photos / tr_photo_tags)
 * spec: docs/superpowers/specs/2026-12-29-member-photo-albums-design.md
 *
 *   tr_photo_albums  อัลบั้มย่อยของรุ่น ชื่อห้ามซ้ำในรุ่นเดียวกัน (ไม่สนตัวพิมพ์เล็กใหญ่)
 *   tr_album_photos  รูปในอัลบั้ม ไฟล์อยู่ที่ data/uploads/albums
 *
 * รูปรายงานได้ (target_type 'album_photo') และการลบของคนอื่นลง audit log
 */

exports.up = (pgm) => {
  pgm.sql(`
    CREATE TABLE tr_photo_albums (
      id serial PRIMARY KEY,
      generation_id integer NOT NULL REFERENCES ms_generations(id) ON DELETE RESTRICT,
      name varchar(60) NOT NULL CONSTRAINT chk_tr_photo_albums_name CHECK (char_length(name) BETWEEN 1 AND 60),
      description varchar(200)
        CONSTRAINT chk_tr_photo_albums_description CHECK (description IS NULL OR char_length(description) <= 200),
      created_by integer REFERENCES ms_users(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX tr_photo_albums_gen_name_uq ON tr_photo_albums (generation_id, lower(name));
    CREATE INDEX tr_photo_albums_generation_id_updated_at_index ON tr_photo_albums (generation_id, updated_at DESC);
    CREATE TRIGGER tr_photo_albums_set_updated_at BEFORE UPDATE ON tr_photo_albums
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    COMMENT ON TABLE tr_photo_albums IS 'อัลบั้มรูปของสมาชิก จัดตามรุ่น (migration 068)';

    CREATE TABLE tr_album_photos (
      id serial PRIMARY KEY,
      album_id integer NOT NULL REFERENCES tr_photo_albums(id) ON DELETE CASCADE,
      uploaded_by integer REFERENCES ms_users(id) ON DELETE SET NULL,
      image_path varchar(255) NOT NULL,
      width integer,
      height integer,
      size_bytes integer,
      is_hidden boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX tr_album_photos_album_id_created_at_index ON tr_album_photos (album_id, created_at);
    CREATE INDEX tr_album_photos_uploaded_by_created_at_index ON tr_album_photos (uploaded_by, created_at);
    COMMENT ON TABLE tr_album_photos IS 'รูปในอัลบั้มของสมาชิก (migration 068)';

    ALTER TABLE tr_content_reports DROP CONSTRAINT chk_report_target_type;
    ALTER TABLE tr_content_reports ADD CONSTRAINT chk_report_target_type
      CHECK (target_type IN ('post', 'poll', 'comment', 'album_photo'));

    ALTER TABLE tr_audit_logs DROP CONSTRAINT chk_tr_audit_logs_target_type;
    ALTER TABLE tr_audit_logs ADD CONSTRAINT chk_tr_audit_logs_target_type
      CHECK (target_type IS NULL OR target_type IN ('user', 'post', 'poll', 'comment', 'campaign', 'sticker', 'album', 'album_photo'));

    INSERT INTO ms_audit_actions (code, label) VALUES
      ('delete_album', 'ลบอัลบั้มรูปของสมาชิก'),
      ('delete_album_photo', 'ลบรูปในอัลบั้มของสมาชิก')
    ON CONFLICT (code) DO NOTHING;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DELETE FROM tr_content_reports WHERE target_type = 'album_photo';
    DELETE FROM tr_audit_logs
      WHERE target_type IN ('album', 'album_photo') OR action IN ('delete_album', 'delete_album_photo');

    ALTER TABLE tr_content_reports DROP CONSTRAINT chk_report_target_type;
    ALTER TABLE tr_content_reports ADD CONSTRAINT chk_report_target_type
      CHECK (target_type IN ('post', 'poll', 'comment'));

    ALTER TABLE tr_audit_logs DROP CONSTRAINT chk_tr_audit_logs_target_type;
    ALTER TABLE tr_audit_logs ADD CONSTRAINT chk_tr_audit_logs_target_type
      CHECK (target_type IS NULL OR target_type IN ('user', 'post', 'poll', 'comment', 'campaign', 'sticker'));

    DELETE FROM ms_audit_actions WHERE code IN ('delete_album', 'delete_album_photo');

    DROP TABLE tr_album_photos;
    DROP TABLE tr_photo_albums;
  `);
};
