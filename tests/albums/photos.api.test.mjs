import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  BASE,
  UPLOAD_DIR,
  albumFiles,
  api,
  db,
  jpegDataUrl,
  login,
  noisePngDataUrl,
  setupFixtures,
} from './helpers.mjs';

const ALBUMS = '/api/gallery/albums';
const DAILY_CAP = 'วันนี้เพิ่มรูปครบ 100 รูปแล้ว ลองใหม่พรุ่งนี้';
let fx;
let album;
let small;
const who = {};

const photosUrl = (albumId) => `${ALBUMS}/${albumId}/photos`;
const photoUrl = (photoId) => `/api/gallery/album-photos/${photoId}`;
const fileName = (photo) => photo.url.split('/').pop();

before(async () => {
  fx = await setupFixtures();
  for (const [key, user] of Object.entries(fx.users)) who[key] = await login(user.email);
  album = await createAlbum(who.member, 'รูปทดสอบ');
  small = await jpegDataUrl({ width: 40, height: 30 });
});

async function createAlbum(cookie, name) {
  const res = await api(cookie, 'POST', ALBUMS, { genNumber: 18, name });
  assert.equal(res.status, 201, JSON.stringify(res.json));
  return res.json.album;
}

async function upload(cookie, albumId, image = small) {
  return api(cookie, 'POST', photosUrl(albumId), { image });
}

async function uploadOk(cookie, albumId, image) {
  const res = await upload(cookie, albumId, image);
  assert.equal(res.status, 201, JSON.stringify(res.json));
  return res.json.photo;
}

async function list(cookie, albumId, query = '') {
  const res = await api(cookie, 'GET', `${photosUrl(albumId)}${query}`);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  return res.json;
}

// แถวปลอมสำหรับดันให้ถึงเพดาน — ผู้เรียกต้องลบด้วย clearSeeded() เสมอ
async function seed(albumId, userId, n) {
  await db().query(
    `INSERT INTO tr_album_photos (album_id, uploaded_by, image_path)
     SELECT $1, $2, '/api/uploads/albums/seed-' || i FROM generate_series(1, $3::int) AS i`,
    [albumId, userId, n]
  );
}

async function clearSeeded() {
  await db().query(`DELETE FROM tr_album_photos WHERE image_path LIKE '/api/uploads/albums/seed-%'`);
}

async function todayCount(userId) {
  const { rows } = await db().query(
    `SELECT count(*)::int AS n FROM tr_album_photos WHERE uploaded_by = $1
       AND created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok')`,
    [userId]
  );
  return rows[0].n;
}

async function auditRows(action, targetId) {
  const { rows } = await db().query(
    `SELECT actor_id, target_type, metadata FROM tr_audit_logs WHERE action = $1 AND target_id = $2`,
    [action, targetId]
  );
  return rows;
}

async function report(photoId, userId) {
  const { rows } = await db().query(
    `INSERT INTO tr_content_reports (target_type, target_id, reported_by, reason)
     VALUES ('album_photo', $1, $2, 'spam') RETURNING id`,
    [photoId, userId]
  );
  return rows[0].id;
}

async function reportRow(id) {
  const { rows } = await db().query(
    `SELECT status, resolved_by, resolved_at FROM tr_content_reports WHERE id = $1`,
    [id]
  );
  return rows[0];
}

test('unauthenticated photo requests are 401', async () => {
  assert.equal((await api(null, 'GET', photosUrl(album.id))).status, 401);
  assert.equal((await upload(null, album.id)).status, 401);
  assert.equal((await api(null, 'DELETE', photoUrl(1))).status, 401);
});

test('member uploads a photo; stored file is webp ≤2048px without EXIF', async () => {
  const input = await jpegDataUrl({ width: 3000, height: 2000, gps: true });
  assert.ok((await sharp(Buffer.from(input.split(',')[1], 'base64')).metadata()).exif, 'input carries EXIF');

  const photo = await uploadOk(who.member, album.id, input);
  assert.match(photo.url, /^\/api\/uploads\/albums\/[a-f0-9-]{36}\.webp$/);
  assert.equal(photo.width, 2048);
  assert.equal(photo.height, 1365);
  assert.equal(photo.uploadedBy.id, fx.users.member.id);
  assert.equal(photo.isHidden, false);
  assert.equal(photo.canDelete, true);
  assert.equal(photo.canReport, false);

  const stored = await readFile(path.join(UPLOAD_DIR, 'albums', fileName(photo)));
  const meta = await sharp(stored).metadata();
  assert.equal(meta.format, 'webp');
  assert.ok(Math.max(meta.width, meta.height) <= 2048);
  assert.equal(meta.exif, undefined);
  const { rows } = await db().query(`SELECT size_bytes FROM tr_album_photos WHERE id = $1`, [photo.id]);
  assert.equal(rows[0].size_bytes, stored.length);
});

