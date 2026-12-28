import { randomInt } from 'crypto';
import type { PoolClient } from 'pg';
import { pool } from '@/lib/db';
import { notificationDbService } from '@/modules/notifications/services/notification.service';
import { deleteStickerFile, saveStickerFromDataUrl } from '@/lib/upload-storage';

/**
 * ละลายแต้ม — ใช้แต้มคงเหลือ (users.total_points) ซื้อดาว ฉายา และสุ่มสติกเกอร์
 * แต้มสะสมตลอดกาล (users.lifetime_points) ไม่ลด เพราะ reason ของรายการซื้อใน ms_point_reasons
 * ตั้ง counts_toward_lifetime = false (ดู migrations/1750000036000_master-code-tables.js)
 *
 * ทุกการซื้อ: BEGIN → ล็อกแถว users ของผู้ซื้อ (กันกดหลายแท็บพร้อมกันจนแต้มติดลบ) → ตรวจแต้ม →
 * บันทึกของ → บันทึกรายการแต้ม → COMMIT
 */

export const SHOP_PRICES = {
  star: 2,
  starReward: 1,
  titleCreate: 3,
  titleAgree: 1,
  titleVotesToActivate: 3,
  stickerDraw: 5,
  stickerDuplicateRefund: 1,
  /** เจ้าของคำคมลบสติกเกอร์ที่เพื่อนแปะ: จ่ายเท่าราคาหมุนตู้ และคืนให้คนแปะ 1 แต้ม */
  stickerRemove: 5,
  stickerRemoveRefund: 1,
} as const;

export type StickerRarity = 'common' | 'rare' | 'legendary';
/** โอกาสออกแต่ละระดับ (ร้อยละ) — แสดงให้ผู้ใช้เห็นตรงตามนี้ */
/** โอกาสออกของแต่ละระดับ (%) — ตั้งค่าที่ตาราง ms_sticker_rarities */
async function getStickerOdds(db: Pick<PoolClient, 'query'> = pool): Promise<Record<StickerRarity, number>> {
  const { rows } = await db.query(`SELECT code, odds_percent FROM ms_sticker_rarities ORDER BY sort_order`);
  return Object.fromEntries(rows.map((r) => [r.code, r.odds_percent])) as Record<StickerRarity, number>;
}

export const TITLE_MAX_LENGTH = 30;
const SHOP_LINK = '/shop';

/** ข้อความที่ตั้งใจให้ผู้ใช้อ่าน — route แปลงเป็น 400 */
export class ShopError extends Error {}

export interface ShopSticker {
  id: number;
  name: string;
  imageUrl: string | null;
  emoji: string | null;
  rarity: StickerRarity;
}

type PlacementRow = {
  placement_id: number;
  to_user_id: number;
  from_user_id: number;
  from_name: string | null;
  id: number;
  name: string;
  image_url: string | null;
  emoji: string | null;
  rarity: StickerRarity;
};

/**
 * สติกเกอร์บนคำคมของคนหนึ่ง 2 แบบ
 *   placements: ทีละชิ้น (ใหม่สุดก่อน) พร้อมชื่อคนแปะ — ป๊อปอัปแปะรอบการ์ด / ลบออก
 *   stickers:   รวมตามแบบพร้อมจำนวน — แถวสติกเกอร์เล็กๆ บนการ์ด
 */
export function placementsFor(rows: PlacementRow[], userId: number) {
  const mine = rows.filter((r) => r.to_user_id === userId);
  const placements = mine.map((r) => ({
    ...mapSticker(r),
    placementId: r.placement_id,
    fromUserId: r.from_user_id,
    fromName: r.from_name,
  }));
  const grouped = new Map<number, ReturnType<typeof mapSticker> & { count: number }>();
  for (const r of [...mine].reverse()) {
    const g = grouped.get(r.id);
    if (g) g.count++;
    else grouped.set(r.id, { ...mapSticker(r), count: 1 });
  }
  return { placements, stickers: [...grouped.values()] };
}

async function lockBalance(client: PoolClient, userId: number): Promise<{ balance: number; name: string }> {
  const { rows } = await client.query(
    `SELECT total_points, name FROM ms_users WHERE id = $1 AND status = 'approved' FOR UPDATE`,
    [userId]
  );
  if (rows.length === 0) throw new ShopError('ไม่พบบัญชีผู้ใช้ หรือบัญชียังไม่ได้รับการอนุมัติ');
  return { balance: rows[0].total_points ?? 0, name: rows[0].name };
}

function assertAfford(balance: number, cost: number) {
  if (balance < cost) throw new ShopError(`แต้มไม่พอ ต้องใช้ ${cost} แต้ม (คุณมี ${balance} แต้ม)`);
}

async function addLedger(client: PoolClient, userId: number, points: number, reason: string, referenceId: number) {
  await client.query(`INSERT INTO tr_point_transactions (user_id, points, reason, reference_id) VALUES ($1, $2, $3, $4)`, [
    userId,
    points,
    reason,
    String(referenceId),
  ]);
}

