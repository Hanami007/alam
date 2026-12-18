/* eslint-disable camelcase */

/**
 * รายชื่อนักศึกษาทางการ (นำเข้าจาก PDF "รายชื่อนักศึกษา" ของ edu.mju.ac.th โดยแอดมิน — ผู้ใช้สั่ง 18 ธ.ค. 2569)
 *
 * ใช้ 2 ที่: แก้สถานะสมาชิก (ศิษย์เก่า/ศิษย์ปัจจุบัน) ตามรหัสที่ตรงกัน และตอนสมัคร (สถานะตามรายชื่อ +
 * ติดป้ายให้แอดมินเห็นถ้ารหัสไม่อยู่ในรายชื่อของปีที่นำเข้าแล้ว)
 *
 * เก็บแค่รหัส ปีเข้า และสถานะ — ไม่เก็บชื่อ-นามสกุล (คนส่วนใหญ่ในรายชื่อไม่ได้สมัครระบบนี้ · PDPA)
 * status_code NULL = ไม่มีสถานะในเอกสาร (กำลังเรียน) · 11 รักษาสภาพ = ยังเรียนอยู่ · อื่นๆ (40 จบ, 50 ลาออก,
 * 6x พ้นสภาพ, 72 หมดสภาพ ฯลฯ) = ศิษย์เก่า — กติกาอยู่ที่ roster.service.ts (classifyRosterStatus)
 */

exports.up = (pgm) => {
  pgm.createTable('ms_student_roster', {
    student_id: { type: 'varchar(10)', primaryKey: true },
    entry_year_be: { type: 'smallint' },
    status_code: { type: 'smallint' },
    status_text: { type: 'varchar(160)' },
    source_label: { type: 'varchar(160)', comment: 'สาขา/หลักสูตรจากหัวเอกสาร' },
    imported_by: { type: 'integer', references: 'ms_users', onDelete: 'SET NULL' },
    imported_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.createIndex('ms_student_roster', 'entry_year_be');
  pgm.sql(`
    INSERT INTO ms_audit_actions (code, label) VALUES ('import_student_roster', 'นำเข้ารายชื่อนักศึกษาทางการ')
    ON CONFLICT (code) DO NOTHING
  `);
};

exports.down = (pgm) => {
  pgm.sql(`DELETE FROM tr_audit_logs WHERE action = 'import_student_roster'`);
  pgm.sql(`DELETE FROM ms_audit_actions WHERE code = 'import_student_roster'`);
  pgm.dropTable('ms_student_roster');
};
