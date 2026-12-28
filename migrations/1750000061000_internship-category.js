/* eslint-disable camelcase */

/**
 * หมวดโพสต์ "ฝึกงาน" ให้สมาชิกเลือกได้ (เจ้าของเว็บขอ 28 ธ.ค. 2569)
 * ถาม-แนะนำที่ฝึกงาน/สหกิจ แชร์ประสบการณ์ ประกาศรับนักศึกษาฝึกงาน
 * tr_posts / tr_polls.category มี FK มาที่ ms_post_categories(name) — ต้องมีแถวนี้ก่อนจึงโพสต์หมวดนี้ได้
 */

exports.up = (pgm) => {
  pgm.sql(`
    INSERT INTO ms_post_categories (name, sort_order, admin_only)
    VALUES ('ฝึกงาน', 7, false)
    ON CONFLICT (name) DO NOTHING;
  `);
};

exports.down = (pgm) => {
  // โพสต์ที่ใช้หมวดนี้อยู่ย้ายกลับไป "ทั่วไป" ก่อน (FK ไม่ยอมให้ลบหมวดที่ยังมีโพสต์)
  pgm.sql(`
    UPDATE tr_posts SET category = 'ทั่วไป' WHERE category = 'ฝึกงาน';
    UPDATE tr_polls SET category = 'ทั่วไป' WHERE category = 'ฝึกงาน';
    DELETE FROM ms_post_categories WHERE name = 'ฝึกงาน';
  `);
};