async function inTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** แจ้งเตือนไม่ใช่ส่วนหลักของการซื้อ — ส่งไม่ผ่านก็ไม่ทำให้การซื้อล้ม */
async function notify(userId: number, type: string, title: string, message: string, referenceId: number, link = SHOP_LINK) {
  try {
    await notificationDbService.createNotification(userId, type, title, message, link, String(referenceId));
  } catch (err) {
    console.error('[ShopService] notification error:', err);
  }
}

/** เจ้าของคำคมต้องเผยแพร่หนังสือรุ่นแล้วและมีคำคม */
async function assertQuoteOwner(client: PoolClient, userId: number): Promise<string> {
  const { rows } = await client.query(
    `SELECT name FROM ms_users
     WHERE id = $1 AND status = 'approved' AND yearbook_published AND COALESCE(TRIM(bio), '') <> ''`,
    [userId]
  );
  // ใช้ร่วมกันทั้งให้ดาว ตั้งฉายา และแปะสติกเกอร์ — บอกเป็น "หนังสือรุ่น" ให้ตรงกับหน้าเว็บ
  if (rows.length === 0) throw new ShopError('ไม่พบหนังสือรุ่นของเพื่อนคนนี้ หรือเพื่อนยังไม่ได้เผยแพร่');
  return rows[0].name;
}

function mapSticker(r: { id: number; name: string; image_url: string | null; emoji: string | null; rarity: StickerRarity }): ShopSticker {
  return { id: r.id, name: r.name, imageUrl: r.image_url, emoji: r.emoji, rarity: r.rarity };
}

