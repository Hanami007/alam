/* eslint-disable camelcase */

/**
 * แจ้งเตือน "มีคนอวยพรวันเกิด" (29 ธ.ค. 2569)
 *
 * เดิมปุ่ม "อวยพร" ในวิดเจ็ตวันเกิดหน้าฟีดให้แค่ +1 แต้มกับคนกด — เจ้าของวันเกิดไม่ได้รับอะไรเลย
 * ตอนนี้ feedDbService.sendBirthdayWish สร้างการแจ้งเตือนถึงเจ้าของวันเกิดด้วย
 * tr_notifications.type มี FK มาที่ ms_notification_types(code) — ต้องมีแถวนี้ก่อนจึงส่งได้
 */

exports.up = (pgm) => {
  pgm.sql(`
    INSERT INTO ms_notification_types (code, label)
    VALUES ('birthday_wish', 'มีคนอวยพรวันเกิด')
    ON CONFLICT (code) DO NOTHING;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DELETE FROM tr_notifications WHERE type = 'birthday_wish';
    DELETE FROM ms_notification_types WHERE code = 'birthday_wish';
  `);
};
