/* eslint-disable camelcase */

/**
 * แก้รุ่นของผู้ใช้รหัสนักศึกษา 8 หลัก (ระบบเดิม) ที่ระบบเคยคำนวณผิด
 * - สูตรเดิม: รุ่น = 2 หลักแรก − 17 (ผิด — 45xxxxxx ได้รุ่น 28) · ที่ถูก: − 37 เหมือนรหัส 10 หลัก (45xxxxxx = เข้า 2545 = รุ่น 8)
 *   ตรวจกับรายชื่อจริงที่ edu.mju.ac.th/www/StudentList.aspx เมื่อ 15 ธ.ค. 2569 — รหัส 8 หลักใช้ช่วงปีเข้า 2537–2548
 * - แก้เฉพาะคนที่รุ่นตอนนี้ตรงกับสูตรผิดพอดี (คนที่แอดมินแก้รุ่นให้แล้วไม่แตะ)
 * - ปีเข้า/ปีคาดว่าจะจบ แก้เฉพาะค่าที่ยังเป็นค่าจากสูตรผิด (ถ้าผู้ใช้เลือกปีจบเองแล้วไม่แตะ)
 * - ถ้าคนนั้นเป็น Head ของรุ่นที่ผิดอยู่: ปลดออกก่อน (FK leader_in_generation ไม่ให้ย้ายรุ่นคนที่เป็น Head)
 */

const AFFECTED = `
  SELECT u.id AS user_id, wrong_g.id AS wrong_id, wrong_g.entry_year_be AS wrong_entry,
         right_g.id AS right_id, right_g.entry_year_be AS right_entry
  FROM ms_users u
  JOIN ms_generations wrong_g ON wrong_g.id = u.generation_id
  JOIN ms_generations right_g ON right_g.gen_number = substring(u.student_id from 1 for 2)::int - 37
  WHERE u.student_id ~ '^[0-9]{8}$'
    AND wrong_g.gen_number = substring(u.student_id from 1 for 2)::int - 17
`;

exports.up = (pgm) => {
  pgm.sql(`
    UPDATE ms_generations g
    SET leader_user_id = NULL, leader_appointed_by = NULL, leader_appointed_at = NULL
    FROM (${AFFECTED}) a
    WHERE g.id = a.wrong_id AND g.leader_user_id = a.user_id
  `);
  pgm.sql(`
    UPDATE ms_users u
    SET generation_id = a.right_id,
        admission_year = CASE WHEN u.admission_year = a.wrong_entry THEN a.right_entry ELSE u.admission_year END,
        expected_graduation_year = CASE
          WHEN u.expected_graduation_year = a.wrong_entry + 4 THEN a.right_entry + 4
          ELSE u.expected_graduation_year
        END
    FROM (${AFFECTED}) a
    WHERE u.id = a.user_id
  `);
};

// แก้ข้อมูลให้ถูก — ย้อนกลับไปเป็นรุ่นที่ผิดไม่มีประโยชน์ และแยกไม่ออกว่าใครถูกแก้โดย migration นี้
exports.down = () => {};