export class ShopService {
  /** ข้อมูลทั้งหน้าละลายแต้มในครั้งเดียว */
  async getOverview(viewerId: number) {
    const [wallet, quotes, stars, myStarsToday, titles, votes, quoteStickers, ranking, catalog, myStickers, history] =
      await Promise.all([
      pool.query(`SELECT total_points, lifetime_points FROM ms_users WHERE id = $1`, [viewerId]),
      pool.query(
        `SELECT u.id, u.name, u.avatar_url, u.bio AS quote, gen.label AS generation
         FROM ms_users u
         LEFT JOIN ms_generations gen ON gen.id = u.generation_id
         WHERE u.status = 'approved' AND u.yearbook_published AND COALESCE(TRIM(u.bio), '') <> ''
         ORDER BY u.updated_at DESC NULLS LAST, u.id DESC
         LIMIT 200`
      ),
      pool.query(`SELECT receiver_id, COUNT(*)::int AS count FROM tr_quote_stars GROUP BY receiver_id`),
      pool.query(
        `SELECT receiver_id FROM tr_quote_stars
         WHERE giver_id = $1 AND given_on = (now() AT TIME ZONE 'Asia/Bangkok')::date`,
        [viewerId]
      ),
      pool.query(
        `SELECT t.id, t.owner_id, t.created_by, t.label, t.status, t.is_featured, t.created_at,
                c.name AS created_by_name,
                (SELECT COUNT(*)::int FROM tr_title_votes v WHERE v.title_id = t.id) AS vote_count
         FROM tr_user_titles t
         LEFT JOIN ms_users c ON c.id = t.created_by
         WHERE t.status <> 'removed'
         ORDER BY t.created_at`
      ),
      pool.query(`SELECT title_id FROM tr_title_votes WHERE voter_id = $1`, [viewerId]),
      // สติกเกอร์ที่แปะบนคำคม ทีละชิ้น (รู้ว่าใครแปะ — ใช้ลบออกและโชว์ชื่อคนแปะ) ใหม่สุดก่อน
      pool.query(
        `SELECT qs.id AS placement_id, qs.to_user_id, qs.from_user_id, f.name AS from_name,
                s.id, s.name, s.image_url, s.emoji, s.rarity
         FROM tr_quote_stickers qs
         JOIN ms_stickers s ON s.id = qs.sticker_id
         LEFT JOIN ms_users f ON f.id = qs.from_user_id
         ORDER BY qs.created_at DESC, qs.id DESC`
      ),
      // ดาวเด่นประจำ CS — ทั้งสาขา นับตลอดกาล
      pool.query(
        `SELECT u.id, u.name, u.avatar_url, gen.label AS generation, COUNT(*)::int AS stars
         FROM tr_quote_stars s
         JOIN ms_users u ON u.id = s.receiver_id AND u.status = 'approved'
         LEFT JOIN ms_generations gen ON gen.id = u.generation_id
         GROUP BY u.id, u.name, u.avatar_url, gen.label
         ORDER BY stars DESC, MIN(s.created_at)
         LIMIT 10`
      ),
      pool.query(`SELECT id, name, image_url, emoji, rarity FROM ms_stickers WHERE is_active ORDER BY id`),
      // แถวอยู่ = เคยสุ่มได้ (นับว่าสะสมแล้วในอัลบั้ม) · quantity = ชิ้นที่เหลือใช้ได้ (migration 053)
      pool.query(`SELECT us.sticker_id, us.quantity FROM tr_user_stickers us WHERE us.user_id = $1`, [viewerId]),
      // ประวัติแต้มล่าสุดของผู้ใช้ (ให้เห็นว่าแต้มมาจากไหน/ใช้ไปกับอะไร)
      pool.query(
        `SELECT id, points, reason, created_at FROM tr_point_transactions
         WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 30`,
        [viewerId]
      ),
    ]);

    const votedTitleIds = new Set(votes.rows.map((r) => r.title_id));
    // คนที่เห็นด้วยกับแต่ละฉายา (แถบเสียงแบบรูปเพื่อน) เรียงตามลำดับที่กด
    const { rows: voterRows } = await pool.query(
      `SELECT v.title_id, u.id, u.name, u.avatar_url
       FROM tr_title_votes v JOIN ms_users u ON u.id = v.voter_id
       ORDER BY v.created_at, v.voter_id`
    );
    const votersOf = new Map<number, { userId: number; name: string; avatarUrl: string | null }[]>();
    for (const v of voterRows) {
      votersOf.set(v.title_id, [...(votersOf.get(v.title_id) ?? []), { userId: v.id, name: v.name, avatarUrl: v.avatar_url }]);
    }
    const starredToday = new Set(myStarsToday.rows.map((r) => r.receiver_id));

    const quoteCards = quotes.rows.map((q) => {
      const userTitles = titles.rows
        .filter((t) => t.owner_id === q.id)
        .map((t) => ({
          id: t.id,
          label: t.label,
          status: t.status as 'pending' | 'active',
          isFeatured: t.is_featured,
          voteCount: t.vote_count,
          createdByName: t.created_by_name,
          createdByMe: t.created_by === viewerId,
          votedByMe: votedTitleIds.has(t.id),
          voters: votersOf.get(t.id) ?? [],
          // มูลค่า = แต้มทั้งหมดที่คนใช้ไปกับฉายานี้ (ตั้ง 3 + เห็นด้วยคนละ 1) = ค่าลบออก
          value: SHOP_PRICES.titleCreate + t.vote_count * SHOP_PRICES.titleAgree,
        }));
      return {
        userId: q.id,
        name: q.name,
        avatarUrl: q.avatar_url,
        generation: q.generation,
        quote: q.quote,
        isMine: q.id === viewerId,
        totalStars: stars.rows.find((s) => s.receiver_id === q.id)?.count ?? 0,
        starredToday: starredToday.has(q.id),
        titles: userTitles,
        ...placementsFor(quoteStickers.rows, q.id),
      };
    });

    const quantityOf = new Map<number, number>(myStickers.rows.map((r) => [r.sticker_id, r.quantity]));
    // สติกเกอร์ที่ปิดไปแล้วแต่ยังมีในคลัง ยังต้องแสดงในคลังให้ใช้ได้
    const inactiveOwnedIds = myStickers.rows.map((r) => r.sticker_id).filter((id) => !catalog.rows.some((c) => c.id === id));
    const inactiveOwned = inactiveOwnedIds.length
      ? (await pool.query(`SELECT id, name, image_url, emoji, rarity FROM ms_stickers WHERE id = ANY($1::int[])`, [inactiveOwnedIds])).rows
      : [];

    return {
      wallet: { balance: wallet.rows[0]?.total_points ?? 0, lifetime: wallet.rows[0]?.lifetime_points ?? 0 },
      history: history.rows.map((h) => ({
        id: h.id,
        points: h.points,
        reason: h.reason,
        createdAt: h.created_at,
      })),
      prices: SHOP_PRICES,
      odds: await getStickerOdds(),
      quotes: quoteCards,
      ranking: ranking.rows.map((r, i) => ({
        rank: i + 1,
        userId: r.id,
        name: r.name,
        avatarUrl: r.avatar_url,
        generation: r.generation,
        stars: r.stars,
      })),
      album: [...catalog.rows.map((s) => ({ ...s, active: true })), ...inactiveOwned.map((s) => ({ ...s, active: false }))].map((s) => ({
        ...mapSticker(s),
        active: s.active,
        owned: quantityOf.has(s.id),
        quantity: quantityOf.get(s.id) ?? 0,
      })),
    };
  }

  /** สติกเกอร์ที่ยังเหลือใช้ได้ (quantity > 0) พร้อมจำนวนชิ้น — กล่องเลือกสติกเกอร์ตอนคอมเมนต์หน้าฟีด */
  async getMyUsableStickers(userId: number) {
    const { rows } = await pool.query(
      `SELECT s.id, s.name, s.image_url, s.emoji, s.rarity, us.quantity
       FROM tr_user_stickers us JOIN ms_stickers s ON s.id = us.sticker_id
       WHERE us.user_id = $1 AND us.quantity > 0
       ORDER BY s.id`,
      [userId]
    );
    return rows.map((r) => ({ ...mapSticker(r), quantity: r.quantity as number }));
  }