// private: Cloudflare ต้องไม่เก็บไว้ที่ edge — ไม่งั้นใครมี URL ก็ได้รูป (รวมรูปที่ซ่อน/ลบแล้ว) โดยไม่ต้องล็อกอิน
test('served file is private and immutable', async () => {
  const photo = await uploadOk(who.member, album.id, await jpegDataUrl({ width: 800, height: 600 }));
  const headers = { Cookie: who.other };
  for (const url of [photo.url, `${photo.url}?w=384`]) {
    const res = await fetch(BASE + url, { headers });
    assert.equal(res.status, 200, url);
    assert.equal(res.headers.get('content-type'), 'image/webp');
    assert.match(res.headers.get('cache-control'), /^private\b/, url);
    assert.match(res.headers.get('cache-control'), /immutable/);
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    assert.equal(meta.width, url.includes('?w=') ? 384 : 800);
  }
  const missing = await fetch(`${BASE}/api/uploads/albums/00000000-0000-0000-0000-000000000000.webp`, { headers });
  assert.equal(missing.status, 404);
});

test('unauthenticated file request is 401', async () => {
  const photo = await uploadOk(who.member, album.id);
  assert.ok((await albumFiles()).includes(fileName(photo)), 'file exists on disk');
  for (const url of [photo.url, `${photo.url}?w=384`]) {
    const res = await fetch(BASE + url, { redirect: 'manual' });
    assert.equal(res.status, 401, url);
    assert.notEqual(res.headers.get('content-type'), 'image/webp', url);
  }
});

test('other generation cannot upload', async () => {
  const before = await albumFiles();
  const res = await upload(who.other, album.id);
  assert.equal(res.status, 403);
  assert.equal(res.json.success, false);
  assert.deepEqual(await albumFiles(), before);
});

test('over 2MB is 400', async () => {
  const res = await upload(who.member, album.id, await noisePngDataUrl(2.2 * 1024 * 1024));
  assert.equal(res.status, 400);
  assert.equal(res.json.error, 'รูปต้องมีขนาดไม่เกิน 2MB ต่อรูป (หลังย่อ)');
});

test('image over 25 megapixels is 400 and leaves no file', async () => {
  // PNG สีพื้น 6000×5000 = 30 ล้านพิกเซล แต่ไฟล์แค่ไม่กี่ร้อย KB (ผ่านเพดาน 2MB)
  const png = await sharp({ create: { width: 6000, height: 5000, channels: 3, background: { r: 200, g: 40, b: 40 } } })
    .png()
    .toBuffer();
  assert.ok(png.length < 2 * 1024 * 1024, `fixture is small (${png.length} bytes)`);
  const before = await albumFiles();
  const res = await upload(who.member, album.id, `data:image/png;base64,${png.toString('base64')}`);
  assert.equal(res.status, 400, JSON.stringify(res.json));
  assert.equal(res.json.success, false);
  assert.equal(res.json.error, 'รูปมีความละเอียดสูงเกินไป');
  assert.deepEqual(await albumFiles(), before);
});

test('non-image data is 400', async () => {
  const res = await upload(who.member, album.id, 'data:image/png;base64,' + Buffer.from('hello').toString('base64'));
  assert.equal(res.status, 400);
  assert.equal(res.json.error, 'ไม่สามารถอ่านไฟล์รูปภาพนี้ได้');

  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>';
  const unsupported = [
    'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
    `data:image/png;base64,${Buffer.from(svg).toString('base64')}`, // ปลอม prefix
    null,
    123,
  ];
  for (const image of unsupported) {
    const bad = await upload(who.member, album.id, image);
    assert.equal(bad.status, 400, String(image));
    assert.equal(bad.json.error, 'รองรับเฉพาะรูป JPG, PNG หรือ WebP');
  }
});

test('upload to deleted album leaves no file', async () => {
  const before = await albumFiles();
  for (const id of [999999, 'abc']) assert.equal((await upload(who.member, id)).status, 404);
  assert.deepEqual(await albumFiles(), before);
});

