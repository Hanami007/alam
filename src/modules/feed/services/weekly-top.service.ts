import { pool } from '@/lib/db';
import type { PoolClient } from 'pg';

/**
 * โพสต์ยอดนิยมประจำสัปดาห์ (migration 060 — ผู้ใช้สั่ง 24 ธ.ค. 2569)
 *
 * กติกา:
 * - นับเฉพาะ "ถูกใจที่กดในสัปดาห์นั้น" (จันทร์ 00:00 – อาทิตย์ 23:59 เวลาไทย) ไม่ใช่ยอดสะสมของโพสต์
 *   → โพสต์เก่าที่เคยได้ถูกใจเยอะไม่ได้เปรียบ (ไม่มีโพสต์ค้ำฟ้า) และโพสต์ที่ลงวันอาทิตย์ยังได้ยอดต่อในสัปดาห์ถัดไป
 * - ไม่นับถูกใจของเจ้าของโพสต์เอง · ต้องได้อย่างน้อย MIN_LIKES · ไม่นับโพสต์ของแอดมิน
 * - โพสต์และโพลแข่งด้วยกัน · 1 คนได้อันดับเดียว (เอาโพสต์ที่ดีที่สุดของคนนั้น)
 * - ยอดเท่ากัน → โพสต์ที่ลงก่อนชนะ
 * - ปิดรอบครั้งเดียว: ยกเลิกถูกใจภายหลังไม่หักแต้มคืน
 *
 * เว็บไม่มี cron → ปิดรอบแบบ lazy: คำขอแรกหลังสิ้นสัปดาห์เรียก ensureFinalized()
 * ล็อกด้วย advisory lock + unique index ใน DB กันปิดรอบซ้ำ/แจกแต้มซ้ำเมื่อมีคำขอพร้อมกัน
 */

export const WEEKLY_PRIZES = [30, 20, 10] as const;
export const MIN_LIKES = 3;
/** โบนัสโพสต์/โพลแรกของสมาชิก (ให้ใน feed.service submitPostRequest) */
export const FIRST_POST_BONUS = 20;
const MAX_CATCH_UP_WEEKS = 8;
const LOCK_KEY = 60_001; // pg_advisory_xact_lock — ค่าคงที่เฉพาะงานนี้
const SETTING_KEY = 'weekly_top_finalized_through';

export interface WeeklyTopEntry {
  rank: number;
  userId: number;
  name: string;
  avatar: string | null;
  generation: string | null;
  kind: 'post' | 'poll';
  targetId: number | null;
  title: string;
  likes: number;
  points: number;
}

export interface WeeklyTopBoard {
  /** วันจันทร์ของสัปดาห์นี้ (YYYY-MM-DD เวลาไทย) */
  weekStart: string;
  /** เวลาปิดรอบสัปดาห์นี้ (ISO) */
  endsAt: string;
  current: WeeklyTopEntry[];
  lastWeek: WeeklyTopEntry[];
  prizes: readonly number[];
  minLikes: number;
  /** แต้มโบนัสโพสต์แรกที่ยังรับได้: FIRST_POST_BONUS = ยังไม่เคยโพสต์ · 0 = รับไปแล้ว · null = ไม่มีสิทธิ์ (แอดมิน/ไม่ได้ล็อกอิน) */
  firstPostBonus: number | null;
}