  // ─── ส่วนที่ 1 · ดาวให้คำคม ────────────────────────────────────────

  async giveStar(giverId: number, receiverId: number) {
    if (giverId === receiverId) throw new ShopError('ให้ดาวคำคมของตัวเองไม่ได้');

    const result = await inTransaction(async (client) => {
      const giver = await lockBalance(client, giverId);
      await assertQuoteOwner(client, receiverId);
      assertAfford(giver.balance, SHOP_PRICES.star);
      const { rows } = await client.query(
        `INSERT INTO tr_quote_stars (giver_id, receiver_id) VALUES ($1, $2)
         ON CONFLICT ON CONSTRAINT tr_quote_stars_once_per_day_uq DO NOTHING
         RETURNING id`,
        [giverId, receiverId]
      );
      if (rows.length === 0) throw new ShopError('วันนี้ให้ดาวคำคมนี้แล้ว พรุ่งนี้ให้ได้อีก');
      const starId = rows[0].id;
      await addLedger(client, giverId, -SHOP_PRICES.star, 'shop_star', starId);
      // เจ้าของคำคมได้แต้ม — ไม่ขึ้นต้น shop_ จึงนับเป็นแต้มสะสมด้วย
      await addLedger(client, receiverId, SHOP_PRICES.starReward, 'star_received', starId);
      return { starId, giverName: giver.name };
    });

    await notify(
      receiverId,
      'shop_star',
      'คำคมของคุณได้ดาว',
      `${result.giverName} ให้ดาวกับคำคมของคุณ (+${SHOP_PRICES.starReward} แต้ม)`,
      result.starId
    );
    return { starId: result.starId };
  }

  // ─── ส่วนที่ 2 · ฉายาจากเพื่อน ─────────────────────────────────────

  async createTitle(creatorId: number, ownerId: number, rawLabel: string) {
    const label = rawLabel.trim().replace(/\s+/g, ' ');
    if (!label) throw new ShopError('กรุณาพิมพ์ฉายา');
    if (label.length > TITLE_MAX_LENGTH) throw new ShopError(`ฉายาต้องไม่เกิน ${TITLE_MAX_LENGTH} ตัวอักษร`);
    if (creatorId === ownerId) throw new ShopError('ตั้งฉายาให้ตัวเองไม่ได้ ให้เพื่อนตั้งให้นะ');

    const result = await inTransaction(async (client) => {
      const creator = await lockBalance(client, creatorId);
      await assertQuoteOwner(client, ownerId);
      assertAfford(creator.balance, SHOP_PRICES.titleCreate);
      const { rows: existing } = await client.query(
        `SELECT status FROM tr_user_titles WHERE owner_id = $1 AND lower(label) = lower($2)`,
        [ownerId, label]
      );
      if (existing.length > 0) {
        throw new ShopError(
          existing[0].status === 'removed'
            ? 'เจ้าของลบฉายานี้ไปแล้ว ตั้งซ้ำไม่ได้'
            : 'ฉายานี้มีอยู่แล้ว กดเห็นด้วยแทนได้เลย'
        );
      }
      const { rows } = await client.query(
        `INSERT INTO tr_user_titles (owner_id, created_by, label) VALUES ($1, $2, $3) RETURNING id`,
        [ownerId, creatorId, label]
      );
      await addLedger(client, creatorId, -SHOP_PRICES.titleCreate, 'shop_title_create', rows[0].id);
      return { titleId: rows[0].id as number, creatorName: creator.name };
    });

    await notify(
      ownerId,
      'shop_title',
      'เพื่อนตั้งฉายาให้คุณ',
      `${result.creatorName} ตั้งฉายาให้คุณว่า "${label}" ถ้าเพื่อนเห็นด้วยครบ ${SHOP_PRICES.titleVotesToActivate} คนจะติดตัว`,
      result.titleId
    );
    return { titleId: result.titleId };
  }