test('daily cap is 429 and leaves no file', async () => {
  try {
    await seed(album.id, fx.users.member.id, 100);
    const before = await albumFiles();
    const res = await upload(who.member, album.id);
    assert.equal(res.status, 429);
    assert.equal(res.json.error, DAILY_CAP);
    assert.deepEqual(await albumFiles(), before);
    // เช็กเพดานก่อนถอดรหัสรูป — ส่งของที่ไม่ใช่รูปก็ยังได้ 429 ไม่ใช่ 400 จากการอ่านรูป
    const junk = await upload(who.member, album.id, `data:image/png;base64,${Buffer.from('hello').toString('base64')}`);
    assert.equal(junk.status, 429);
    assert.equal(junk.json.error, DAILY_CAP);
  } finally {
    await clearSeeded();
  }
});

test('concurrent uploads at daily cap admit exactly one', async () => {
  // คนละอัลบั้ม เพื่อพิสูจน์ล็อกรายคน ไม่ใช่แค่ล็อกแถวอัลบั้ม
  const targets = [];
  for (const name of ['พร้อมกัน 1', 'พร้อมกัน 2', 'พร้อมกัน 3']) targets.push(await createAlbum(who.member, name));
  try {
    await seed(album.id, fx.users.member.id, 99 - (await todayCount(fx.users.member.id)));
    assert.equal(await todayCount(fx.users.member.id), 99);
    const before = await albumFiles();
    const results = await Promise.all(targets.map((t) => upload(who.member, t.id)));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 429, 429]);
    assert.equal(await todayCount(fx.users.member.id), 100);
    assert.equal((await albumFiles()).length, before.length + 1);
  } finally {
    await clearSeeded();
  }
});

test('album full is 409 and leaves no file', async () => {
  const full = await createAlbum(who.member, 'เต็ม');
  try {
    await seed(full.id, fx.users.head.id, 500);
    const before = await albumFiles();
    const res = await upload(who.member, full.id);
    assert.equal(res.status, 409);
    assert.equal(res.json.error, 'อัลบั้มนี้มีรูปครบ 500 รูปแล้ว');
    assert.deepEqual(await albumFiles(), before);
    // เช็กก่อนถอดรหัสรูป (ไม่เสีย CPU กับรูปที่ยังไงก็เข้าไม่ได้)
    const junk = await upload(who.member, full.id, `data:image/png;base64,${Buffer.from('hello').toString('base64')}`);
    assert.equal(junk.status, 409);

    const last = await list(who.member, full.id, '?page=9');
    assert.equal(last.total, 500);
    assert.equal(last.photos.length, 500 - 8 * 60);
  } finally {
    await clearSeeded();
  }
});

test('upload bumps album updatedAt, count and cover', async () => {
  const target = await createAlbum(who.member, 'ปก');
  const photo = await uploadOk(who.member, target.id);
  const { album: summary } = await list(who.member, target.id);
  assert.equal(summary.photoCount, 1);
  assert.equal(summary.coverUrl, photo.url);
  assert.ok(Date.parse(summary.updatedAt) > Date.parse(target.updatedAt));
});

test('deleting a photo bumps album updatedAt', async () => {
  const target = await createAlbum(who.member, 'ลบแล้วเลื่อนเวลา');
  const photo = await uploadOk(who.member, target.id);
  // อ่านเป็นข้อความ — Date ของ JS ตัดไมโครวินาทีทิ้ง
  const { rows: before } = await db().query(`SELECT updated_at::text AS t FROM tr_photo_albums WHERE id = $1`, [
    target.id,
  ]);
  assert.equal((await api(who.member, 'DELETE', photoUrl(photo.id))).status, 200);
  const { rows } = await db().query(
    `SELECT updated_at > $2::timestamptz AS advanced FROM tr_photo_albums WHERE id = $1`,
    [target.id, before[0].t]
  );
  assert.equal(rows[0].advanced, true);
});

test('list returns photos in upload order with permissions', async () => {
  const target = await createAlbum(who.member, 'ลำดับ');
  const first = await uploadOk(who.member, target.id);
  const second = await uploadOk(who.member, target.id);

  const other = await list(who.other, target.id);
  assert.equal(other.success, true);
  assert.equal(other.canUpload, false);
  assert.equal(other.page, 1);
  assert.equal(other.pageSize, 60);
  assert.equal(other.total, 2);
  assert.equal(other.album.id, target.id);
  assert.equal(other.album.generation.genNumber, 18);
  assert.ok(other.album.generation.label);
  assert.deepEqual(other.photos.map((p) => p.id), [first.id, second.id]);
  assert.ok(other.photos.every((p) => p.canDelete === false && p.canReport === true));

  const mine = await list(who.member, target.id);
  assert.equal(mine.canUpload, true);
  assert.ok(mine.photos.every((p) => p.canDelete === true && p.canReport === false));
  assert.ok((await list(who.head, target.id)).photos.every((p) => p.canDelete && p.canReport));
  assert.equal((await list(who.admin, target.id)).canUpload, true);

  assert.equal((await api(who.member, 'GET', photosUrl(999999))).status, 404);
  assert.equal((await api(who.member, 'GET', `${photosUrl(target.id)}?page=0`)).status, 400);
  assert.equal((await api(who.member, 'GET', `${photosUrl(target.id)}?page=abc`)).status, 400);

  await db().query(`UPDATE tr_album_photos SET is_hidden = true WHERE id = $1`, [first.id]);
  const member = await list(who.member, target.id);
  assert.deepEqual(member.photos.map((p) => p.id), [second.id]);
  assert.equal(member.total, 1);
  const admin = await list(who.admin, target.id);
  assert.deepEqual(admin.photos.map((p) => p.isHidden), [true, false]);
  assert.equal(admin.total, 2);
});

