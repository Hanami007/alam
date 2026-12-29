import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, db, login, setupFixtures } from './helpers.mjs';

const ALBUMS = '/api/gallery/albums';
let fx;
const who = {};

before(async () => {
  fx = await setupFixtures();
  for (const [key, user] of Object.entries(fx.users)) who[key] = await login(user.email);
});

async function create(cookie, genNumber, name, extra = {}) {
  return api(cookie, 'POST', ALBUMS, { genNumber, name, ...extra });
}

async function createOk(cookie, genNumber, name) {
  const res = await create(cookie, genNumber, name);
  assert.equal(res.status, 201, JSON.stringify(res.json));
  return res.json.album;
}

async function findAlbum(cookie, id) {
  const res = await api(cookie, 'GET', `${ALBUMS}?gen=18`);
  assert.equal(res.status, 200);
  return res.json.albums.find((a) => a.id === id);
}

async function auditCount(albumId) {
  const { rows } = await db().query(
    `SELECT count(*)::int AS n FROM tr_audit_logs WHERE action = 'delete_album' AND target_id = $1`,
    [albumId]
  );
  return rows[0].n;
}

async function insertPhoto(albumId, userId, file, { hidden = false, minutesAgo = 0 } = {}) {
  await db().query(
    `INSERT INTO tr_album_photos (album_id, uploaded_by, image_path, is_hidden, created_at)
     VALUES ($1, $2, $3, $4, now() - make_interval(mins => $5))`,
    [albumId, userId, `/api/uploads/albums/${file}`, hidden, minutesAgo]
  );
}

test('unauthenticated list is 401', async () => {
  const res = await api(null, 'GET', ALBUMS);
  assert.equal(res.status, 401);
  // 401 ของคนไม่ล็อกอินตอบโดย src/middleware.ts ก่อนถึง route
  assert.ok(res.json.error);
});

test('unauthenticated write is 401', async () => {
  assert.equal((await create(null, 18, 'x')).status, 401);
  assert.equal((await api(null, 'PATCH', `${ALBUMS}/1`, { name: 'x' })).status, 401);
  assert.equal((await api(null, 'DELETE', `${ALBUMS}/1`)).status, 401);
});

test('default generation is my own', async () => {
  const res = await api(who.member, 'GET', ALBUMS);
  assert.equal(res.status, 200);
  assert.equal(res.json.success, true);
  assert.equal(res.json.generation.genNumber, 18);
  assert.equal(res.json.generation.id, fx.genA.id);
  assert.equal(res.json.myGenNumber, 18);
  assert.equal(res.json.canCreate, true);
  // รุ่นของฉันอยู่บนสุด ที่เหลือเรียงรุ่นมากไปน้อย
  const [mine, ...rest] = res.json.generations.map((g) => g.genNumber);
  assert.equal(mine, 18);
  assert.deepEqual(rest, [...rest].sort((a, b) => b - a));
});

test('no-generation user defaults to the newest generation that has albums and cannot create', async () => {
  const older = await createOk(who.admin, 18, 'ก่อน');
  await createOk(who.admin, 19, 'หลัง');
  // อัลบั้มที่เคลื่อนไหวล่าสุดอยู่รุ่น 18 — สเปกไม่ได้ดูความเคลื่อนไหว แต่เอารุ่นใหม่สุด (gen_number มากสุด) ที่มีอัลบั้ม
  const renamed = await api(who.admin, 'PATCH', `${ALBUMS}/${older.id}`, { name: 'ก่อน แก้แล้ว' });
  assert.equal(renamed.status, 200);

  // DB ทดสอบมีอัลบั้มของรุ่นอื่นด้วย — คำนวณคำตอบด้วยกฎเดียวกับสเปก
  const { rows } = await db().query(
    `SELECT max(g.gen_number)::int AS n FROM ms_generations g
     WHERE EXISTS (SELECT 1 FROM tr_photo_albums a WHERE a.generation_id = g.id)`
  );
  const expected = rows[0].n;
  assert.ok(expected >= 19, `newest generation with albums is ${expected}`);

  const res = await api(who.noGen, 'GET', ALBUMS);
  assert.equal(res.status, 200);
  assert.equal(res.json.canCreate, false);
  assert.equal(res.json.myGenNumber, null);
  assert.equal(res.json.generation.genNumber, expected, 'newest generation that has at least one album');
  assert.equal((await create(who.noGen, 18, 'ไม่มีรุ่น')).status, 403);
});

