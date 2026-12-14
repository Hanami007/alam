#!/usr/bin/env node
/**
 * นำเข้าสติกเกอร์ทีละหลายรูปจากโฟลเดอร์ (แทนการอัปโหลดทีละรูปในแท็บสติกเกอร์ของแอดมิน)
 *
 * โฟลเดอร์ต้องมี stickers.json:
 *   [{ "file": "01.png", "name": "สู้ ๆ นะ!", "rarity": "common" }, ...]   (rarity ไม่ใส่ = common)
 *
 * แปลงรูปแบบเดียวกับ saveStickerFromDataUrl (src/lib/upload-storage.ts):
 *   webp จัตุรัส 512px พื้นโปร่งใส คุณภาพ 88 → <UPLOAD_DIR>/stickers/<uuid>.webp
 * ชื่อซ้ำกับสติกเกอร์ที่มีอยู่แล้ว = ข้าม จึงรันซ้ำได้ไม่เกิดของซ้ำ
 *
 * ในเครื่อง (ใช้ DATABASE_URL หรือ PGHOST/PGUSER/... ):
 *   node scripts/import-stickers.mjs data/sticker-import [--dry-run]
 *
 * บนเซิร์ฟเวอร์ (วางโฟลเดอร์ไว้ที่ ~/sticker-import แล้วรันใน ~/alam):
 *   docker compose -f docker-compose.prod.yml --env-file .env run --rm \
 *     -v "$HOME/sticker-import:/import:ro" --entrypoint node migrate \
 *     scripts/import-stickers.mjs /import
 */
import { chown, mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import pg from 'pg';
import sharp from 'sharp';

const STICKER_SIDE = 512;
const MAX_STICKER_BYTES = 2 * 1024 * 1024;
const STICKER_URL_PREFIX = '/api/uploads/stickers/';
const UPLOAD_ROOT = process.env.UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads');
const STICKER_DIR = path.join(UPLOAD_ROOT, 'stickers');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const sourceDir = args.find((a) => !a.startsWith('--'));
if (!sourceDir) {
  console.error('ใช้งาน: node scripts/import-stickers.mjs <โฟลเดอร์ที่มี stickers.json> [--dry-run]');
  process.exit(1);
}

const manifest = JSON.parse(await readFile(path.join(sourceDir, 'stickers.json'), 'utf8'));
if (!Array.isArray(manifest) || manifest.length === 0) {
  console.error('stickers.json ต้องเป็น array ที่มีอย่างน้อย 1 รายการ');
  process.exit(1);
}

const pool = new pg.Pool(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {});

// container migrate รันเป็น root แต่แอปรันเป็น uid 1001 → ไฟล์ที่สร้างต้องเป็นของเจ้าของเดียวกับโฟลเดอร์ uploads
// ไม่งั้นแอดมินอัปโหลดสติกเกอร์ใหม่ในโฟลเดอร์ที่ root สร้างไม่ได้
const owner = process.getuid?.() === 0 ? await stat(UPLOAD_ROOT).then((s) => ({ uid: s.uid, gid: s.gid })) : null;
const fixOwner = async (p) => {
  if (owner) await chown(p, owner.uid, owner.gid);
};

try {
  const { rows: rarityRows } = await pool.query('SELECT code FROM ms_sticker_rarities');
  const rarities = new Set(rarityRows.map((r) => r.code));
  const { rows: existingRows } = await pool.query('SELECT name FROM ms_stickers');
  const existing = new Set(existingRows.map((r) => r.name));

  if (!dryRun) {
    await mkdir(STICKER_DIR, { recursive: true });
    await fixOwner(STICKER_DIR);
  }

  let added = 0;
  let skipped = 0;
  const failed = [];

  for (const item of manifest) {
    const name = String(item.name ?? '').trim();
    const rarity = item.rarity ?? 'common';
    const label = `${item.file} "${name}"`;
    try {
      if (!name || name.length > 50) throw new Error('ชื่อต้องมี 1–50 ตัวอักษร');
      if (!rarities.has(rarity)) throw new Error(`ระดับ "${rarity}" ไม่มีในระบบ`);
      if (existing.has(name)) {
        console.log(`ข้าม   ${label} (มีชื่อนี้อยู่แล้ว)`);
        skipped++;
        continue;
      }
      const buffer = await readFile(path.join(sourceDir, item.file));
      if (buffer.length > MAX_STICKER_BYTES) throw new Error('ไฟล์ใหญ่เกิน 2MB');
      const output = await sharp(buffer)
        .rotate()
        .resize(STICKER_SIDE, STICKER_SIDE, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 88 })
        .toBuffer();

      if (dryRun) {
        console.log(`ผ่าน   ${label} [${rarity}] ${Math.round(output.length / 1024)}KB`);
        added++;
        continue;
      }

      const fileName = `${randomUUID()}.webp`;
      const filePath = path.join(STICKER_DIR, fileName);
      await writeFile(filePath, output);
      await fixOwner(filePath);
      try {
        await pool.query('INSERT INTO ms_stickers (name, image_url, rarity) VALUES ($1, $2, $3)', [
          name,
          `${STICKER_URL_PREFIX}${fileName}`,
          rarity,
        ]);
      } catch (err) {
        await unlink(filePath).catch(() => {});
        throw err;
      }
      existing.add(name);
      console.log(`เพิ่ม  ${label} [${rarity}]`);
      added++;
    } catch (err) {
      console.error(`ล้ม    ${label}: ${err.message}`);
      failed.push(label);
    }
  }

  console.log(`\n${dryRun ? '[dry-run] ' : ''}เพิ่ม ${added} | ข้าม ${skipped} | ล้ม ${failed.length}`);
  if (failed.length) process.exitCode = 1;
} finally {
  await pool.end();
}
