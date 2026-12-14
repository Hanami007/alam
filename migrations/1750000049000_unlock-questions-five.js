/* eslint-disable camelcase */

/**
 * คำถามปลดล็อกคลังภาพ: จากรุ่นละ 1 ข้อ → รุ่นละไม่เกิน 5 ข้อ (หัวหน้ารุ่นตั้ง)
 * แต่ละคนได้คำถามแบบสุ่ม 1 ข้อ คงที่ต่อคน (เลือกจาก hash ของ user + รุ่น ใน leader.service — ไม่ต้องเก็บตาราง)
 *
 *   ms_generation_unlock_questions.position  ลำดับข้อ 1–5 · unique (generation_id, position)
 *   คำถามเดิมของแต่ละรุ่นกลายเป็นข้อที่ 1
 */

exports.up = (pgm) => {
  pgm.sql(`
    -- เอา unique (generation_id) เดิมออก (ชื่อ constraint ต่างกันได้ในแต่ละเครื่อง — หาจากคอลัมน์)
    DO $$
    DECLARE c text;
    BEGIN
      FOR c IN
        SELECT con.conname FROM pg_constraint con
        WHERE con.conrelid = 'ms_generation_unlock_questions'::regclass AND con.contype = 'u'
          AND con.conkey = ARRAY[(SELECT attnum FROM pg_attribute
                                  WHERE attrelid = 'ms_generation_unlock_questions'::regclass AND attname = 'generation_id')]::smallint[]
      LOOP
        EXECUTE format('ALTER TABLE ms_generation_unlock_questions DROP CONSTRAINT %I', c);
      END LOOP;
    END $$;

    ALTER TABLE ms_generation_unlock_questions ADD COLUMN position smallint NOT NULL DEFAULT 1;
    ALTER TABLE ms_generation_unlock_questions
      ADD CONSTRAINT uq_unlock_questions_generation_position UNIQUE (generation_id, position),
      ADD CONSTRAINT chk_unlock_questions_position CHECK (position BETWEEN 1 AND 5);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DELETE FROM ms_generation_unlock_questions WHERE position > 1;
    ALTER TABLE ms_generation_unlock_questions
      DROP CONSTRAINT uq_unlock_questions_generation_position,
      DROP CONSTRAINT chk_unlock_questions_position,
      DROP COLUMN position;
    ALTER TABLE ms_generation_unlock_questions
      ADD CONSTRAINT generation_unlock_questions_generation_option_id_key UNIQUE (generation_id);
  `);
};
