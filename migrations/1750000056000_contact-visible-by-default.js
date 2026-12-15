/* eslint-disable camelcase */

/**
 * เปิดช่องทางติดต่อ (Facebook / LINE) ให้สมาชิกที่สมัครไปแล้วเห็นบนแผนที่และหน้าโปรไฟล์ (ผู้ใช้เลือก 15 ธ.ค. 2569)
 *
 * เดิมช่องทางติดต่อจะแสดงก็ต่อเมื่อเปิดทั้ง show_contact_on_map และ show_facebook / show_line_id
 * ซึ่งค่าเริ่มต้นตอนสมัครปิดหมด → กรอกแล้วแทบไม่มีใครเห็น
 *
 * - เปิดเฉพาะคนที่กรอกช่องนั้นไว้จริง และยังเปิดหมุดแผนที่อยู่ (ภูมิลำเนาหรือที่ทำงาน)
 *   ระบบไม่ได้บันทึกว่าใครเคยกดปิดช่องทางติดต่อเอง จึงใช้ "ปิดหมุดแผนที่" แทนความหมายว่าไม่อยากเปิดเผย → ข้ามคนกลุ่มนี้
 * - เปิดอย่างเดียว ไม่ปิดของใคร
 * - ข้อความยินยอมตอนสมัครเดิมไม่ได้รวมช่องทางติดต่อ → ส่งแจ้งเตือนบอกทุกคนที่ถูกเปิด พร้อมทางปิดเอง
 */

const AFFECTED = `
  SELECT id,
         NULLIF(btrim(facebook_url), '') IS NOT NULL AS has_fb,
         NULLIF(btrim(line_id), '') IS NOT NULL AS has_line
  FROM ms_users
  WHERE (NULLIF(btrim(facebook_url), '') IS NOT NULL OR NULLIF(btrim(line_id), '') IS NOT NULL)
    AND (show_hometown_on_map OR show_workplace_on_map)
    AND NOT (
      show_contact_on_map
      AND (show_facebook OR NULLIF(btrim(facebook_url), '') IS NULL)
      AND (show_line_id OR NULLIF(btrim(line_id), '') IS NULL)
    )
`;

exports.up = (pgm) => {
  // แจ้งเตือนก่อน (ต้องรู้ว่าใครถูกเปิด ก่อนอัปเดตค่า)
  pgm.sql(`
    INSERT INTO tr_notifications (user_id, type, title, message, link)
    SELECT a.id, 'system',
           'ช่องทางติดต่อของคุณแสดงแล้ว',
           'Facebook / LINE ที่คุณกรอกไว้ ตอนนี้แสดงบนแผนที่ศิษย์เก่าและหน้าโปรไฟล์ เพื่อให้เพื่อนและรุ่นพี่รุ่นน้องติดต่อคุณได้ ถ้าไม่ต้องการ ปิดได้ที่ โปรไฟล์ › แก้ไขข้อมูล (หรือปิดทีละช่องในแท็บความเป็นส่วนตัว)',
           '/profile'
    FROM (${AFFECTED}) a
  `);
  pgm.sql(`
    UPDATE ms_users u
    SET show_contact_on_map = true,
        show_facebook = u.show_facebook OR a.has_fb,
        show_line_id = u.show_line_id OR a.has_line,
        updated_at = now()
    FROM (${AFFECTED}) a
    WHERE u.id = a.id
  `);
};

// เปิดเผยข้อมูลไปแล้วย้อนไม่ได้อย่างมีความหมาย (ไม่รู้ค่าเดิมรายคน) — down ไม่ทำอะไร
exports.down = () => {};
