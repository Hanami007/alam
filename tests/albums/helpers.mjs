// Harness ของเทสต์ API อัลบั้มรูป — ยิงใส่ dev server จริง + เตรียมข้อมูลด้วย SQL บน DB ทดสอบเท่านั้น
//
// รัน: npm run test:albums   (= node --test --test-concurrency=1 "tests/albums/*.test.mjs")
// env ที่ต้องตั้ง: TEST_DATABASE_URL (DB alumni_loop_test), TEST_UPLOAD_DIR (UPLOAD_DIR ของ dev server), TEST_BASE_URL
// ต้องรันทีละไฟล์: setupFixtures() รีเซ็ตข้อมูลรุ่น 18/19 และโฟลเดอร์รูป albums ที่ทุกไฟล์ใช้ร่วมกัน
import { mkdir, readdir, rm } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import sharp from 'sharp';

export const BASE = process.env.TEST_BASE_URL || 'http://localhost:3100';
export const UPLOAD_DIR = process.env.TEST_UPLOAD_DIR;
if (!UPLOAD_DIR) throw new Error('TEST_UPLOAD_DIR is required');

const PASSWORD = 'sample1234';
const REPO_DATA_DIR = fileURLToPath(new URL('../../data', import.meta.url));
let pool;

export function db() {
  if (pool) return pool;
  const url = process.env.TEST_DATABASE_URL;
  if (!url || new URL(url).pathname !== '/alumni_loop_test') {
    throw new Error('TEST_DATABASE_URL must point at the alumni_loop_test database');
  }
  // allowExitOnIdle: ให้ node --test จบได้เองโดยไม่ต้องสั่ง pool.end() ในทุกไฟล์
  pool = new pg.Pool({ connectionString: url, allowExitOnIdle: true });
  return pool;
}

const cookies = new Map();

export async function login(email) {
  if (cookies.has(email)) return cookies.get(email);
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: email, password: PASSWORD }),
  });
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith('session_id='))?.split(';')[0];
  if (!res.ok || !cookie) throw new Error(`login failed for ${email}: ${res.status}`);
  cookies.set(email, cookie);
  return cookie;
}

export async function api(cookie, method, urlPath, body) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual',
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

/** โฟลเดอร์ที่จะถูกล้างทั้งก้อน — ยอมเฉพาะโฟลเดอร์ทดสอบ กันเผลอชี้ไปรูปจริง */
function testAlbumsDir() {
  const root = path.resolve(UPLOAD_DIR);
  const fromData = path.relative(REPO_DATA_DIR, root);
  const insideData = !fromData.startsWith('..') && !path.isAbsolute(fromData);
  if (!root.includes('album-uploads') || insideData) {
    throw new Error(`refusing to wipe albums under TEST_UPLOAD_DIR=${root}`);
  }
  return path.join(root, 'albums');
}

export async function setupFixtures() {
  const q = (text, params) => db().query(text, params);

  const { rows: gens } = await q(`SELECT id, gen_number FROM ms_generations WHERE gen_number IN (18, 19)`);
  const genA = gens.find((g) => g.gen_number === 18);
  const genB = gens.find((g) => g.gen_number === 19);
  if (!genA || !genB) throw new Error('generations 18 and 19 must exist');

  const emails = {
    member: 'sample1@sample.local',
    head: 'sample2@sample.local',
    other: 'sample3@sample.local',
    noGen: 'sample4@sample.local',
    admin: 'admin@uni.ac.th',
  };
  const generationOf = { member: genA.id, head: genA.id, other: genB.id, noGen: null };
  const users = {};
  for (const [key, email] of Object.entries(emails)) {
    const { rows } = await q(`SELECT id FROM ms_users WHERE email = $1`, [email]);
    if (rows.length === 0) throw new Error(`fixture account missing: ${email}`);
    users[key] = { id: rows[0].id, email };
  }

  // ต้องปลด Head ก่อนย้ายรุ่น: FK (leader_user_id, id) → ms_users(id, generation_id) จะไม่ยอมให้ย้าย
  const ids = Object.values(users).map((u) => u.id);
  await q(`UPDATE ms_generations SET leader_user_id = NULL WHERE leader_user_id = ANY($1) OR id = ANY($2)`, [
    ids,
    [genA.id, genB.id],
  ]);
  for (const [key, generationId] of Object.entries(generationOf)) {
    await q(`UPDATE ms_users SET generation_id = $2 WHERE id = $1`, [users[key].id, generationId]);
  }
  await q(`UPDATE ms_generations SET leader_user_id = $2 WHERE id = $1`, [genA.id, users.head.id]);

  await q(`DELETE FROM tr_photo_albums WHERE generation_id = ANY($1)`, [[genA.id, genB.id]]);
  await q(`DELETE FROM tr_content_reports WHERE target_type = 'album_photo'`);

  const albumsDir = testAlbumsDir();
  await rm(albumsDir, { recursive: true, force: true });
  await mkdir(albumsDir, { recursive: true });

  return { genA: { id: genA.id, genNumber: 18 }, genB: { id: genB.id, genNumber: 19 }, users };
}

export async function jpegDataUrl({ width, height, gps }) {
  let image = sharp({ create: { width, height, channels: 3, background: { r: 30, g: 120, b: 90 } } }).jpeg();
  if (gps) image = image.withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '18/1 47/1 0/1' } });
  return `data:image/jpeg;base64,${(await image.toBuffer()).toString('base64')}`;
}

export async function noisePngDataUrl(minBytes) {
  // พิกเซลสุ่มบีบอัดแทบไม่ได้ ไฟล์จึงไม่เล็กกว่า width*height*3
  const side = Math.ceil(Math.sqrt(minBytes / 3)) + 1;
  const png = await sharp(randomBytes(side * side * 3), { raw: { width: side, height: side, channels: 3 } })
    .png()
    .toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

export async function albumFiles() {
  const entries = await readdir(path.join(UPLOAD_DIR, 'albums'), { withFileTypes: true }).catch((err) => {
    if (err.code === 'ENOENT') return [];
    throw err;
  });
  return entries.filter((e) => e.isFile()).map((e) => e.name);
}