/** อันดับของสัปดาห์ที่เริ่ม $1 (date, วันจันทร์เวลาไทย) — ใช้ทั้งตอนแสดงสด และตอนปิดรอบ */
const RANKING_SQL = `
  WITH bounds AS (
    SELECT ($1::date)::timestamp AT TIME ZONE 'Asia/Bangkok' AS starts,
           ($1::date + 7)::timestamp AT TIME ZONE 'Asia/Bangkok' AS ends
  ), items AS (
    SELECT CASE WHEN p.id IS NOT NULL THEN 'post' ELSE 'poll' END AS kind,
           COALESCE(p.id, pl.id) AS target_id,
           COALESCE(p.requested_by, p.published_by, pl.author_id) AS author_id,
           COALESCE(p.title, pl.question) AS title,
           COALESCE(p.published_at, p.created_at, pl.created_at) AS published_at,
           pi.user_id AS liker_id
    FROM tr_post_interactions pi
    CROSS JOIN bounds b
    LEFT JOIN tr_posts p ON p.id = pi.post_id AND NOT p.is_hidden AND p.status IN ('published', 'approved')
    LEFT JOIN tr_polls pl ON pl.id = pi.poll_id AND NOT pl.is_hidden
    WHERE pi.type = 'reaction' AND pi.created_at >= b.starts AND pi.created_at < b.ends
      AND (p.id IS NOT NULL OR pl.id IS NOT NULL)
  ), counted AS (
    SELECT kind, target_id, author_id, title, published_at, COUNT(*)::int AS likes
    FROM items
    WHERE liker_id <> author_id
    GROUP BY kind, target_id, author_id, title, published_at
  ), best AS (
    SELECT DISTINCT ON (c.author_id) c.*
    FROM counted c
    JOIN ms_users u ON u.id = c.author_id AND u.role <> 'admin' AND u.status = 'approved'
    WHERE c.likes >= ${MIN_LIKES}
    ORDER BY c.author_id, c.likes DESC, c.published_at ASC
  )
  SELECT b.kind, b.target_id, b.author_id, b.title, b.likes,
         u.name, u.avatar_url, g.label AS generation
  FROM best b
  JOIN ms_users u ON u.id = b.author_id
  LEFT JOIN ms_generations g ON g.id = u.generation_id
  ORDER BY b.likes DESC, b.published_at ASC
  LIMIT ${WEEKLY_PRIZES.length}`;

type RankRow = {
  kind: 'post' | 'poll';
  target_id: number;
  author_id: number;
  title: string;
  likes: number;
  name: string;
  avatar_url: string | null;
  generation: string | null;
};

const toEntry = (r: RankRow, i: number): WeeklyTopEntry => ({
  rank: i + 1,
  userId: r.author_id,
  name: r.name,
  avatar: r.avatar_url,
  generation: r.generation,
  kind: r.kind,
  targetId: r.target_id,
  title: r.title,
  likes: r.likes,
  points: WEEKLY_PRIZES[i],
});

export class WeeklyTopService {
  /** วันจันทร์ล่าสุดที่รู้ว่าปิดรอบแล้ว (ต่อ process) — ข้ามการเข้า DB เมื่อสัปดาห์ยังไม่เปลี่ยน */
  private finalizedThrough: string | null = null;

  /** วันจันทร์ของสัปดาห์นี้และสัปดาห์ที่แล้ว (เวลาไทย) */
  private async weekStarts(client: PoolClient | typeof pool = pool) {
    const { rows } = await client.query(
      `SELECT to_char(w, 'YYYY-MM-DD') AS current, to_char(w - 7, 'YYYY-MM-DD') AS last,
              to_char(((w + 7)::timestamp AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS ends_at
       FROM (SELECT date_trunc('week', now() AT TIME ZONE 'Asia/Bangkok')::date AS w) x`
    );
    return rows[0] as { current: string; last: string; ends_at: string };
  }

