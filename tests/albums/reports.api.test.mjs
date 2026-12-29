import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { BASE, UPLOAD_DIR, albumFiles, api, db, jpegDataUrl, login, setupFixtures } from './helpers.mjs';

const ALBUMS = '/api/gallery/albums';
let fx;
let album;
let image;
const who = {};

const photosUrl = (albumId) => `${ALBUMS}/${albumId}/photos`;
const fileName = (photo) => photo.url.split('/').pop();

before(async () => {
  fx = await setupFixtures();
  for (const [key, user] of Object.entries(fx.users)) who[key] = await login(user.email);
  const res = await api(who.member, 'POST', ALBUMS, { genNumber: 18, name: 'รูปสำหรับรายงาน' });
  assert.equal(res.status, 201, JSON.stringify(res.json));
  album = res.json.album;
  image = await jpegDataUrl({ width: 40, height: 30 });
});

async function upload() {
  const res = await api(who.member, 'POST', photosUrl(album.id), { image });
  assert.equal(res.status, 201, JSON.stringify(res.json));
  return res.json.photo;
}

async function list(cookie) {
  const res = await api(cookie, 'GET', photosUrl(album.id));
  assert.equal(res.status, 200, JSON.stringify(res.json));
  return res.json;
}

function report(cookie, targetId) {
  return api(cookie, 'POST', '/api/reports', {
    targetType: 'album_photo',
    targetId,
    reason: 'inappropriate',
    detail: 'ไม่อยากให้ลง',
  });
}

async function reportOk(targetId) {
  const res = await report(who.other, targetId);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.success, true);
}

async function queueItem(targetId, status = 'pending') {
  const res = await api(who.admin, 'GET', `/api/admin/reports?status=${status}`);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  return res.json.items.find((i) => i.targetType === 'album_photo' && i.targetId === targetId);
}

async function resolve(targetId, action) {
  const res = await api(who.admin, 'PATCH', '/api/admin/reports', { targetType: 'album_photo', targetId, action });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  return res.json;
}

async function reportRows(targetId) {
  const { rows } = await db().query(
    `SELECT reported_by, reason, detail, status, resolved_by FROM tr_content_reports
     WHERE target_type = 'album_photo' AND target_id = $1`,
    [targetId]
  );
  return rows;
}

async function auditActions(targetId) {
  const { rows } = await db().query(
    `SELECT action FROM tr_audit_logs
     WHERE target_type = 'album_photo' AND target_id = $1 AND actor_id = $2 ORDER BY id`,
    [targetId, fx.users.admin.id]
  );
  return rows.map((r) => r.action);
}

test('other member reports a photo', async () => {
  const photo = await upload();
  await reportOk(photo.id);
  assert.deepEqual(await reportRows(photo.id), [
    {
      reported_by: fx.users.other.id,
      reason: 'inappropriate',
      detail: 'ไม่อยากให้ลง',
      status: 'pending',
      resolved_by: null,
    },
  ]);
});

test('uploader cannot report own photo', async () => {
  const photo = await upload();
  const res = await report(who.member, photo.id);
  assert.equal(res.status, 400);
  assert.equal(res.json.error, 'รายงานรูปของตัวเองไม่ได้');
  assert.deepEqual(await reportRows(photo.id), []);
});

// เหมือนรายงานโพสต์ที่ไม่มีอยู่: 400 พร้อมข้อความเดียวกัน
test('reporting a missing photo is 400', async () => {
  const res = await report(who.other, 999999);
  assert.equal(res.status, 400);
  assert.equal(res.json.error, 'ไม่พบเนื้อหาที่ต้องการรายงาน');
  assert.deepEqual(await reportRows(999999), []);
});

test('admin queue shows album photo with thumbnail', async () => {
  const photo = await upload();
  await reportOk(photo.id);

  const item = await queueItem(photo.id);
  assert.ok(item, 'item in queue');
  assert.ok(item.imageUrl.startsWith('/api/uploads/albums/'));
  assert.equal(item.imageUrl, photo.url);
  const { rows } = await db().query(`SELECT label FROM ms_generations WHERE id = $1`, [fx.genA.id]);
  assert.equal(item.preview, `รูปในอัลบั้ม "รูปสำหรับรายงาน" · ${rows[0].label}`);
  assert.equal(item.authorId, fx.users.member.id);
  assert.ok(item.authorName);
  assert.equal(item.isHidden, false);
  assert.equal(item.postId, null);
  assert.equal(item.reportCount, 1);
});

test('hidden photo excluded for members, visible to admin', async () => {
  const photo = await upload(); // ใบล่าสุด จึงเป็นปกอัลบั้ม
  await reportOk(photo.id);
  const before = (await list(who.other)).album;
  assert.equal(before.coverUrl, photo.url);

  assert.equal((await resolve(photo.id, 'hide')).status, 'hidden');
  const member = await list(who.other);
  assert.ok(!member.photos.some((p) => p.id === photo.id));
  assert.equal(member.album.photoCount, before.photoCount - 1);
  assert.notEqual(member.album.coverUrl, photo.url);
  const admin = await list(who.admin);
  assert.equal(admin.photos.find((p) => p.id === photo.id)?.isHidden, true);
  assert.equal((await reportRows(photo.id))[0].status, 'hidden');
  assert.equal((await queueItem(photo.id, 'resolved')).isHidden, true);

  await resolve(photo.id, 'unhide');
  const restored = await list(who.other);
  assert.equal(restored.photos.find((p) => p.id === photo.id)?.isHidden, false);
  assert.equal(restored.album.photoCount, before.photoCount);
  assert.equal(restored.album.coverUrl, photo.url);
  assert.deepEqual(await auditActions(photo.id), ['report_hide', 'report_unhide']);
});

test('admin dismiss keeps the photo', async () => {
  const photo = await upload();
  await reportOk(photo.id);
  assert.equal((await resolve(photo.id, 'dismiss')).status, 'dismissed');
  assert.equal((await reportRows(photo.id))[0].status, 'dismissed');
  assert.ok((await list(who.other)).photos.some((p) => p.id === photo.id));
  assert.equal(await queueItem(photo.id), undefined);
});

test('admin delete via report removes row and file', async () => {
  const photo = await upload();
  await reportOk(photo.id);
  const variant = path.join(UPLOAD_DIR, 'albums', '_w96', fileName(photo));
  assert.equal((await fetch(`${BASE}${photo.url}?w=96`, { headers: { Cookie: who.admin } })).status, 200);
  await readFile(variant);
  const updatedAt = (await list(who.admin)).album.updatedAt;

  assert.equal((await resolve(photo.id, 'delete')).status, 'deleted');

  const { rows } = await db().query(`SELECT 1 FROM tr_album_photos WHERE id = $1`, [photo.id]);
  assert.equal(rows.length, 0);
  assert.ok(!(await albumFiles()).includes(fileName(photo)));
  await assert.rejects(readFile(variant), { code: 'ENOENT' });
  assert.ok(Date.parse((await list(who.admin)).album.updatedAt) > Date.parse(updatedAt));
  const [row] = await reportRows(photo.id);
  assert.equal(row.status, 'deleted');
  assert.equal(row.resolved_by, fx.users.admin.id);
  assert.deepEqual(await auditActions(photo.id), ['report_delete']);

  const item = await queueItem(photo.id, 'resolved');
  assert.equal(item.preview, '(เนื้อหาถูกลบแล้ว)');
  assert.equal(item.imageUrl, null);
});
