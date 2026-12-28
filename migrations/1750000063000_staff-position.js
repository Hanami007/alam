/* eslint-disable camelcase */

/**
 * สมาชิก 1 คนมี 2 บทบาทได้: อาจารย์/บุคลากร + ศิษย์เก่า (ผู้ใช้เลือก 28 ธ.ค. 2569: "เลือกเองในโปรไฟล์ แอดมินยืนยัน")
 *
 * ms_users.role ยังเป็นบทบาทหลักเหมือนเดิม — คอลัมน์ใหม่เก็บ "บทบาทที่สอง" และสถานะการยืนยัน:
 *   staff_position          'teacher' = อาจารย์ · 'staff' = บุคลากร
 *   dual_role_status        สถานะของบทบาทที่สอง (pending / approved / rejected · NULL = ไม่ได้ขอ)
 *                             role 'alumni'  → บทบาทที่สอง = staff_position (ป้ายขึ้นเมื่อ approved เท่านั้น)
 *                             role 'teacher' → บทบาทที่สอง = ศิษย์เก่า (ผูกรหัสนักศึกษา pending_student_id)
 *                             อาจารย์ (SSO + แอดมินอนุมัติบัญชีแล้ว) เลือก staff_position เองได้ทันที ไม่ต้องรอยืนยัน
 *   pending_student_id      รหัสนักศึกษาที่อาจารย์ขอผูก — แอดมินอนุมัติแล้วย้ายไป student_id + ตั้งรุ่นจากรหัส
 *   dual_role_requested_at  เวลายื่นคำขอล่าสุด (เรียงคิวในแดชบอร์ดแอดมิน)
 *   dual_role_reviewed_by / dual_role_reviewed_at  แอดมินที่ตัดสิน + เวลา
 *
 * ms_audit_actions: approve_dual_role / reject_dual_role / revoke_dual_role (แอดมินถอนบทบาทที่สองที่ยืนยันแล้ว)
 *   (tr_audit_logs.action มี FK ไปตาราง master — migration 036)
 */

exports.up = (pgm) => {
  pgm.addColumns('ms_users', {
    staff_position: { type: 'varchar(10)' },
    dual_role_status: { type: 'varchar(10)' },
    pending_student_id: { type: 'text' },
    dual_role_requested_at: { type: 'timestamptz' },
    dual_role_reviewed_by: { type: 'integer', references: 'ms_users', onDelete: 'SET NULL' },
    dual_role_reviewed_at: { type: 'timestamptz' },
  });
  pgm.addConstraint('ms_users', 'chk_ms_users_staff_position', "CHECK (staff_position IN ('teacher', 'staff'))");
  pgm.addConstraint(
    'ms_users',
    'chk_ms_users_dual_role_status',
    "CHECK (dual_role_status IN ('pending', 'approved', 'rejected'))"
  );
  // คิวคำขอที่รอแอดมิน (แถวส่วนน้อยของตาราง) — partial index เล็กและตรงกับ WHERE ของ getPendingDualRoles
  pgm.createIndex('ms_users', 'dual_role_status', {
    name: 'ms_users_dual_role_pending_index',
    where: "dual_role_status = 'pending'",
  });
  pgm.sql(`
    INSERT INTO ms_audit_actions (code, label) VALUES
      ('approve_dual_role', 'ยืนยันบทบาทที่สอง (อาจารย์/บุคลากร · ศิษย์เก่า)'),
      ('reject_dual_role', 'ปฏิเสธคำขอบทบาทที่สอง'),
      ('revoke_dual_role', 'ถอนบทบาทที่สอง')
    ON CONFLICT (code) DO NOTHING
  `);
};

exports.down = (pgm) => {
  pgm.sql(`DELETE FROM tr_audit_logs WHERE action IN ('approve_dual_role', 'reject_dual_role', 'revoke_dual_role')`);
  pgm.sql(`DELETE FROM ms_audit_actions WHERE code IN ('approve_dual_role', 'reject_dual_role', 'revoke_dual_role')`);
  pgm.dropIndex('ms_users', 'dual_role_status', { name: 'ms_users_dual_role_pending_index', ifExists: true });
  pgm.dropConstraint('ms_users', 'chk_ms_users_dual_role_status', { ifExists: true });
  pgm.dropConstraint('ms_users', 'chk_ms_users_staff_position', { ifExists: true });
  // อาจารย์ที่ผูกรหัสแล้ว (student_id ที่ย้ายมาจาก pending_student_id) คงไว้ — เป็นข้อมูลบัญชีจริง ไม่ใช่ของคอลัมน์ที่ลบ
  pgm.dropColumns('ms_users', [
    'staff_position',
    'dual_role_status',
    'pending_student_id',
    'dual_role_requested_at',
    'dual_role_reviewed_by',
    'dual_role_reviewed_at',
  ]);
};