  async agreeTitle(voterId: number, titleId: number) {
    const result = await inTransaction(async (client) => {
      const voter = await lockBalance(client, voterId);
      // ล็อกแถวฉายา — กันคนที่ 3 และ 4 กดพร้อมกันแล้วนับเปิดใช้ซ้ำ
      const { rows: found } = await client.query(
        `SELECT owner_id, created_by, label, status FROM tr_user_titles WHERE id = $1 FOR UPDATE`,
        [titleId]
      );
      if (found.length === 0 || found[0].status === 'removed') throw new ShopError('ไม่พบฉายานี้ อาจถูกลบไปแล้ว');
      const title = found[0];
      if (title.owner_id === voterId) throw new ShopError('เห็นด้วยกับฉายาของตัวเองไม่ได้');
      if (title.created_by === voterId) throw new ShopError('คุณเป็นคนตั้งฉายานี้ ให้เพื่อนคนอื่นช่วยกดเห็นด้วย');
      assertAfford(voter.balance, SHOP_PRICES.titleAgree);

      const { rows: inserted } = await client.query(
        `INSERT INTO tr_title_votes (title_id, voter_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING title_id`,
        [titleId, voterId]
      );
      if (inserted.length === 0) throw new ShopError('คุณเห็นด้วยกับฉายานี้แล้ว');
      await addLedger(client, voterId, -SHOP_PRICES.titleAgree, 'shop_title_agree', titleId);

      const { rows: countRows } = await client.query(`SELECT COUNT(*)::int AS n FROM tr_title_votes WHERE title_id = $1`, [titleId]);
      const voteCount: number = countRows[0].n;
      // ติดตัวแล้วยังกดเห็นด้วยต่อได้ — เสียงที่เพิ่มใช้จัดอันดับฉายาในหนังสือรุ่น (และเพิ่มมูลค่าตอนลบ)
      const activated = title.status === 'pending' && voteCount >= SHOP_PRICES.titleVotesToActivate;
      if (activated) {
        await client.query(`UPDATE tr_user_titles SET status = 'active', activated_at = now() WHERE id = $1`, [titleId]);
      }
      return { ownerId: title.owner_id as number, label: title.label as string, voteCount, activated };
    });

    if (result.activated) {
      await notify(
        result.ownerId,
        'shop_title',
        'ฉายาใหม่ติดตัวคุณแล้ว',
        `เพื่อนเห็นด้วยครบ ${SHOP_PRICES.titleVotesToActivate} คน ฉายา "${result.label}" ติดตัวคุณแล้ว เลือกโชว์บนการ์ดคำคมได้`,
        titleId
      );
    }
    return { voteCount: result.voteCount, activated: result.activated };
  }

  /** เจ้าของลบฉายา — จ่ายแต้มเท่ามูลค่าฉายา (แต้มทั้งหมดที่เพื่อนใช้ไปกับมัน) */
  async removeTitle(ownerId: number, titleId: number) {
    return inTransaction(async (client) => {
      const owner = await lockBalance(client, ownerId);
      const { rows: found } = await client.query(
        `SELECT owner_id, status FROM tr_user_titles WHERE id = $1 FOR UPDATE`,
        [titleId]
      );
      if (found.length === 0 || found[0].status === 'removed') throw new ShopError('ไม่พบฉายานี้ อาจถูกลบไปแล้ว');
      if (found[0].owner_id !== ownerId) throw new ShopError('ลบได้เฉพาะฉายาของตัวเองเท่านั้น');
      const { rows: countRows } = await client.query(`SELECT COUNT(*)::int AS n FROM tr_title_votes WHERE title_id = $1`, [titleId]);
      const cost = SHOP_PRICES.titleCreate + countRows[0].n * SHOP_PRICES.titleAgree;
      assertAfford(owner.balance, cost);
      await client.query(
        `UPDATE tr_user_titles SET status = 'removed', removed_at = now(), is_featured = false WHERE id = $1`,
        [titleId]
      );
      await addLedger(client, ownerId, -cost, 'shop_title_remove', titleId);
      return { cost };
    });
  }

  /** เลือกฉายาที่ติดตัวแล้ว 1 อันมาโชว์บนการ์ด (ส่ง titleId = null เพื่อเลิกโชว์) */
  async featureTitle(ownerId: number, titleId: number | null) {
    return inTransaction(async (client) => {
      if (titleId !== null) {
        const { rows } = await client.query(
          `SELECT 1 FROM tr_user_titles WHERE id = $1 AND owner_id = $2 AND status = 'active'`,
          [titleId, ownerId]
        );
        if (rows.length === 0) throw new ShopError('เลือกโชว์ได้เฉพาะฉายาของตัวเองที่ติดตัวแล้ว');
      }
      await client.query(`UPDATE tr_user_titles SET is_featured = false WHERE owner_id = $1 AND is_featured`, [ownerId]);
      if (titleId !== null) {
        await client.query(`UPDATE tr_user_titles SET is_featured = true WHERE id = $1`, [titleId]);
      }
      return { titleId };
    });
  }

  // ─── ส่วนที่ 3 · ตู้สุ่มสติกเกอร์ ────────────────────────────────────

  async drawSticker(userId: number) {
    return (await this.drawStickers(userId, 1)).results[0];
  }