test('unknown generation is 404 and malformed gen is 400', async () => {
  assert.equal((await api(who.member, 'GET', `${ALBUMS}?gen=9999`)).status, 404);
  assert.equal((await api(who.member, 'GET', `${ALBUMS}?gen=abc`)).status, 400);
  assert.equal((await api(who.member, 'GET', `${ALBUMS}?gen=99999999999`)).status, 400);
  assert.equal((await create(who.admin, 9999, 'x')).status, 404);
});

test('member creates album in own generation', async () => {
  const res = await create(who.member, 18, 'รับปริญญา 2559', { description: '  วันรับปริญญา  ' });
  assert.equal(res.status, 201);
  const { album } = res.json;
  assert.equal(album.name, 'รับปริญญา 2559');
  assert.equal(album.description, 'วันรับปริญญา');
  assert.equal(album.canEdit, true);
  assert.equal(album.canDelete, true);
  assert.equal(album.photoCount, 0);
  assert.equal(album.coverUrl, null);
  assert.equal(album.createdBy.id, fx.users.member.id);
  assert.ok(!Number.isNaN(Date.parse(album.updatedAt)));
});

test('member cannot create in other generation', async () => {
  const res = await create(who.member, 19, 'x');
  assert.equal(res.status, 403);
  assert.equal(res.json.success, false);
  assert.ok(res.json.error);
});

test('duplicate name ignoring case and spaces is 409', async () => {
  const res = await create(who.member, 18, '  รับปริญญา 2559 ');
  assert.equal(res.status, 409);
  assert.equal(res.json.error, 'มีอัลบั้มชื่อนี้ในรุ่นแล้ว');
  await createOk(who.member, 18, 'Trip');
  assert.equal((await create(who.member, 18, 'trip')).status, 409);
  const second = await createOk(who.member, 18, 'ทริปสอง');
  assert.equal((await api(who.member, 'PATCH', `${ALBUMS}/${second.id}`, { name: ' TRIP ' })).status, 409);
});

test('name over 60 chars is 400', async () => {
  assert.equal((await create(who.member, 18, 'ก'.repeat(61))).status, 400);
  assert.equal((await create(who.member, 18, '')).status, 400);
  assert.equal((await create(who.member, 18, '   ')).status, 400);
  assert.equal((await create(who.member, 18, undefined)).status, 400);
  assert.equal((await create(who.member, 18, 'ยาว', { description: 'ก'.repeat(201) })).status, 400);
  const ok = await createOk(who.member, 18, 'ก'.repeat(60));
  assert.equal((await api(who.member, 'PATCH', `${ALBUMS}/${ok.id}`, { name: ' ' })).status, 400);
});

test('banned words are rejected on create and rename', async () => {
  const word = 'zzqqalbumbanned';
  await db().query(`INSERT INTO ms_banned_keywords (keyword) VALUES ($1) ON CONFLICT DO NOTHING`, [word]);
  try {
    const res = await create(who.member, 18, `x ${word}`);
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'BANNED_WORDS');
    const album = await createOk(who.member, 18, 'สะอาด');
    const patched = await api(who.member, 'PATCH', `${ALBUMS}/${album.id}`, { description: word });
    assert.equal(patched.json.code, 'BANNED_WORDS');
  } finally {
    await db().query(`DELETE FROM ms_banned_keywords WHERE keyword = $1`, [word]);
  }
});

test('other generation can view but not create', async () => {
  const res = await api(who.other, 'GET', `${ALBUMS}?gen=18`);
  assert.equal(res.status, 200);
  assert.ok(res.json.albums.length >= 1);
  assert.equal(res.json.canCreate, false);
  assert.equal(res.json.myGenNumber, 19);
  assert.ok(res.json.albums.every((a) => a.canEdit === false && a.canDelete === false));
});

