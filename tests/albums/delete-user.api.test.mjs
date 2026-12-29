import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { albumFiles, api, db, jpegDataUrl, login, setupFixtures } from './helpers.mjs';

const ALBUMS = '/api/gallery/albums';
const TEMP_EMAIL = 'albumtemp@sample.local';
let fx;

const q = (text, params) => db().query(text, params);
const removeTemp = () => q(`DELETE FROM ms_users WHERE email = $1`, [TEMP_EMAIL]);
const fileName = (photo) => photo.url.split('/').pop();

before(async () => {
  fx = await setupFixtures();
  await removeTemp();
});

after(removeTemp);

async function createAlbum(cookie, name) {
  const res = await api(cookie, 'POST', ALBUMS, { genNumber: 18, name });
  assert.equal(res.status, 201, JSON.stringify(res.json));
  return res.json.album;
}

async function upload(cookie, albumId, image) {
  const res = await api(cookie, 'POST', `${ALBUMS}/${albumId}/photos`, { image });
  assert.equal(res.status, 201, JSON.stringify(res.json));
  return res.json.photo;
}

async function albumRow(id) {
  const { rows } = await q(`SELECT created_by, updated_at FROM tr_photo_albums WHERE id = $1`, [id]);
  return rows[0];
}

test('admin deleting a user removes their photos, files and emptied albums', async () => {
  const { rows } = await q(
    `INSERT INTO ms_users (name, email, password_hash, status, generation_id)
     SELECT 'Album Temp', $1, password_hash, 'approved', $2 FROM ms_users WHERE email = $3
     RETURNING id`,
    [TEMP_EMAIL, fx.genA.id, fx.users.member.email]
  );
  const tempId = rows[0].id;
  const [temp, member, admin] = [
    await login(TEMP_EMAIL),
    await login(fx.users.member.email),
    await login(fx.users.admin.email),
  ];
  const image = await jpegDataUrl({ width: 40, height: 30 });

  const x = await createAlbum(temp, 'ของบัญชีชั่วคราว มีรูปเพื่อน');
  const tempPhotos = [await upload(temp, x.id, image), await upload(temp, x.id, image)];
  const memberPhoto = await upload(member, x.id, image);
  const y = await createAlbum(temp, 'ของบัญชีชั่วคราว ว่าง');
  const z = await createAlbum(member, 'ของสมาชิก ว่าง');
  const w = await createAlbum(member, 'ของสมาชิก มีแต่รูปบัญชีชั่วคราว');
  tempPhotos.push(await upload(temp, w.id, image));
  // อัลบั้มของสมาชิก (created_by ไม่ถูก SET NULL) ที่เสียรูปไปบางรูป — updated_at ต้องเลื่อนเพราะการลบรูปเท่านั้น
  const v = await createAlbum(member, 'ของสมาชิก มีรูปเพื่อนปน');
  const memberPhotoInV = await upload(member, v.id, image);
  tempPhotos.push(await upload(temp, v.id, image));
  const { rows: vBefore } = await q(`SELECT updated_at::text AS t FROM tr_photo_albums WHERE id = $1`, [v.id]);

  const report = await q(
    `INSERT INTO tr_content_reports (target_type, target_id, reported_by, reason)
     VALUES ('album_photo', $1, $2, 'spam') RETURNING id`,
    [tempPhotos[0].id, fx.users.other.id]
  );
  const before = await albumRow(x.id);

  const res = await api(admin, 'DELETE', `/api/admin/users?id=${tempId}`);
  assert.equal(res.status, 200, JSON.stringify(res.json));

  const left = await q(`SELECT id FROM tr_album_photos WHERE id = ANY($1)`, [tempPhotos.map((p) => p.id)]);
  assert.deepEqual(left.rows, [], 'temp user photo rows removed');
  const files = await albumFiles();
  for (const photo of tempPhotos) assert.ok(!files.includes(fileName(photo)), 'temp user file removed');

  const xAfter = await albumRow(x.id);
  assert.ok(xAfter, 'album with another member photo remains');
  assert.equal(xAfter.created_by, null);
  // X เลื่อนเพราะ ON DELETE SET NULL ของ created_by ด้วย (trigger updated_at) — ตัวพิสูจน์จริงคืออัลบั้ม V ด้านล่าง
  assert.ok(xAfter.updated_at > before.updated_at, 'affected album updated_at bumped');

  const vPhotos = await q(`SELECT id FROM tr_album_photos WHERE album_id = $1`, [v.id]);
  assert.deepEqual(vPhotos.rows, [{ id: memberPhotoInV.id }], "member's album keeps only the member photo");
  const vAfter = await q(
    `SELECT created_by, updated_at > $2::timestamptz AS advanced FROM tr_photo_albums WHERE id = $1`,
    [v.id, vBefore[0].t]
  );
  assert.equal(vAfter.rows[0].created_by, fx.users.member.id);
  assert.equal(vAfter.rows[0].advanced, true, "member's album updated_at bumped by losing the temp user's photo");
  const xPhotos = await q(`SELECT id, uploaded_by FROM tr_album_photos WHERE album_id = $1`, [x.id]);
  assert.deepEqual(xPhotos.rows, [{ id: memberPhoto.id, uploaded_by: fx.users.member.id }]);
  assert.ok(files.includes(fileName(memberPhoto)), 'member file intact');

  assert.equal(await albumRow(y.id), undefined, 'own empty album deleted');
  assert.equal(await albumRow(w.id), undefined, 'album emptied by the deletion deleted');
  assert.ok(await albumRow(z.id), "another member's empty album remains");

  const closed = await q(`SELECT status, resolved_by, resolved_at FROM tr_content_reports WHERE id = $1`, [
    report.rows[0].id,
  ]);
  assert.equal(closed.rows[0].status, 'deleted');
  assert.equal(closed.rows[0].resolved_by, fx.users.admin.id);
  assert.ok(closed.rows[0].resolved_at);
});
