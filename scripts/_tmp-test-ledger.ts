// ทดสอบงานแก้สมุดแต้ม (migration 042) — npx tsx scripts/_tmp-test-ledger.ts <section> · ลบไฟล์นี้หลังเสร็จ
import { pool } from '@/lib/db';

let failed = 0;
const ok = (label: string, cond: boolean, extra = '') => {
  if (!cond) failed++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${extra ? ' — ' + extra : ''}`);
};
const one = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];

async function schema() {
  const { rows: cols } = await pool.query(
    `SELECT table_name || '.' || column_name AS c FROM information_schema.columns
     WHERE (table_name, column_name) IN (('tr_post_interactions', 'points_earned'), ('tr_poll_votes', 'points_awarded'))`);
  ok('ตัดคอลัมน์แต้มซ้ำ points_earned / points_awarded', cols.length === 0, cols.map((r) => r.c).join(', '));
  const { rows: nullable } = await pool.query(
    `SELECT table_name || '.' || column_name AS c FROM information_schema.columns
     WHERE (table_name, column_name) IN (('ms_banned_keywords', 'created_at'), ('ms_wall_fortunes', 'created_at'),
                                         ('tr_poll_options', 'created_at'), ('ms_users', 'updated_at'))
       AND is_nullable = 'YES'`);
  ok('คอลัมน์เวลาทั้ง 4 เป็น NOT NULL', nullable.length === 0, nullable.map((r) => r.c).join(', '));
  const pre = await one(`SELECT COUNT(*)::int AS n FROM tr_point_transactions WHERE reference_id ~ '^(post|poll|campaign):'`);
  ok('ไม่มี reference_id แบบมีคำนำหน้า (post:/poll:/campaign:)', pre.n === 0, String(pre.n));
  const un = await one(`SELECT COUNT(*) FILTER (WHERE g.id IS NULL)::int AS bad, COUNT(*)::int AS n
                        FROM tr_point_transactions t LEFT JOIN ms_generations g ON g.id::text = t.reference_id
                        WHERE t.reason = 'unlock_generation'`);
  ok('ปลดล็อกรุ่นเก็บเป็น id รุ่น (ทุกแถวชี้รุ่นที่มีจริง)', un.n > 0 && un.bad === 0, `${un.bad}/${un.n} ไม่ใช่ id`);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`INSERT INTO tr_point_transactions (user_id, points, reason, reference_id) VALUES (1, 1, 'comment_post', '999999')`);
    await c.query(`INSERT INTO tr_point_transactions (user_id, points, reason, reference_id) VALUES (1, 1, 'comment_post', '999999')`);
    ok('DB กันแต้มคอมเมนต์แรกซ้ำ (unique)', false, 'บันทึกซ้ำได้');
  } catch (e) {
    ok('DB กันแต้มคอมเมนต์แรกซ้ำ (unique)', /unique/.test((e as Error).message), (e as Error).message.slice(0, 60));
  } finally {
    await c.query('ROLLBACK');
    c.release();
  }
}

async function app() {
  const { userDbService } = await import('@/modules/profile/services/user.service');
  const { feedDbService } = await import('@/modules/feed/services/feed.service');
  const { nasTagService } = await import('@/modules/gallery/services/nas-tag.service');
  const { galleryDbService } = await import('@/modules/gallery/services/gallery.service');

  // 1) ประวัติกิจกรรมอ่านจากสมุดแต้ม
  const logs: any[] = await userDbService.getActivityLogs(1);
  const ledger = await one(`SELECT COUNT(*)::int AS n, COALESCE(SUM(points), 0)::int AS s FROM (
                              SELECT points FROM tr_point_transactions WHERE user_id = 1 ORDER BY created_at DESC) x`);
  ok('ประวัติกิจกรรม = รายการในสมุดแต้ม (จำนวนและผลรวม)', logs.length === ledger.n && logs.reduce((s, l) => s + l.points, 0) === ledger.s,
    `${logs.length}/${ledger.n} · ${logs.reduce((s, l) => s + l.points, 0)}/${ledger.s}`);
  ok('มีรายการปลดล็อกรุ่น (เดิมไม่ขึ้น) พร้อม reason ให้หน้าเว็บเลือกไอคอน', logs.some((l) => l.reason === 'unlock_generation' && l.description.length > 0));
  ok('รูปแบบที่หน้าโปรไฟล์ใช้ (description, points, created_at)', logs.every((l) => typeof l.description === 'string' && typeof l.points === 'number' && l.created_at));

  // 4) คอมเมนต์แรกส่งพร้อมกัน 2 ครั้ง → ได้แต้มครั้งเดียว
  const { rows: [m] } = await pool.query(`SELECT id FROM ms_users WHERE status = 'approved' AND role <> 'admin' ORDER BY id LIMIT 1 OFFSET 4`);
  const { rows: [p] } = await pool.query(
    `INSERT INTO tr_posts (requested_by, category, title, content, status, published_at)
     VALUES (1, 'ทั่วไป', '[ทดสอบ040] โพสต์', 'x', 'published', now()) RETURNING id`);
  try {
    const res = await Promise.all([
      feedDbService.addComment({ kind: 'post', id: p.id }, m.id, 'คอมเมนต์ทดสอบ ก'),
      feedDbService.addComment({ kind: 'post', id: p.id }, m.id, 'คอมเมนต์ทดสอบ ข'),
    ]);
    const n = await one(`SELECT COUNT(*)::int AS n FROM tr_point_transactions WHERE user_id = $1 AND reason = 'comment_post' AND reference_id = $2`, [m.id, String(p.id)]);
    ok('ส่งคอมเมนต์แรกพร้อมกัน 2 ครั้ง ได้แต้มครั้งเดียว', n.n === 1 && res[0].pointsAwarded + res[1].pointsAwarded === 1,
      `ledger ${n.n} · awarded ${res[0].pointsAwarded}+${res[1].pointsAwarded}`);
    ok('คอมเมนต์ทั้ง 2 อันยังบันทึก', (await one(`SELECT COUNT(*)::int AS n FROM tr_post_interactions WHERE post_id = $1`, [p.id])).n === 2);
    const like = await feedDbService.toggleLike({ kind: 'post', id: p.id }, m.id);
    ok('กดถูกใจยังทำงาน (ไม่มี points_earned แล้ว)', like.liked === true);
  } finally {
    await pool.query(`DELETE FROM tr_point_transactions WHERE user_id = $1 AND reference_id = $2 AND reason IN ('comment_post', 'like_post')`, [m.id, String(p.id)]);
    await pool.query(`DELETE FROM tr_post_interactions WHERE post_id = $1`, [p.id]);
    await pool.query(`DELETE FROM tr_posts WHERE id = $1`, [p.id]);
  }

  // 3) ปลดล็อกผูกกับ id รุ่น — เปลี่ยนชื่อรุ่นแล้วสิทธิ์ไม่หาย (ข้าม trigger updated_at ตอนเปลี่ยน/คืนชื่อ)
  const g = await one(`SELECT id, label, updated_at FROM ms_generations WHERE id = 114`);
  const admin = await pool.connect();
  try {
    await admin.query(`SET session_replication_role = replica`);
    await admin.query(`UPDATE ms_generations SET label = $2 WHERE id = $1`, [g.id, `${g.label} (ทดสอบ040)`]);
    // ผู้เรียกจริงส่งชื่อโฟลเดอร์ NAS ("รุ่น 28") ไม่ใช่ชื่อรุ่นใน DB
    ok('เปลี่ยนชื่อรุ่นใน DB แล้วสมาชิก 59 ยังแท็กรูปในโฟลเดอร์ "รุ่น 28" ได้', await nasTagService.canTag(59, 'alumni', 'รุ่น 28'));
    ok('รายการรุ่นที่ปลดล็อกยังตรงกับชื่อโฟลเดอร์ "รุ่น 28"', (await galleryDbService.getUserUnlockedGenerations(59)).includes('รุ่น 28'));
  } finally {
    await admin.query(`UPDATE ms_generations SET label = $2, updated_at = $3 WHERE id = $1`, [g.id, g.label, g.updated_at]);
    await admin.query(`SET session_replication_role = origin`);
    admin.release();
  }
}

const sections: Record<string, () => Promise<void>> = { schema, app };

(async () => {
  try {
    for (const s of process.argv.slice(2)) {
      console.log(`== ${s}`);
      await sections[s]();
    }
  } catch (e) {
    failed++;
    console.log('ERROR', (e as Error).message);
  } finally {
    await pool.end();
    console.log(failed ? `RESULT: ${failed} failed` : 'RESULT: all passed');
    process.exit(failed ? 1 : 0);
  }
})();