  /**
   * สุ่มหลายครั้งรวด (1 หรือ 10) ใน transaction เดียว — ราคา = ราคาสุ่ม × จำนวนครั้ง (ไม่มีส่วนลด)
   * ต้องมีแต้มพอทั้งก้อนก่อนเริ่ม · แต่ละครั้งบันทึกเหมือนสุ่มทีละครั้งทุกอย่าง (tr_sticker_draws + รายการแต้ม
   * + ได้ซ้ำคืนแต้ม) · ได้แบบเดียวกันซ้ำในชุดเดียวกัน ครั้งหลังนับเป็น "ได้ซ้ำ" เหมือนกดทีละครั้ง
   */
  async drawStickers(userId: number, count: 1 | 10) {
    return inTransaction(async (client) => {
      const user = await lockBalance(client, userId);
      assertAfford(user.balance, SHOP_PRICES.stickerDraw * count);
      const { rows: catalog } = await client.query(
        `SELECT id, name, image_url, emoji, rarity FROM ms_stickers WHERE is_active`
      );
      if (catalog.length === 0) throw new ShopError('ตู้ยังไม่มีสติกเกอร์ รอแอดมินเติมก่อนนะ');

      // สุ่มระดับตามโอกาสที่ประกาศไว้ — ระดับที่ยังไม่มีสติกเกอร์ตัดออกแล้วเกลี่ยโอกาสที่เหลือ
      const odds = await getStickerOdds(client);
      const tiers = (Object.keys(odds) as StickerRarity[]).filter((r) => catalog.some((s) => s.rarity === r));
      const totalWeight = tiers.reduce((sum, r) => sum + odds[r], 0);

      const results: { sticker: ShopSticker; isDuplicate: boolean; refund: number; quantity: number }[] = [];
      for (let i = 0; i < count; i++) {
        let roll = randomInt(totalWeight);
        let rarity = tiers[0];
        for (const r of tiers) {
          if (roll < odds[r]) {
            rarity = r;
            break;
          }
          roll -= odds[r];
        }
        const pool_ = catalog.filter((s) => s.rarity === rarity);
        const sticker = pool_[randomInt(pool_.length)];
        results.push(await this.recordDraw(client, userId, sticker));
      }
      return {
        results,
        cost: SHOP_PRICES.stickerDraw * count,
        refund: results.reduce((sum, r) => sum + r.refund, 0),
      };
    });
  }

  /** บันทึกผลสุ่ม 1 ครั้ง: ประวัติสุ่ม + เพิ่มชิ้นในคลัง + หักแต้ม (+ คืนแต้มถ้าได้ซ้ำ) */
  private async recordDraw(
    client: PoolClient,
    userId: number,
    sticker: { id: number; name: string; image_url: string | null; emoji: string | null; rarity: StickerRarity }
  ) {
    const { rows: ownedRows } = await client.query(
      `SELECT 1 FROM tr_user_stickers WHERE user_id = $1 AND sticker_id = $2 FOR UPDATE`,
      [userId, sticker.id]
    );
    const isDuplicate = ownedRows.length > 0;

    const { rows: draw } = await client.query(
      `INSERT INTO tr_sticker_draws (user_id, sticker_id, is_duplicate) VALUES ($1, $2, $3) RETURNING id`,
      [userId, sticker.id, isDuplicate]
    );
    // ได้ซ้ำเก็บซ้อนเป็นจำนวนชิ้น (migration 053) — ใช้จนหมดแล้วสุ่มได้อีกก็กลับมามีชิ้นใช้
    const { rows: stack } = await client.query(
      `INSERT INTO tr_user_stickers (user_id, sticker_id, total_obtained, quantity) VALUES ($1, $2, 1, 1)
       ON CONFLICT (user_id, sticker_id)
       DO UPDATE SET total_obtained = tr_user_stickers.total_obtained + 1,
                     quantity = tr_user_stickers.quantity + 1,
                     last_obtained_at = now()
       RETURNING quantity`,
      [userId, sticker.id]
    );
    await addLedger(client, userId, -SHOP_PRICES.stickerDraw, 'shop_sticker_draw', draw[0].id);
    // ได้ซ้ำ (เคยสุ่มได้แบบนี้แล้ว) ได้ทั้งชิ้นเพิ่มและคืน 1 แต้ม — ผู้ใช้เลือกให้คงการคืนแต้มไว้ (15 ธ.ค. 2569)
    if (isDuplicate) {
      await addLedger(client, userId, SHOP_PRICES.stickerDuplicateRefund, 'shop_sticker_refund', draw[0].id);
    }
    return {
      sticker: mapSticker(sticker),
      isDuplicate,
      refund: isDuplicate ? SHOP_PRICES.stickerDuplicateRefund : 0,
      quantity: stack[0].quantity as number,
    };
  }

  /**
   * ใช้สติกเกอร์ 1 ชิ้น (คอมเมนต์ในฟีด / แปะในหนังสือรุ่นเพื่อน) — ใช้แล้วหมดไป (migration 053)
   * ต้องเรียกใน transaction เดียวกับการบันทึก: บันทึกไม่สำเร็จ → ROLLBACK ชิ้นก็คืนเอง
   * หักแบบมีเงื่อนไข quantity > 0 ในคำสั่งเดียว — กดใช้ชิ้นสุดท้ายพร้อมกัน 2 ที่ได้แค่ที่เดียว
   */
  async consumeSticker(client: PoolClient, userId: number, stickerId: number) {
    const { rows } = await client.query(
      `UPDATE tr_user_stickers SET quantity = quantity - 1
       WHERE user_id = $1 AND sticker_id = $2 AND quantity > 0
       RETURNING quantity`,
      [userId, stickerId]
    );
    if (rows.length === 0) {
      const { rows: everOwned } = await client.query(
        `SELECT 1 FROM tr_user_stickers WHERE user_id = $1 AND sticker_id = $2`,
        [userId, stickerId]
      );
      throw new ShopError(
        everOwned.length > 0
          ? 'สติกเกอร์นี้ใช้หมดแล้ว สุ่มเพิ่มได้ที่เมนูละลายแต้ม'
          : 'คุณยังไม่มีสติกเกอร์นี้ ลองสุ่มที่เมนูละลายแต้ม'
      );
    }
    const { rows: sticker } = await client.query(`SELECT id, name, image_url, emoji, rarity FROM ms_stickers WHERE id = $1`, [stickerId]);
    return { sticker: mapSticker(sticker[0]), remaining: rows[0].quantity as number };
  }

