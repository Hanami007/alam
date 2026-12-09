/* eslint-disable camelcase */

/**
 * คำต้องห้ามภาษาไทยเริ่มต้น (ms_banned_keywords) — แอดมินไม่ต้องไล่เพิ่มเองทีละคำ
 *
 * ที่มา: คัดจาก @sit-sandbox/thai-bad-words 1.1.9 (MIT License, Copyright (c) 2025 SIT-SandBox —
 * ดู docs/THIRD_PARTY_NOTICES.md) เก็บเฉพาะคำหยาบ/ด่าชัดเจน ตัดคำที่เป็นคำปกติในบริบทอื่นออก
 * (เช่น แสด = สีแสด, สัตว์, ขยะ, ควาย, บ้า, มึง, โง่, นรก, กาก, แรด) เพราะตัวกรองตัดคำทั้งคำ
 * คำพวกนี้จะบล็อกข้อความปกติ เช่น "สัตว์เลี้ยง" "ถังขยะ" "แสดงความคิดเห็น"
 * เพิ่มคำเลี่ยงที่พบบ่อยแบบระบุตรงๆ (สลับวรรณยุกต์ / อักษรโรมัน) แทนการตัดวรรณยุกต์ทิ้งทั้งข้อความ
 * (ตัดวรรณยุกต์ทำให้ "แมงมุม" ชน "แม่ง")
 *
 * ON CONFLICT DO NOTHING — คำที่แอดมินเพิ่มไว้แล้วไม่ซ้ำ · down ลบเฉพาะคำในรายการนี้ที่ยังไม่มีใครแก้
 */

const SEED_KEYWORDS = [
  // คำหยาบ/ด่า (คัดจาก @sit-sandbox/thai-bad-words)
  'ควย', 'ควๅย', 'เหี้ย', 'หี', 'สัส', 'เชี่ย', 'กระหรี่', 'กะหรี่', 'ชิบหาย', 'ตอแหล', 'แม่ง',
  'ส้นตีน', 'หิวตีน', 'ระยำ', 'อัปรีย์', 'จัญไร', 'เย็ด', 'เงี่ยน', 'หมอย', 'ดอกทอง', 'อีดอก', 'ไอดอก',
  'ดอกกระหรี่', 'พ่อมึง', 'แม่มึง', 'มึงตาย', 'เดรัจฉาน', 'ชาติชั่ว', 'สถุน', 'เฮงซวย', 'หน้าปลวก',
  'เส็งเคร็ง', 'ปัญญาอ่อน',
  // คำเลี่ยงที่พบบ่อย
  'เหี่ย', 'เหี๊ย', 'เหีย', 'เชี้ย', 'สาส', 'ควาย๊', 'แม่งง', 'kuy', 'kuay', 'hia',
];

exports.SEED_KEYWORDS = SEED_KEYWORDS;

exports.up = (pgm) => {
  const values = SEED_KEYWORDS.map((k) => `('${k.replace(/'/g, "''")}')`).join(', ');
  pgm.sql(`INSERT INTO ms_banned_keywords (keyword) VALUES ${values} ON CONFLICT (keyword) DO NOTHING;`);
};

exports.down = (pgm) => {
  const list = SEED_KEYWORDS.map((k) => `'${k.replace(/'/g, "''")}'`).join(', ');
  pgm.sql(`DELETE FROM ms_banned_keywords WHERE keyword IN (${list}) AND added_by IS NULL;`);
};