  /** ปิดรอบทุกสัปดาห์ที่จบแล้วแต่ยังไม่ได้ปิด (สูงสุด MAX_CATCH_UP_WEEKS สัปดาห์ล่าสุด) */
  async ensureFinalized(): Promise<void> {
    const { last } = await this.weekStarts();
    if (this.finalizedThrough && this.finalizedThrough >= last) return;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
      const { rows: setting } = await client.query(`SELECT value FROM sys_settings WHERE key = $1`, [SETTING_KEY]);
      const done: string | null = setting[0]?.value ?? null;
      if (done && done >= last) {
        await client.query('COMMIT');
        this.finalizedThrough = done;
        return;
      }
      // สัปดาห์ที่ต้องปิด: ต่อจากที่ปิดล่าสุด จนถึงสัปดาห์ที่แล้ว (ครั้งแรกปิดแค่สัปดาห์ที่แล้ว)
      const { rows: weeks } = await client.query(
        `SELECT to_char(d, 'YYYY-MM-DD') AS ws
         FROM generate_series(COALESCE($1::date + 7, $2::date)::timestamp, $2::date::timestamp, interval '7 days') d
         ORDER BY d DESC LIMIT $3`,
        [done, last, MAX_CATCH_UP_WEEKS]
      );
      for (const { ws } of weeks.reverse()) await this.finalizeWeek(client, ws);
      await client.query(
        `INSERT INTO sys_settings (key, value) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [SETTING_KEY, last]
      );
      await client.query('COMMIT');
      this.finalizedThrough = last;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  private async finalizeWeek(client: PoolClient, weekStart: string) {
    const { rows } = await client.query<RankRow>(RANKING_SQL, [weekStart]);
    for (const [i, r] of rows.entries()) {
      const points = WEEKLY_PRIZES[i];
      const { rowCount } = await client.query(
        `INSERT INTO tr_weekly_top_posts (week_start, rank, user_id, post_id, poll_id, title_snapshot, like_count, points)
         VALUES ($1, $2, $3, $4, $5, LEFT($6, 100), $7, $8)
         ON CONFLICT DO NOTHING`,
        [weekStart, i + 1, r.author_id, r.kind === 'post' ? r.target_id : null, r.kind === 'poll' ? r.target_id : null,
         r.title, r.likes, points]
      );
      if (!rowCount) continue;
      await client.query(
        `INSERT INTO tr_point_transactions (user_id, points, reason, reference_id)
         VALUES ($1, $2, 'weekly_top_post', $3)
         ON CONFLICT (user_id, reference_id) WHERE reason = 'weekly_top_post' DO NOTHING`,
        [r.author_id, points, weekStart]
      );
      await client.query(
        `INSERT INTO tr_notifications (user_id, type, title, message, link, reference_id)
         VALUES ($1, 'weekly_top_post', $2, $3, $4, $5)`,
        [
          r.author_id,
          `โพสต์ของคุณได้อันดับ ${i + 1} ประจำสัปดาห์ · +${points} แต้ม`,
          `"${r.title.slice(0, 60)}" ได้ ${r.likes} ถูกใจในสัปดาห์ที่ผ่านมา ขอบคุณที่แบ่งปันเรื่องราวให้เพื่อนๆ`,
          `/feed#${r.kind}-${r.target_id}`,
          weekStart,
        ]
      );
    }
  }

  async getBoard(viewer?: { id: number; role: string } | null): Promise<WeeklyTopBoard> {
    try {
      await this.ensureFinalized();
    } catch (err) {
      // ปิดรอบพลาดไม่ควรทำให้วิดเจ็ตพัง — คำขอถัดไปจะลองใหม่
      console.error('[weekly-top] finalize failed:', err);
    }
    const { current, last, ends_at } = await this.weekStarts();
    const [{ rows: live }, { rows: past }, bonus] = await Promise.all([
      pool.query<RankRow>(RANKING_SQL, [current]),
      pool.query(
        `SELECT w.rank, w.user_id, w.post_id, w.poll_id, w.title_snapshot, w.like_count, w.points,
                u.name, u.avatar_url, g.label AS generation
         FROM tr_weekly_top_posts w
         JOIN ms_users u ON u.id = w.user_id
         LEFT JOIN ms_generations g ON g.id = u.generation_id
         WHERE w.week_start = $1
         ORDER BY w.rank`,
        [last]
      ),
      viewer && viewer.role !== 'admin'
        ? pool.query(`SELECT 1 FROM tr_point_transactions WHERE user_id = $1 AND reason = 'first_post' LIMIT 1`, [viewer.id])
        : null,
    ]);
    return {
      weekStart: current,
      endsAt: ends_at,
      current: live.map(toEntry),
      lastWeek: past.map((r) => ({
        rank: r.rank,
        userId: r.user_id,
        name: r.name,
        avatar: r.avatar_url,
        generation: r.generation,
        kind: r.poll_id ? 'poll' : 'post',
        targetId: r.post_id ?? r.poll_id,
        title: r.title_snapshot,
        likes: r.like_count,
        points: r.points,
      })),
      prizes: WEEKLY_PRIZES,
      minLikes: MIN_LIKES,
      firstPostBonus: bonus === null ? null : bonus.rows.length ? 0 : FIRST_POST_BONUS,
    };
  }
}

export const weeklyTopService = new WeeklyTopService();