  /**
   * เจ้าของคำคมลบสติกเกอร์ที่เพื่อนแปะ 1 ชิ้น — จ่าย 5 แต้ม คืนให้คนแปะ 1 แต้ม (กติกาเดียวกับลบฉายา: ต้องเสียแต้ม)
   * ไม่แจ้งเตือนคนแปะ (ไม่ให้เสียความรู้สึก) · เห็นได้จากประวัติแต้มของเขาว่าได้คืน 1 แต้ม
   */
  async removeQuoteSticker(ownerId: number, placementId: number) {
    return inTransaction(async (client) => {
      const owner = await lockBalance(client, ownerId);
      const { rows } = await client.query(
        `SELECT qs.to_user_id, qs.from_user_id, s.name
         FROM tr_quote_stickers qs JOIN ms_stickers s ON s.id = qs.sticker_id
         WHERE qs.id = $1 FOR UPDATE OF qs`,
        [placementId]
      );
      if (rows.length === 0) throw new ShopError('ไม่พบสติกเกอร์นี้ อาจถูกลบไปแล้ว');
      if (rows[0].to_user_id !== ownerId) throw new ShopError('ลบได้เฉพาะสติกเกอร์ในหนังสือรุ่นของตัวเองเท่านั้น');
      assertAfford(owner.balance, SHOP_PRICES.stickerRemove);

      await client.query(`DELETE FROM tr_quote_stickers WHERE id = $1`, [placementId]);
      await addLedger(client, ownerId, -SHOP_PRICES.stickerRemove, 'shop_sticker_remove', placementId);
      // คืนให้คนแปะ (ms_point_reasons ตั้ง counts_toward_lifetime = false → ไม่นับเป็นแต้มสะสม ดู migration 045)
      // บัญชีคนแปะถูกลบไปแล้วก็ข้าม
      const { rows: from } = await client.query(`SELECT 1 FROM ms_users WHERE id = $1`, [rows[0].from_user_id]);
      if (from.length > 0) {
        await addLedger(client, rows[0].from_user_id, SHOP_PRICES.stickerRemoveRefund, 'shop_sticker_remove_refund', placementId);
      }
      return { cost: SHOP_PRICES.stickerRemove, stickerName: rows[0].name as string };
    });
  }

  async stickOnQuote(fromUserId: number, toUserId: number, stickerId: number) {
    if (fromUserId === toUserId) throw new ShopError('แปะสติกเกอร์ได้เฉพาะในหนังสือรุ่นของเพื่อน');
    const result = await inTransaction(async (client) => {
      const from = await lockBalance(client, fromUserId);
      await assertQuoteOwner(client, toUserId);
      // ใช้ 1 ชิ้นต่อการแปะ 1 ครั้ง — แปะได้ตามจำนวนชิ้น แบบเดิมให้เพื่อนคนเดิมซ้ำได้ (migration 053 ยกเลิก UNIQUE เดิม)
      const { sticker, remaining } = await this.consumeSticker(client, fromUserId, stickerId);
      const { rows } = await client.query(
        `INSERT INTO tr_quote_stickers (sticker_id, from_user_id, to_user_id) VALUES ($1, $2, $3) RETURNING id`,
        [stickerId, fromUserId, toUserId]
      );
      return { id: rows[0].id as number, fromName: from.name, sticker, remaining };
    });
    // กดแจ้งเตือน → เปิดป๊อปอัปคำคมของตัวเองในหนังสือรุ่น (เห็นสติกเกอร์ที่ถูกแปะทันที)
    await notify(
      toUserId,
      'shop_sticker',
      'มีคนแปะสติกเกอร์ในหนังสือรุ่นของคุณ',
      `${result.fromName} แปะสติกเกอร์ ${result.sticker.emoji ?? ''} ${result.sticker.name} ในหนังสือรุ่นของคุณ · กดเพื่อดู`.replace(/\s+/g, ' '),
      result.id,
      `/search?user=${toUserId}`
    );
    return { sticker: result.sticker, remaining: result.remaining };
  }
}

