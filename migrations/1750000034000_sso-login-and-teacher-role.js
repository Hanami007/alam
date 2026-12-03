/* eslint-disable camelcase */

/**
 * ล็อกอินด้วย MJU SSO (sso.mju.ac.th) — ดู src/lib/sso.ts
 *
 * 1. role 'teacher' (อาจารย์/บุคลากร): SSO ส่ง personID มาแทน studentID บัญชีอาจารย์ไม่มีรหัสนักศึกษา/รุ่น
 *    ผูกตัวตนด้วย ms_users.sso_person_id (สร้างอัตโนมัติตอนล็อกอิน SSO ครั้งแรก สถานะ pending ให้แอดมินอนุมัติ)
 * 2. sys_sso_pending: นักศึกษาที่ล็อกอิน SSO ผ่านแต่ยังไม่มีบัญชี — เก็บรหัส/ชื่อที่มหาวิทยาลัยยืนยันแล้ว
 *    ไว้ชั่วคราว (15 นาที) ให้หน้าสมัครกรอกให้ล่วงหน้าและอนุมัติบัญชีทันที (token อยู่ใน cookie httpOnly)
 *
 * ไม่เก็บเลขบัตรประชาชน (citizenID) ที่ SSO ส่งมา — ไม่จำเป็นต่อระบบ และเป็นข้อมูลอ่อนไหวตาม PDPA
 */

exports.up = (pgm) => {
  pgm.dropConstraint('ms_users', 'chk_user_role', { ifExists: true });
  pgm.addConstraint('ms_users', 'chk_user_role', "CHECK (role IN ('alumni', 'admin', 'teacher'))");

  pgm.addColumns('ms_users', { sso_person_id: { type: 'varchar(30)' } }, { ifNotExists: true });
  pgm.addConstraint('ms_users', 'ms_users_sso_person_id_key', 'UNIQUE (sso_person_id)');

  pgm.createTable(
    'sys_sso_pending',
    {
      token: { type: 'text', primaryKey: true },
      student_id: { type: 'varchar(20)', notNull: true },
      name: { type: 'varchar(100)' },
      expires_at: { type: 'timestamptz', notNull: true },
      created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    },
    { ifNotExists: true }
  );
  pgm.createIndex('sys_sso_pending', 'expires_at', { ifNotExists: true });
};

exports.down = (pgm) => {
  pgm.dropTable('sys_sso_pending', { ifExists: true });
  pgm.dropConstraint('ms_users', 'ms_users_sso_person_id_key', { ifExists: true });
  pgm.dropColumns('ms_users', ['sso_person_id'], { ifExists: true });
  // บัญชีอาจารย์ต้องถูกลบ/เปลี่ยน role ก่อน ไม่งั้นเพิ่มกฎเดิมกลับไม่ได้
  pgm.dropConstraint('ms_users', 'chk_user_role', { ifExists: true });
  pgm.addConstraint('ms_users', 'chk_user_role', "CHECK (role IN ('alumni', 'admin'))");
};
