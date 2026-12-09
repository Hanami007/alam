// ทดสอบแท็กแนะนำจากการจับคู่ใบหน้า (migration 047) — npx tsx scripts/_tmp-test-face.ts · ลบไฟล์นี้หลังเสร็จ
import { pool } from '@/lib/db';

let failed = 0;
const ok = (label: string, cond: boolean, extra = '') => {
  if (!cond) failed++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`);
};
const PATH = 'รุ่น 28/ทดสอบใบหน้า/IMG_FACE_TEST.jpg';
const PATH2 = 'รุ่น 28/ทดสอบใบหน้า/IMG_MEMBER_TAG.jpg';

(async () => {
  const { importFaceSuggestions } = await import('@/modules/gallery/services/face-suggestion.service');
  const { nasTagService } = await import('@/modules/gallery/services/nas-tag.service');
  const user = (await pool.query(`SELECT id, student_id FROM ms_users WHERE id = 65`)).rows[0];
  const admin = (await pool.query(`SELECT id FROM ms_users WHERE role = 'admin' ORDER BY id LIMIT 1`)).rows[0].id;
  const started = new Date();
  const rows = [
    { nasPath: PATH, studentId: user.student_id, decision: 'suggest' },
    { nasPath: 'รุ่น 28/ทดสอบใบหน้า/x.jpg', studentId: '0000000000', decision: 'suggest' },
    { nasPath: 'รุ่น 28/ทดสอบใบหน้า/y.jpg', studentId: user.student_id, decision: 'low' },
  ];
  try {
    const dry = await importFaceSuggestions(rows, admin, { apply: false });
    ok('ทดลองรัน: นับจะสร้าง 1 · ไม่มีสมาชิก 1 · ข้ามคะแนนต่ำ 1', dry.created === 1 && dry.noMember === 1 && dry.skippedLow === 1, JSON.stringify(dry));
    ok('ทดลองรันไม่เขียน DB', (await pool.query(`SELECT 1 FROM ms_gallery_photos WHERE nas_path = $1`, [PATH])).rows.length === 0);

    const res = await importFaceSuggestions(rows, admin, { apply: true });
    ok('สร้างแท็กแนะนำ 1 รายการ', res.created === 1, JSON.stringify(res));
    const tag = (await pool.query(
      `SELECT t.id, t.status, t.source, t.tagged_by FROM tr_photo_tags t JOIN ms_gallery_photos p ON p.id = t.photo_id
       WHERE p.nas_path = $1 AND t.tagged_user_id = $2`, [PATH, user.id])).rows[0];
    ok('แท็กเป็น "รอยืนยัน" จากระบบ (source face_match, ไม่มีคนแท็ก)', tag?.status === 'pending' && tag?.source === 'face_match' && tag?.tagged_by === null);
    ok('แจ้งเตือนเจ้าตัว', (await pool.query(`SELECT 1 FROM tr_notifications WHERE user_id = $1 AND type = 'photo_tag' AND reference_id = $2`, [user.id, String(tag?.id)])).rows.length === 1);
    const album = await nasTagService.getAlbum(user.id);
    const pending = album.pending.find((p) => p.tagId === tag?.id);
    ok('อัลบั้มเจ้าตัวเห็นแท็กรอยืนยันพร้อมบอกว่ามาจากระบบ', pending?.source === 'face_match');
    const others = await nasTagService.listForPhoto(PATH, { id: 59, role: 'alumni' });
    ok('คนอื่นไม่เห็นแท็กแนะนำที่ยังไม่ยืนยัน', others.length === 0);

    ok('ปฏิเสธได้', await nasTagService.respond(tag.id, user.id, false));
    const after = (await pool.query(`SELECT status FROM tr_photo_tags WHERE id = $1`, [tag.id])).rows[0];
    ok('ปฏิเสธแล้วเก็บไว้เป็น declined (ไม่ลบ)', after?.status === 'declined');
    const album2 = await nasTagService.getAlbum(user.id);
    ok('อัลบั้มไม่แสดงรูปที่ปฏิเสธ', !album2.pending.some((p) => p.tagId === tag.id) && !album2.tagged.some((p) => p.tagId === tag.id));
    ok('แอดมินดูรายชื่อในรูปก็ไม่เห็นแท็กที่ปฏิเสธ', (await nasTagService.listForPhoto(PATH, { id: admin, role: 'admin' })).length === 0);
    const again = await importFaceSuggestions(rows, admin, { apply: true });
    ok('รันซ้ำไม่เสนอรูปที่ปฏิเสธแล้วอีก', again.created === 0 && again.alreadyTagged === 1, JSON.stringify(again));

    // แท็กจากสมาชิก: ปฏิเสธ = ลบเหมือนเดิม
    const m = await nasTagService.addTag(PATH2, user.id, { id: 59, role: 'admin', name: 'ทดสอบ' });
    await nasTagService.respond(m.id, user.id, false);
    ok('แท็กจากสมาชิก ปฏิเสธแล้วลบทิ้งเหมือนเดิม', (await pool.query(`SELECT 1 FROM tr_photo_tags WHERE id = $1`, [m.id])).rows.length === 0);
  } catch (e) {
    failed++;
    console.log('ERROR', (e as Error).message);
  } finally {
    await pool.query(`DELETE FROM tr_notifications WHERE created_at >= $1 AND user_id = $2 AND type = 'photo_tag'`, [started, user.id]);
    await pool.query(`DELETE FROM tr_audit_logs WHERE created_at >= $1 AND action = 'import_face_suggestions'`, [started]);
    await pool.query(`DELETE FROM ms_gallery_photos WHERE nas_path LIKE 'รุ่น 28/ทดสอบใบหน้า/%'`);
    await pool.end();
    console.log(failed ? `RESULT: ${failed} failed` : 'RESULT: all passed');
    process.exit(failed ? 1 : 0);
  }
})();
