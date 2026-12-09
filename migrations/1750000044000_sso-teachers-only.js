/* eslint-disable camelcase */

/**
 * MJU SSO ใช้ได้เฉพาะอาจารย์ (ตัดสินใจโดยทีม 3 ธ.ค. 2569)
 *
 * มหาวิทยาลัยลบบัญชี SSO ของนักศึกษาหลังจบการศึกษา ถ้าศิษย์เก่าผูกการเข้าเว็บไว้กับ SSO จะเข้าไม่ได้อีก
 * นักศึกษา/ศิษย์เก่าจึงสมัครสมาชิกและใช้รหัสผ่านของเว็บเหมือนเดิม — ตัดระบบ "สมัครต่อจาก SSO" ออก
 *
 * sys_sso_pending (สร้างใน migration 034 ไว้พักตัวตนนักศึกษาจาก SSO ระหว่างไปหน้าสมัคร) ไม่ได้ใช้แล้ว
 * migration 034 ถูก push ขึ้น master ไปแล้ว จึงลบด้วย migration ใหม่แทนการแก้ไฟล์เดิม
 */

exports.up = (pgm) => {
  pgm.dropTable('sys_sso_pending', { ifExists: true });
};

exports.down = (pgm) => {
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