/** แอดมินจัดการสติกเกอร์ในตู้ (ms_stickers) */
export class StickerAdminService {
  async list() {
    const { rows } = await pool.query(
      `SELECT s.id, s.name, s.image_url, s.emoji, s.rarity, s.is_active, s.created_at,
              (SELECT COUNT(*)::int FROM tr_sticker_draws d WHERE d.sticker_id = s.id) AS draw_count,
              (SELECT COUNT(*)::int FROM tr_user_stickers us WHERE us.sticker_id = s.id) AS owner_count
       FROM ms_stickers s
       ORDER BY s.is_active DESC, CASE s.rarity WHEN 'common' THEN 1 WHEN 'rare' THEN 2 ELSE 3 END, s.id`
    );
    return rows.map((r) => ({
      ...mapSticker(r),
      isActive: r.is_active,
      drawCount: r.draw_count,
      ownerCount: r.owner_count,
    }));
  }

  private validate(name: string, rarity: string) {
    if (!name.trim()) throw new ShopError('กรุณาตั้งชื่อสติกเกอร์');
    if (name.trim().length > 50) throw new ShopError('ชื่อสติกเกอร์ต้องไม่เกิน 50 ตัวอักษร');
    if (!['common', 'rare', 'legendary'].includes(rarity)) throw new ShopError('ระดับสติกเกอร์ไม่ถูกต้อง');
  }

  private async audit(adminId: number, action: string, stickerId: number) {
    try {
      await pool.query(`INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id) VALUES ($1, $2, 'sticker', $3)`, [
        adminId,
        action,
        stickerId,
      ]);
    } catch {
      // audit ไม่ใช่ส่วนหลัก
    }
  }

  async create(adminId: number, data: { name: string; rarity: string; image?: string; emoji?: string }) {
    this.validate(data.name, data.rarity);
    const emoji = data.emoji?.trim().slice(0, 16) || null;
    if (!data.image && !emoji) throw new ShopError('ใส่รูปหรืออีโมจิอย่างน้อยหนึ่งอย่าง');
    let imageUrl: string | null = null;
    if (data.image) {
      try {
        imageUrl = await saveStickerFromDataUrl(data.image);
      } catch (err) {
        throw new ShopError((err as Error).message);
      }
    }
    const { rows } = await pool.query(
      `INSERT INTO ms_stickers (name, image_url, emoji, rarity, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [data.name.trim(), imageUrl, emoji, data.rarity, adminId]
    );
    await this.audit(adminId, 'create_sticker', rows[0].id);
    return { id: rows[0].id as number };
  }

  async update(
    adminId: number,
    id: number,
    data: { name?: string; rarity?: string; isActive?: boolean; image?: string }
  ) {
    const { rows: found } = await pool.query(`SELECT name, rarity, image_url FROM ms_stickers WHERE id = $1`, [id]);
    if (found.length === 0) throw new ShopError('ไม่พบสติกเกอร์นี้');
    const name = data.name ?? found[0].name;
    const rarity = data.rarity ?? found[0].rarity;
    this.validate(name, rarity);
    let imageUrl: string | null = found[0].image_url;
    if (data.image) {
      try {
        imageUrl = await saveStickerFromDataUrl(data.image);
      } catch (err) {
        throw new ShopError((err as Error).message);
      }
    }
    await pool.query(
      `UPDATE ms_stickers SET name = $2, rarity = $3, image_url = $4, is_active = COALESCE($5, is_active) WHERE id = $1`,
      [id, name.trim(), rarity, imageUrl, data.isActive ?? null]
    );
    // เปลี่ยนรูปแล้วลบไฟล์เดิม (ทุกที่อ้างผ่าน sticker_id จึงเปลี่ยนตามทันที)
    if (data.image && found[0].image_url && found[0].image_url !== imageUrl) await deleteStickerFile(found[0].image_url);
    await this.audit(adminId, data.isActive === false ? 'disable_sticker' : 'update_sticker', id);
    return { id };
  }

  /** ลบได้เฉพาะสติกเกอร์ที่ยังไม่มีใครสุ่มได้ — มีคนได้แล้วให้ปิดการสุ่มแทน (ของในคลังยังอยู่) */
  async remove(adminId: number, id: number) {
    const { rows } = await pool.query(
      `SELECT image_url, (SELECT COUNT(*)::int FROM tr_sticker_draws WHERE sticker_id = $1) AS draws
       FROM ms_stickers WHERE id = $1`,
      [id]
    );
    if (rows.length === 0) throw new ShopError('ไม่พบสติกเกอร์นี้');
    if (rows[0].draws > 0) throw new ShopError('มีคนสุ่มได้สติกเกอร์นี้แล้ว ลบไม่ได้ ให้ปิดการสุ่มแทน');
    await pool.query(`DELETE FROM ms_stickers WHERE id = $1`, [id]);
    await deleteStickerFile(rows[0].image_url);
    await this.audit(adminId, 'delete_sticker', id);
    return { id };
  }
}

export const shopService = new ShopService();
export const stickerAdminService = new StickerAdminService();