test('member cannot delete others\' photo; head can, with audit', async () => {
  const photo = await uploadOk(who.member, album.id);
  assert.equal((await api(who.other, 'DELETE', photoUrl(photo.id))).status, 403);
  assert.ok((await albumFiles()).includes(fileName(photo)));

  // รูปย่อต้องหายไปพร้อมต้นฉบับ
  assert.equal((await fetch(`${BASE}${photo.url}?w=96`, { headers: { Cookie: who.head } })).status, 200);
  const variant = path.join(UPLOAD_DIR, 'albums', '_w96', fileName(photo));
  await readFile(variant);

  assert.equal((await api(who.head, 'DELETE', photoUrl(photo.id))).status, 200);
  assert.ok(!(await albumFiles()).includes(fileName(photo)));
  await assert.rejects(readFile(variant), { code: 'ENOENT' });

  const rows = await auditRows('delete_album_photo', photo.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].actor_id, fx.users.head.id);
  assert.equal(rows[0].target_type, 'album_photo');
  assert.deepEqual(rows[0].metadata, { albumId: album.id, uploadedBy: fx.users.member.id });

  assert.equal((await api(who.head, 'DELETE', photoUrl(photo.id))).status, 404);
  assert.equal((await api(who.head, 'DELETE', photoUrl('abc'))).status, 404);
});

test('deleting a photo closes its pending reports', async () => {
  const photo = await uploadOk(who.member, album.id);
  const reportId = await report(photo.id, fx.users.other.id);
  assert.equal((await api(who.member, 'DELETE', photoUrl(photo.id))).status, 200);
  const row = await reportRow(reportId);
  assert.equal(row.status, 'deleted');
  assert.equal(row.resolved_by, fx.users.member.id);
  assert.ok(row.resolved_at);
  assert.equal((await auditRows('delete_album_photo', photo.id)).length, 0, 'own photo is not audited');
});

test('moved member loses upload but keeps own delete', async () => {
  const photo = await uploadOk(who.member, album.id);
  const move = (genId) =>
    db().query(`UPDATE ms_users SET generation_id = $2 WHERE id = $1`, [fx.users.member.id, genId]);
  try {
    await move(fx.genB.id);
    assert.equal((await upload(who.member, album.id)).status, 403);
    assert.equal((await list(who.member, album.id)).canUpload, false);
    assert.equal((await api(who.member, 'DELETE', photoUrl(photo.id))).status, 200);
  } finally {
    await move(fx.genA.id);
  }
});

test('deleting an album removes its files and closes reports', async () => {
  const target = await createAlbum(who.member, 'จะลบทั้งอัลบั้ม');
  const photos = [await uploadOk(who.member, target.id), await uploadOk(who.member, target.id)];
  const reportId = await report(photos[0].id, fx.users.other.id);
  assert.equal((await api(who.head, 'DELETE', `${ALBUMS}/${target.id}`)).status, 200);
  const files = await albumFiles();
  for (const photo of photos) assert.ok(!files.includes(fileName(photo)));
  const row = await reportRow(reportId);
  assert.equal(row.status, 'deleted');
  assert.equal(row.resolved_by, fx.users.head.id);
});

test('head deleting own album containing a member\'s photo writes audit row', async () => {
  const target = await createAlbum(who.head, 'ของหัวหน้า');
  await uploadOk(who.member, target.id);
  assert.equal((await api(who.head, 'DELETE', `${ALBUMS}/${target.id}`)).status, 200);
  const rows = await auditRows('delete_album', target.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].actor_id, fx.users.head.id);

  const own = await createAlbum(who.head, 'ของหัวหน้าล้วน');
  await uploadOk(who.head, own.id);
  assert.equal((await api(who.head, 'DELETE', `${ALBUMS}/${own.id}`)).status, 200);
  assert.equal((await auditRows('delete_album', own.id)).length, 0);
});
