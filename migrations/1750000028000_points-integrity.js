/* eslint-disable camelcase */

/**
 * ปิดช่องปั๊มแต้มจากการกดซ้อนกัน (race) + ลบสมาชิกที่เคยติด HOF ไม่ได้
 *
 * 1. point_transactions: ปลดล็อกรุ่น / อวยพรวันเกิด ต้องได้แต้มครั้งเดียวต่อ (คน, เหตุผล, อ้างอิง)
 *    เดิมเช็ค "มีแล้วหรือยัง" แล้วค่อย insert — ยิง 2 คำขอพร้อมกันได้แต้ม 2 เท่า
 * 2. post_interactions: กดถูกใจโพสต์ได้ 1 ครั้งต่อคน (กดเบิ้ลได้ 2 แถว +2 แต้ม แต่ยกเลิกลบได้แถวเดียว)
 * 3. hof_results เก็บ snapshot ผลประกาศ — FK ไป users/hof_candidates ไม่มี ON DELETE ทำให้ลบสมาชิก
 *    ที่เคยติดอันดับไม่ได้ (deleteUser rollback ทั้งก้อน) เปลี่ยนเป็น SET NULL ให้ snapshot (ชื่อ/รูป/อันดับ) ยังอยู่
 */

exports.up = (pgm) => {
  pgm.createIndex('point_transactions', ['user_id', 'reason', 'reference_id'], {
    name: 'point_transactions_once_uq',
    unique: true,
    where: "reason IN ('unlock_generation', 'birthday_wish')",
    ifNotExists: true,
  });
  pgm.createIndex('post_interactions', ['post_id', 'user_id'], {
    name: 'post_interactions_one_reaction_uq',
    unique: true,
    where: "type = 'reaction'",
    ifNotExists: true,
  });

  pgm.alterColumn('hof_results', 'user_id', { notNull: false });
  pgm.alterColumn('hof_results', 'candidate_id', { notNull: false });
  pgm.dropConstraint('hof_results', 'hof_results_user_id_fkey', { ifExists: true });
  pgm.dropConstraint('hof_results', 'hof_results_candidate_id_fkey', { ifExists: true });
  pgm.addConstraint('hof_results', 'hof_results_user_id_fkey', {
    foreignKeys: { columns: 'user_id', references: 'users(id)', onDelete: 'SET NULL' },
  });
  pgm.addConstraint('hof_results', 'hof_results_candidate_id_fkey', {
    foreignKeys: { columns: 'candidate_id', references: 'hof_candidates(id)', onDelete: 'SET NULL' },
  });
};

exports.down = (pgm) => {
  pgm.dropIndex('point_transactions', [], { name: 'point_transactions_once_uq', ifExists: true });
  pgm.dropIndex('post_interactions', [], { name: 'post_interactions_one_reaction_uq', ifExists: true });
  pgm.dropConstraint('hof_results', 'hof_results_user_id_fkey', { ifExists: true });
  pgm.dropConstraint('hof_results', 'hof_results_candidate_id_fkey', { ifExists: true });
  pgm.addConstraint('hof_results', 'hof_results_user_id_fkey', {
    foreignKeys: { columns: 'user_id', references: 'users(id)' },
  });
  pgm.addConstraint('hof_results', 'hof_results_candidate_id_fkey', {
    foreignKeys: { columns: 'candidate_id', references: 'hof_candidates(id)' },
  });
};