test('head can rename member album, other cannot', async () => {
  const album = await createOk(who.member, 18, 'ก่อนเปลี่ยนชื่อ');
  const renamed = await api(who.head, 'PATCH', `${ALBUMS}/${album.id}`, { name: ' หลังเปลี่ยนชื่อ ' });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.json.album.name, 'หลังเปลี่ยนชื่อ');
  assert.equal((await api(who.other, 'PATCH', `${ALBUMS}/${album.id}`, { name: 'แฮก' })).status, 403);
  assert.equal((await api(who.other, 'DELETE', `${ALBUMS}/${album.id}`)).status, 403);
  assert.equal((await findAlbum(who.member, album.id)).name, 'หลังเปลี่ยนชื่อ');
});

test('head of another generation cannot rename; admin renames anyone\'s album', async () => {
  const album = await createOk(who.other, 19, 'ของรุ่น 19');
  assert.equal((await api(who.head, 'PATCH', `${ALBUMS}/${album.id}`, { name: 'ข้ามรุ่น' })).status, 403);
  const res = await api(who.admin, 'PATCH', `${ALBUMS}/${album.id}`, { name: 'แอดมินแก้ให้' });
  assert.equal(res.status, 200);
  assert.equal(res.json.album.name, 'แอดมินแก้ให้');
});

test('admin creates in any generation', async () => {
  const res = await create(who.admin, 19, 'แอดมิน');
  assert.equal(res.status, 201);
  assert.equal(res.json.album.canDelete, true);
});

test('creator deletes own empty album; head deletes any with audit log', async () => {
  const mine = await createOk(who.member, 18, 'ของฉันลบเอง');
  assert.equal((await api(who.member, 'DELETE', `${ALBUMS}/${mine.id}`)).status, 200);
  assert.equal(await auditCount(mine.id), 0);
  assert.equal(await findAlbum(who.member, mine.id), undefined);

  const theirs = await createOk(who.member, 18, 'ให้หัวหน้าลบ');
  assert.equal((await api(who.head, 'DELETE', `${ALBUMS}/${theirs.id}`)).status, 200);
  assert.equal(await auditCount(theirs.id), 1);
});

test('missing or malformed album id is 404', async () => {
  for (const id of ['999999999', 'abc', '99999999999']) {
    assert.equal((await api(who.admin, 'PATCH', `${ALBUMS}/${id}`, { name: 'x' })).status, 404, id);
    assert.equal((await api(who.admin, 'DELETE', `${ALBUMS}/${id}`)).status, 404, id);
  }
});

test('creator cannot delete album holding someone else\'s photo; hidden photos excluded from count and cover', async () => {
  const album = await createOk(who.member, 18, 'มีรูป');
  await insertPhoto(album.id, fx.users.member.id, 'old.webp', { minutesAgo: 10 });
  assert.equal((await findAlbum(who.member, album.id)).canDelete, true, 'only own photos');

  await insertPhoto(album.id, fx.users.head.id, 'newer.webp', { minutesAgo: 5 });
  await insertPhoto(album.id, fx.users.member.id, 'hidden.webp', { hidden: true });
  const summary = await findAlbum(who.member, album.id);
  assert.equal(summary.photoCount, 2);
  assert.equal(summary.coverUrl, '/api/uploads/albums/newer.webp');
  assert.equal(summary.canDelete, false);
  assert.equal(summary.canEdit, true);

  assert.equal((await api(who.member, 'DELETE', `${ALBUMS}/${album.id}`)).status, 403);
  assert.equal((await api(who.admin, 'DELETE', `${ALBUMS}/${album.id}`)).status, 200);
  assert.equal(await auditCount(album.id), 1);
  const { rows } = await db().query(`SELECT count(*)::int AS n FROM tr_album_photos WHERE album_id = $1`, [album.id]);
  assert.equal(rows[0].n, 0);
});
