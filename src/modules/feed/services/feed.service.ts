import type { PoolClient } from 'pg';
import { cached, CACHE_KEYS } from '@/lib/server-cache';
import { pool } from '@/lib/db';
import { checkLength, FIELD_LIMITS } from '@/lib/field-limits';
import { DEFAULT_COMMENT_EMOJI } from '@/lib/reactions';
import { alumniMemberSql } from '@/lib/member-roles';
import { MAX_POST_IMAGES, deletePostImageFile, savePostImageFromDataUrl } from '@/lib/upload-storage';
import { notificationDbService } from '@/modules/notifications/services/notification.service';
import { ShopError, shopService, type ShopSticker } from '@/modules/shop/services/shop.service';
import type { StickerRarity } from '@/modules/shop/types';
import { FIRST_POST_BONUS } from './weekly-top.service';
import { parseAudience, type PostAudience } from '../audience';

export interface FeedComment {
  id: number;
  userId: number;
  userName: string;
  userAvatar?: string;
  author: string;
  content: string;
  createdAt: string;
  created_at: string;
  isAvailableForMentorship?: boolean;
  // การกดถูกใจความคิดเห็น (tr_comment_reactions)
  likeCount: number;
  likedByMe: boolean;
  myEmoji?: string;
  topEmoji?: string;
  /** ความคิดเห็นหลักที่คำตอบนี้อยู่ใต้ (null = ความคิดเห็นหลัก) */
  parentId: number | null;
  /** ชื่อคนที่ถูกตอบกลับ (แสดง @ชื่อ) */
  replyToName?: string;
  /**
   * คอมเมนต์ที่ตอบ (migration 054) — หน้าฟีดโชว์กล่องอ้างข้อความเมื่อตอบ "คำตอบ" (ไม่ใช่ความคิดเห็นหลักของเธรด)
   * hidden = ข้อความนั้นถูกซ่อนโดยผู้ดูแล (ไม่ส่งเนื้อหา)
   */
  replyTo?: FeedReplyQuote;
  editedAt?: string;
  /** สติกเกอร์จากเมนูละลายแต้ม (มีแล้วใช้คอมเมนต์ได้ไม่จำกัด) */
  sticker?: { id: number; name: string; imageUrl: string | null; emoji: string | null; rarity: StickerRarity };
}

export interface FeedReplyQuote {
  commentId: number;
  name: string;
  snippet: string;
  hidden: boolean;
}

/** ข้อความสั้นของคอมเมนต์ที่ถูกอ้าง — คอมเมนต์สติกเกอร์อย่างเดียวบอกชื่อสติกเกอร์แทน */
function quoteSnippet(content: string | null, stickerName: string | null): string {
  const text = (content ?? '').trim();
  if (text) return text;
  return stickerName ? `[สติกเกอร์ ${stickerName}]` : '';
}

export interface FeedPollOption {
  id: number;
  text: string;
  votes: number;
  voteCount: number;
}

export interface FeedPoll {
  id: number;
  question: string;
  pointsPerVote: number;
  options: FeedPollOption[];
  hasVoted?: boolean;
  userVotedOptionId?: number;
  votedUserIds?: number[];
  userVotes?: { user_id: number; option_id: number }[];
}

/** รายการในฟีดเป็นโพสต์ (tr_posts) หรือโพล (tr_polls) — สองตารางระดับเดียวกัน id ชนกันได้ จึงต้องมี kind คู่กับ id เสมอ */
export type FeedKind = 'post' | 'poll';
export interface FeedTarget {
  kind: FeedKind;
  id: number;
}

export interface FeedPostItem {
  kind: FeedKind;
  id: number;
  category: string;
  title: string;
  body: string;
  author: string;
  authorId: number;
  authorName: string;
  authorAvatar?: string;
  authorRole: string;
  pinned: boolean;
  createdAt: string;
  created_at: string;
  /** รูปในโพสต์ (tr_post_images) เรียงตาม sort_order สูงสุด 4 รูป */
  images: string[];
  likes: number;
  likeCount: number;
  comments: number;
  commentCount: number;
  isLiked?: boolean;
  isAvailableForMentorship?: boolean;
  commentsList: FeedComment[];
  poll?: FeedPoll;
  editedAt?: string;
  /** กลุ่มผู้อ่านที่แอดมินเจาะจง — 'all' = ทุกคน */
  audience: PostAudience;
}

/**
 * SQL ต่อชนิดเป้าหมาย — ชื่อตาราง/คอลัมน์มาจากค่าคงที่นี้เท่านั้น ไม่เคยมาจาก input
 * reason แต้ม/การกระทำ audit แยกตามชนิด เพราะ reference_id/target_id ของโพสต์กับโพลชนกันได้
 */
const TARGET_SQL = {
  post: {
    table: 'tr_posts',
    fk: 'post_id',
    title: 'title',
    owner: 'COALESCE(requested_by, published_by)',
    live: `status IN ('published', 'approved')`,
    notFound: 'ไม่พบโพสต์นี้ หรือโพสต์ถูกซ่อนไปแล้ว',
    noun: 'โพสต์',
    reason: { comment: 'comment_post', like: 'like_post', unlike: 'unlike_post' },
    audit: { pin: 'pin_post', unpin: 'unpin_post', delete: 'delete_post' },
  },
  poll: {
    table: 'tr_polls',
    fk: 'poll_id',
    title: 'question',
    owner: 'author_id',
    live: 'TRUE',
    notFound: 'ไม่พบโพลนี้ หรือโพลถูกซ่อนไปแล้ว',
    noun: 'โพล',
    reason: { comment: 'comment_poll', like: 'like_poll', unlike: 'unlike_poll' },
    audit: { pin: 'pin_poll', unpin: 'unpin_poll', delete: 'delete_poll' },
  },
} as const;

/** ลิงก์ไปการ์ดในฟีด (หน้าเว็บเลื่อนไปที่ element id เดียวกัน) */
export const feedLink = (t: FeedTarget) => `/feed#${t.kind}-${t.id}`;

/** คำถามโพล = หัวเรื่องการ์ด · คำถามที่ไม่ซ้ำหัวเรื่อง และเนื้อหาที่ไม่ซ้ำ รวมเป็นรายละเอียด (เหมือนตอนย้ายข้อมูลใน migration 040) */
function pollDescription(title: string, question: string, content: string): string | null {
  const parts = [question !== title ? question : '', content && content !== title && content !== question ? content : ''];
  return parts.filter(Boolean).join('\n') || null;
}

export class FeedDbService {
  /**
   * ดึงรายการโพสต์ทั้งหมดพร้อม Polls, Comments, และ Likes
   */
  async getPosts(currentUserId?: number, category?: string, page: { limit?: number; offset?: number } = {}): Promise<FeedPostItem[]> {
    // แบ่งหน้า: ค่าเริ่มต้น 50 รายการเหมือนเดิม (ผู้เรียกเก่าที่ไม่ส่ง limit ได้ผลเท่าเดิม) · หน้าฟีดขอทีละ 20
    // สูงสุด 100 — ตอนโหลดฟีดใหม่ทั้งก้อน (หลังโหวตโพล) หน้าเว็บขอเท่าจำนวนที่โหลดไว้แล้ว
    const limit = Math.min(Math.max(Math.trunc(page.limit ?? 50) || 50, 1), 100);
    const offset = Math.max(Math.trunc(page.offset ?? 0) || 0, 0);
    try {
      // กรองหมวดหมู่ฝั่ง server — ฟีดดึงแค่ 50 โพสต์ล่าสุด ถ้ากรองฝั่งหน้าเว็บจะไม่เห็นโพสต์เก่าในหมวดนั้น
      const categoryFilter = category?.trim() || null;
      // โพสต์เจาะจงกลุ่ม (audience): เห็นเมื่อเป็นโพสต์ทุกคน / ผู้ดูเป็นเจ้าของ / แอดมิน-อาจารย์ /
      // หรือสถานะผู้ดูตรงกลุ่ม (student_status 'alumni' | 'studying' ใช้ค่าเดียวกับ audience) — ไม่ล็อกอินเห็นแค่ 'all'
      const audienceOk = (alias: string, ownerSql: string) => `(
            ${alias}.audience = 'all' OR ${ownerSql}
            OR EXISTS (SELECT 1 FROM ms_users v WHERE v.id = $2
                       AND (v.role IN ('admin', 'teacher') OR v.student_status = ${alias}.audience)))`;
      // โพสต์ + โพล (ตารางระดับเดียวกัน) เรียงรวมกัน: ปักหมุดก่อน แล้วตามเวลาเผยแพร่
      const { rows: posts } = await pool.query(`
        SELECT * FROM (
          SELECT
            'post' AS kind, p.id, p.category, p.title, p.content AS body, p.pinned, p.created_at, p.edited_at, p.audience,
            COALESCE(p.published_at, p.created_at) AS sort_time,
            -- ผู้เขียน = คนขอโพสต์ (requested_by) ก่อน ถ้าไม่มีแปลว่าแอดมินโพสต์เอง (published_by)
            -- เดิมเอา published_by ขึ้นก่อน โพสต์ของสมาชิกที่แอดมินกดอนุมัติจึงขึ้นชื่อแอดมินเป็นคนเขียน
            COALESCE(req.id, admin.id, 1) AS author_id,
            COALESCE(req.name, admin.name, 'ผู้ดูแลระบบ') AS author_name,
            COALESCE(req.avatar_url, admin.avatar_url) AS author_avatar,
            COALESCE(req.role, admin.role, 'admin') AS author_role,
            COALESCE(req.is_available_for_mentorship, admin.is_available_for_mentorship, false) AS is_available_for_mentorship
          FROM tr_posts p
          LEFT JOIN ms_users admin ON admin.id = p.published_by
          LEFT JOIN ms_users req ON req.id = p.requested_by
          WHERE p.status IN ('published', 'approved') AND NOT p.is_hidden
            AND ($1::text IS NULL OR p.category = $1)
            AND ${audienceOk('p', 'p.requested_by = $2 OR p.published_by = $2')}
          UNION ALL
          SELECT
            'poll', pl.id, pl.category, pl.question, COALESCE(pl.description, ''), pl.pinned, pl.created_at, pl.edited_at, pl.audience,
            pl.created_at,
            u.id, u.name, u.avatar_url, u.role, COALESCE(u.is_available_for_mentorship, false)
          FROM tr_polls pl
          JOIN ms_users u ON u.id = pl.author_id
          WHERE NOT pl.is_hidden
            AND ($1::text IS NULL OR pl.category = $1)
            AND ${audienceOk('pl', 'pl.author_id = $2')}
        ) feed
        -- kind, id ท้ายสุด = ลำดับตายตัวเมื่อเวลาเท่ากัน ไม่งั้นแบ่งหน้าด้วย OFFSET แล้วโพสต์ซ้ำ/หายได้
        ORDER BY pinned DESC, sort_time DESC, created_at DESC, kind, id DESC
        LIMIT $3 OFFSET $4
      `, [categoryFilter, currentUserId ?? 0, limit, offset]);

      if (posts.length === 0) return [];
      const postIds = posts.filter((p) => p.kind === 'post').map((p) => p.id);
      const pollIdsInFeed = posts.filter((p) => p.kind === 'poll').map((p) => p.id);
      // คอมเมนต์/ถูกใจ/รูป ชี้ post_id หรือ poll_id อย่างใดอย่างหนึ่ง → ผูกกลับด้วยคีย์ kind-id
      const keyOf = (r: { post_id: number | null; poll_id: number | null }) =>
        r.poll_id !== null ? `poll-${r.poll_id}` : `post-${r.post_id}`;

      // คำสั่งด้านล่างใช้แค่ postIds/pollIds → ยิงพร้อมกัน (เดิมรอทีละคำสั่ง 6–7 รอบ)
      const statsQ = pool.query(
        `SELECT post_id, poll_id,
                COUNT(*) FILTER (WHERE type = 'reaction')::int AS like_count,
                COUNT(*) FILTER (WHERE type = 'comment' AND NOT is_hidden)::int AS comment_count,
                COALESCE(BOOL_OR(type = 'reaction' AND user_id = $3), false) AS is_liked
         FROM tr_post_interactions
         WHERE post_id = ANY($1::int[]) OR poll_id = ANY($2::int[])
         GROUP BY post_id, poll_id`,
        [postIds, pollIdsInFeed, currentUserId ?? 0]
      );

      const commentsQ = pool.query(
        `SELECT pi.id, pi.post_id, pi.poll_id, pi.user_id, pi.content, pi.created_at, pi.parent_id, pi.edited_at,
                u.name as user_name, u.avatar_url as user_avatar, u.is_available_for_mentorship,
                ru.name as reply_to_name,
                st.id AS sticker_id, st.name AS sticker_name, st.image_url AS sticker_image, st.emoji AS sticker_emoji,
                st.rarity AS sticker_rarity, pi.reply_to_comment_id, rcu.name AS quote_author, rc.is_hidden AS quote_hidden,
                LEFT(rc.content, 80) AS quote_content, rcs.name AS quote_sticker
         FROM tr_post_interactions pi
         JOIN ms_users u ON u.id = pi.user_id
         LEFT JOIN ms_users ru ON ru.id = pi.reply_to_user_id
         LEFT JOIN ms_stickers st ON st.id = pi.sticker_id
         LEFT JOIN tr_post_interactions rc ON rc.id = pi.reply_to_comment_id
         LEFT JOIN ms_users rcu ON rcu.id = rc.user_id
         LEFT JOIN ms_stickers rcs ON rcs.id = rc.sticker_id
         LEFT JOIN tr_post_interactions parent ON parent.id = pi.parent_id
         WHERE (pi.post_id = ANY($1::int[]) OR pi.poll_id = ANY($2::int[])) AND pi.type = 'comment' AND NOT pi.is_hidden
           AND (pi.parent_id IS NULL OR NOT parent.is_hidden)
         ORDER BY pi.created_at ASC`,
        [postIds, pollIdsInFeed]
      );

      // ยอดถูกใจความคิดเห็น — แยก try ไว้ ถ้ายังไม่ได้รัน migration tr_comment_reactions ฟีดต้องยังโหลดได้
      const reactionsQ = commentsQ.then(async ({ rows: comments }) => {
        if (comments.length === 0) return [];
        try {
          const { rows } = await pool.query(
            `SELECT comment_id,
                    COUNT(*)::int AS like_count,
                    MAX(emoji) FILTER (WHERE user_id = $2) AS my_emoji,
                    MODE() WITHIN GROUP (ORDER BY emoji) AS top_emoji
             FROM tr_comment_reactions
             WHERE comment_id = ANY($1::int[])
             GROUP BY comment_id`,
            [comments.map((c) => c.id), currentUserId ?? 0]
          );
          return rows;
        } catch (err) {
          console.error('[FeedDbService] comment reactions error:', err);
          return [];
        }
      });

      // รูปในโพสต์ — แยก try ไว้ ถ้ายังไม่ได้รัน migration tr_post_images ฟีดต้องยังโหลดได้
      const imagesQ = pool
        .query(
          `SELECT post_id, poll_id, image_url FROM tr_post_images
           WHERE post_id = ANY($1::int[]) OR poll_id = ANY($2::int[]) ORDER BY post_id, poll_id, sort_order`,
          [postIds, pollIdsInFeed]
        )
        .then((r) => r.rows)
        .catch((err) => {
          console.error('[FeedDbService] post images error:', err);
          return [] as { post_id: number | null; poll_id: number | null; image_url: string }[];
        });

      // ตัวเลือก/โหวตของโพล ใช้ pollIdsInFeed ได้เลย (ตารางโพลกรองซ่อนไว้แล้วในคำสั่งแรก)
      const pollsQ = pool.query(
        `SELECT pl.id, pl.question, pl.points_per_vote
         FROM tr_polls pl
         WHERE pl.id = ANY($1::int[])`,
        [pollIdsInFeed]
      );
      const optsQ = pollIdsInFeed.length
        ? pool.query(
            `SELECT po.id, po.poll_id, po.option_text,
                  COALESCE(COUNT(pv.id), 0)::int as vote_count
           FROM tr_poll_options po
           LEFT JOIN tr_poll_votes pv ON pv.option_id = po.id
           WHERE po.poll_id = ANY($1::int[])
           GROUP BY po.id, po.poll_id, po.option_text
           ORDER BY po.id ASC`,
            [pollIdsInFeed]
          )
        : Promise.resolve({ rows: [] as any[] });
      const votesQ = pollIdsInFeed.length
        ? pool.query(
            `SELECT pv.poll_id, pv.option_id, pv.user_id
           FROM tr_poll_votes pv
           WHERE pv.poll_id = ANY($1::int[])`,
            [pollIdsInFeed]
          )
        : Promise.resolve({ rows: [] as any[] });

      const [{ rows: stats }, { rows: comments }, reactions, images, { rows: polls }, { rows: opts }, { rows: votes }] =
        await Promise.all([statsQ, commentsQ, reactionsQ, imagesQ, pollsQ, optsQ, votesQ]);

      const statsByItem = new Map<string, { like_count: number; comment_count: number; is_liked: boolean }>();
      for (const r of stats) statsByItem.set(keyOf(r), r);
      const reactionsByComment = new Map<number, { like_count: number; my_emoji: string | null; top_emoji: string | null }>();
      for (const r of reactions) reactionsByComment.set(r.comment_id, r);
      const imagesByPost = new Map<string, string[]>();
      for (const img of images) {
        imagesByPost.set(keyOf(img), [...(imagesByPost.get(keyOf(img)) ?? []), img.image_url]);
      }
      const pollOptions: any[] = opts;
      const allPollVotes: any[] = votes;

      return posts.map((p) => {
        const itemKey = `${p.kind}-${p.id}`;
        const stat = statsByItem.get(itemKey);
        const postComments: FeedComment[] = comments
          .filter((c) => keyOf(c) === itemKey)
          .map((c) => ({
            id: c.id,
            userId: c.user_id,
            userName: c.user_name,
            author: c.user_name,
            userAvatar: c.user_avatar,
            content: c.content,
            createdAt: c.created_at,
            created_at: c.created_at,
            isAvailableForMentorship: Boolean(c.is_available_for_mentorship),
            likeCount: reactionsByComment.get(c.id)?.like_count ?? 0,
            likedByMe: Boolean(reactionsByComment.get(c.id)?.my_emoji),
            myEmoji: reactionsByComment.get(c.id)?.my_emoji ?? undefined,
            topEmoji: reactionsByComment.get(c.id)?.top_emoji ?? undefined,
            parentId: c.parent_id ?? null,
            replyToName: c.reply_to_name ?? undefined,
            replyTo: c.reply_to_comment_id
              ? {
                  commentId: c.reply_to_comment_id,
                  name: c.quote_author,
                  // ข้อความที่ถูกผู้ดูแลซ่อน: ไม่ส่งเนื้อหาออกไป
                  snippet: c.quote_hidden ? '' : quoteSnippet(c.quote_content, c.quote_sticker),
                  hidden: Boolean(c.quote_hidden),
                }
              : undefined,
            editedAt: c.edited_at ?? undefined,
            sticker: c.sticker_id
              ? { id: c.sticker_id, name: c.sticker_name, imageUrl: c.sticker_image, emoji: c.sticker_emoji, rarity: c.sticker_rarity }
              : undefined,
          }));

        const poll = p.kind === 'poll' ? polls.find((pl) => pl.id === p.id) : undefined;
        let formattedPoll: FeedPoll | undefined;

        if (poll) {
          const pollVotes = allPollVotes.filter((pv) => pv.poll_id === poll.id);
          const myVote = currentUserId ? pollVotes.find((pv) => pv.user_id === currentUserId) : undefined;
          // ส่งเฉพาะโหวตของผู้ดูเอง — เดิมส่งว่าใครเลือกตัวเลือกไหนของทุกคนไปให้ทุกคน (ยอดรวมอยู่ใน options แล้ว)
          const votedUserIds = myVote ? [myVote.user_id] : [];
          const userVotes = myVote ? [{ user_id: myVote.user_id, option_id: myVote.option_id }] : [];

          const options = pollOptions
            .filter((opt) => opt.poll_id === poll.id)
            .map((opt) => ({
              id: opt.id,
              text: opt.option_text,
              votes: opt.vote_count,
              voteCount: opt.vote_count,
            }));

          formattedPoll = {
            id: poll.id,
            question: poll.question,
            pointsPerVote: poll.points_per_vote || 5,
            options,
            hasVoted: Boolean(myVote),
            userVotedOptionId: myVote?.option_id,
            votedUserIds,
            userVotes,
          };
        }

        return {
          kind: p.kind,
          id: p.id,
          category: p.category,
          title: p.title,
          body: p.body,
          author: p.author_name,
          authorId: p.author_id,
          authorName: p.author_name,
          authorAvatar: p.author_avatar || undefined,
          authorRole: p.author_role,
          pinned: p.pinned,
          createdAt: p.created_at,
          created_at: p.created_at,
          images: imagesByPost.get(itemKey) ?? [],
          likes: stat?.like_count ?? 0,
          likeCount: stat?.like_count ?? 0,
          comments: stat?.comment_count || postComments.length || 0,
          commentCount: stat?.comment_count || postComments.length || 0,
          isLiked: Boolean(stat?.is_liked),
          isAvailableForMentorship: Boolean(p.is_available_for_mentorship),
          commentsList: postComments,
          poll: formattedPoll,
          editedAt: p.edited_at ?? undefined,
          audience: (p.audience ?? 'all') as PostAudience,
        };
      });
    } catch (err) {
      console.error('[FeedDbService] getPosts error:', err);
      return [];
    }
  }

  /**
   * ดึง post เดี่ยวตาม id
   */
  async getPostById(postId: number) {
    const { rows } = await pool.query(
      `SELECT p.id, p.category, p.title, p.content, p.pinned,
              p.status, p.created_at, p.published_at,
              COALESCE(r.name, a.name) AS author
       FROM tr_posts p
       LEFT JOIN ms_users a ON a.id = p.published_by
       LEFT JOIN ms_users r ON r.id = p.requested_by
       WHERE p.id = $1`,
      [postId]
    );
    return rows[0] ?? null;
  }

  /**
   * แสดงความคิดเห็น / ตอบกลับ — ได้แต้ม +1 เฉพาะความคิดเห็นแรกของแต่ละโพสต์ (นับรวมคำตอบ)
   * (เดิมได้ +1 ทุกความคิดเห็น พิมพ์ "ok" วนไปเรื่อยๆ ปั๊มแต้มได้ไม่จำกัด และคอมเมนต์ในโพสต์ที่ถูกซ่อนได้)
   * users.total_points คำนวณจาก tr_point_transactions อัตโนมัติ (trigger trg_sync_total_points)
   *
   * ตอบกลับซ้อนได้ 1 ชั้นแบบ Facebook: ตอบคำตอบ → ไปอยู่ใต้ความคิดเห็นหลักเดิม แต่จำว่าตอบใคร (@ชื่อ)
   * แจ้งเตือนคนที่ถูกตอบกลับ และเจ้าของโพสต์ (ไม่แจ้งตัวเอง ไม่แจ้งคนเดียวกันซ้ำ)
   */
  async addComment(
    target: FeedTarget,
    userId: number,
    content: string,
    parentCommentId?: number | null,
    stickerId?: number | null
  ) {
    const t = TARGET_SQL[target.kind];
    const { rows: post } = await pool.query(
      `SELECT ${t.title} AS title, ${t.owner} AS owner_id
       FROM ${t.table} WHERE id = $1 AND ${t.live} AND NOT is_hidden`,
      [target.id]
    );
    if (post.length === 0) throw new Error(t.notFound);

    let parentId: number | null = null;
    let replyToUserId: number | null = null;
    // คอมเมนต์ที่ผู้ใช้กดตอบจริงๆ (อาจเป็นคำตอบในเธรด) — ซ้อนยังแค่ 2 ชั้น แต่จำไว้ว่าตอบข้อความไหน (migration 054)
    let replyTo: FeedReplyQuote | undefined;
    if (parentCommentId) {
      const { rows: parent } = await pool.query(
        `SELECT pi.id, pi.parent_id, pi.user_id, LEFT(pi.content, 80) AS content, u.name AS author, s.name AS sticker_name
         FROM tr_post_interactions pi
         JOIN ms_users u ON u.id = pi.user_id
         LEFT JOIN ms_stickers s ON s.id = pi.sticker_id
         WHERE pi.id = $1 AND pi.${t.fk} = $2 AND pi.type = 'comment' AND NOT pi.is_hidden`,
        [parentCommentId, target.id]
      );
      if (parent.length === 0) {
        // feedCode (ไม่ใช่ code — publicErrorMessage ซ่อน error ที่มี code) ให้หน้าเว็บเอาความคิดเห็นที่หายไปออกจากจอเอง
        throw Object.assign(new Error('ไม่พบความคิดเห็นที่ต้องการตอบกลับ อาจถูกลบไปแล้ว'), { feedCode: 'reply_target_missing' });
      }
      parentId = parent[0].parent_id ?? parent[0].id;
      replyToUserId = parent[0].user_id;
      replyTo = {
        commentId: parent[0].id,
        name: parent[0].author,
        snippet: quoteSnippet(parent[0].content, parent[0].sticker_name),
        hidden: false,
      };
    }

    const client = await pool.connect();
    let rows: { id: number; content: string; created_at: string }[];
    let pointsAwarded = 0;
    let sticker: ShopSticker | null = null;
    try {
      await client.query('BEGIN');
      // แนบสติกเกอร์ = ใช้ 1 ชิ้นจากคลัง (ใช้แล้วหมดไป — migration 053) · คอมเมนต์บันทึกไม่ผ่าน ROLLBACK ชิ้นคืนเอง
      // ลบคอมเมนต์ทีหลัง ชิ้นไม่คืน (ใช้ไปแล้ว)
      if (stickerId) {
        try {
          ({ sticker } = await shopService.consumeSticker(client, userId, stickerId));
        } catch (err) {
          throw err instanceof ShopError ? new Error(err.message) : err;
        }
      }
      ({ rows } = await client.query(
        `INSERT INTO tr_post_interactions (${t.fk}, user_id, type, content, parent_id, reply_to_user_id, sticker_id, reply_to_comment_id)
         VALUES ($1, $2, 'comment', $3, $4, $5, $6, $7)
         RETURNING id, content, created_at`,
        [target.id, userId, content, parentId, replyToUserId, sticker?.id ?? null, replyTo?.commentId ?? null]
      ));
      // แต้มเฉพาะความคิดเห็นแรกต่อโพสต์/โพล — unique index ใน DB กันส่งพร้อมกันได้แต้มซ้ำ (migration 042)
      const { rows: awarded } = await client.query(
        `INSERT INTO tr_point_transactions (user_id, points, reason, reference_id) VALUES ($1, 1, $3, $2)
         ON CONFLICT (user_id, reason, reference_id) WHERE reason IN ('unlock_generation', 'birthday_wish', 'comment_post', 'comment_poll') DO NOTHING
         RETURNING id`,
        [userId, String(target.id), t.reason.comment]
      );
      pointsAwarded = awarded.length;
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const { rows: users } = await pool.query(`SELECT id, name, avatar_url FROM ms_users WHERE id = ANY($1::int[])`, [
      [userId, replyToUserId].filter((id): id is number => id !== null),
    ]);
    const me = users.find((u) => u.id === userId);
    const replyToName: string | undefined = replyToUserId ? users.find((u) => u.id === replyToUserId)?.name : undefined;
    const authorName: string = me?.name || 'ศิษย์เก่า';

    // แจ้งเตือนไม่ใช่ส่วนหลักของการคอมเมนต์ — ส่งไม่ผ่านก็ไม่ทำให้คอมเมนต์ล้ม
    const text = content || (sticker ? `[สติกเกอร์ ${sticker.name}]` : '');
    const snippet = text.length > 40 ? `${text.slice(0, 40)}…` : text;
    const link = feedLink(target);
    try {
      if (replyToUserId && replyToUserId !== userId) {
        await notificationDbService.createNotification(
          replyToUserId,
          'comment_reply',
          'มีคนตอบกลับความคิดเห็นของคุณ',
          `${authorName} ตอบกลับ: "${snippet}"`,
          link,
          String(rows[0].id)
        );
      }
      const ownerId: number | null = post[0].owner_id;
      if (ownerId && ownerId !== userId && ownerId !== replyToUserId) {
        await notificationDbService.createNotification(
          ownerId,
          'comment',
          `มีคนแสดงความคิดเห็นใน${t.noun}ของคุณ`,
          `${authorName} แสดงความคิดเห็นใน "${post[0].title}": "${snippet}"`,
          link,
          String(rows[0].id)
        );
      }
    } catch (err) {
      console.error('[FeedDbService] comment notification error:', err);
    }

    return {
      id: rows[0].id,
      userId,
      content: rows[0].content,
      created_at: rows[0].created_at,
      author: authorName,
      avatar_url: me?.avatar_url || null,
      parentId,
      replyToName,
      replyTo,
      sticker,
      pointsAwarded,
    };
  }

  /** แก้ไขความคิดเห็น — เฉพาะเจ้าของความคิดเห็น (เจ้าของโพสต์/แอดมินลบได้ แต่แก้คำพูดคนอื่นไม่ได้) */
  async editComment(commentId: number, userId: number, content: string) {
    const { rows } = await pool.query(
      `UPDATE tr_post_interactions SET content = $3, edited_at = now()
       WHERE id = $1 AND user_id = $2 AND type = 'comment' AND NOT is_hidden
       RETURNING id, content, edited_at`,
      [commentId, userId, content]
    );
    if (rows.length === 0) throw new Error('แก้ไขได้เฉพาะความคิดเห็นของตัวเองเท่านั้น');
    return { id: rows[0].id as number, content: rows[0].content as string, editedAt: rows[0].edited_at as string };
  }

  /**
   * ลบความคิดเห็น — เจ้าของความคิดเห็น, เจ้าของโพสต์ หรือแอดมิน
   * ลบความคิดเห็นหลัก = คำตอบใต้มันหายไปด้วย (FK parent_id ON DELETE CASCADE)
   * คืน id ที่หายไปทั้งหมด (รวมคำตอบ) ให้หน้าเว็บเอาออกและลดตัวนับได้ถูก
   */
  async deleteComment(commentId: number, userId: number, isAdmin: boolean) {
    const { rows: found } = await pool.query(
      `SELECT pi.user_id, COALESCE(p.requested_by, p.published_by, pl.author_id) AS post_owner_id
       FROM tr_post_interactions pi
       LEFT JOIN tr_posts p ON p.id = pi.post_id
       LEFT JOIN tr_polls pl ON pl.id = pi.poll_id
       WHERE pi.id = $1 AND pi.type = 'comment'`,
      [commentId]
    );
    if (found.length === 0) throw new Error('ไม่พบความคิดเห็นนี้ อาจถูกลบไปแล้ว');
    const { user_id: ownerId, post_owner_id: postOwnerId } = found[0];
    if (!isAdmin && ownerId !== userId && postOwnerId !== userId) {
      throw new Error('ลบได้เฉพาะความคิดเห็นของตัวเอง หรือความคิดเห็นในโพสต์ของคุณ');
    }

    const client = await pool.connect();
    let removedIds: number[] = [];
    try {
      await client.query('BEGIN');
      const { rows: removed } = await client.query(
        `SELECT id FROM tr_post_interactions WHERE (id = $1 OR parent_id = $1) AND type = 'comment'`,
        [commentId]
      );
      removedIds = removed.map((r) => r.id);
      await client.query(`DELETE FROM tr_post_interactions WHERE id = $1 AND type = 'comment'`, [commentId]);
      // ปิดรายงานที่ค้างของความคิดเห็นนี้และคำตอบใต้มัน (เหมือนตอนลบโพสต์)
      await client.query(
        `UPDATE tr_content_reports SET status = 'deleted', resolved_by = $2, resolved_at = now()
         WHERE target_type = 'comment' AND target_id = ANY($1::int[]) AND status = 'pending'`,
        [removedIds, userId]
      );
      // ลบของคนอื่น (เจ้าของโพสต์/แอดมิน) เก็บประวัติไว้ตรวจย้อนหลัง
      if (ownerId !== userId) {
        await client.query('SAVEPOINT audit');
        try {
          await client.query(
            `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id) VALUES ($1, 'delete_comment', 'comment', $2)`,
            [userId, commentId]
          );
        } catch {
          await client.query('ROLLBACK TO SAVEPOINT audit');
        }
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return { removedIds };
  }

  /**
   * ถูกใจความคิดเห็น (คนละ 1 อีโมจิต่อความคิดเห็น)
   * - emoji ไม่ส่งมา: สลับ ถูกใจ (❤️) / ยกเลิก
   * - emoji ส่งมา: ตั้งหรือเปลี่ยนเป็นอีโมจินั้น (ไม่ยกเลิก)
   * คืน null ถ้าไม่พบความคิดเห็น (หรือถูกซ่อนไปแล้ว)
   */
  async reactToComment(commentId: number, userId: number, emoji?: string) {
    const { rows: found } = await pool.query(
      `SELECT 1 FROM tr_post_interactions WHERE id = $1 AND type = 'comment' AND NOT is_hidden`,
      [commentId]
    );
    if (found.length === 0) return null;

    const { rows: existing } = await pool.query(
      `SELECT emoji FROM tr_comment_reactions WHERE comment_id = $1 AND user_id = $2`,
      [commentId, userId]
    );

    let liked: boolean;
    if (existing.length > 0 && emoji === undefined) {
      await pool.query(`DELETE FROM tr_comment_reactions WHERE comment_id = $1 AND user_id = $2`, [commentId, userId]);
      liked = false;
    } else {
      // INSERT ... ON CONFLICT กันกดรัวสองแท็บพร้อมกันแล้วชน UNIQUE (comment_id, user_id)
      await pool.query(
        `INSERT INTO tr_comment_reactions (comment_id, user_id, emoji) VALUES ($1, $2, $3)
         ON CONFLICT (comment_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji`,
        [commentId, userId, emoji ?? DEFAULT_COMMENT_EMOJI]
      );
      liked = true;
    }

    const { rows: stat } = await pool.query(
      `SELECT COUNT(*)::int AS count,
              MAX(emoji) FILTER (WHERE user_id = $2) AS my_emoji,
              MODE() WITHIN GROUP (ORDER BY emoji) AS top_emoji
       FROM tr_comment_reactions WHERE comment_id = $1`,
      [commentId, userId]
    );
    return {
      liked,
      count: stat[0]?.count ?? 0,
      emoji: stat[0]?.my_emoji ?? stat[0]?.top_emoji ?? DEFAULT_COMMENT_EMOJI,
    };
  }

  /** หมวดหมู่ที่มีโพสต์/โพลเผยแพร่อยู่ พร้อมจำนวน (ใช้ทำตัวกรองหน้าฟีด) */
  async getCategories(): Promise<{ category: string; count: number }[]> {
    const { rows } = await pool.query(
      `SELECT category, COUNT(*)::int AS count
       FROM (
         SELECT p.category FROM tr_posts p WHERE p.status IN ('published', 'approved') AND NOT p.is_hidden
         UNION ALL
         SELECT pl.category FROM tr_polls pl WHERE NOT pl.is_hidden
       ) items
       WHERE category IS NOT NULL AND btrim(category) <> ''
       GROUP BY category
       ORDER BY count DESC, category ASC`
    );
    return rows.map((r) => ({ category: r.category, count: r.count }));
  }

  /**
   * รายชื่อผู้โหวตโพล แยกตามตัวเลือก — สำหรับแอดมินเท่านั้น (route ตรวจสิทธิ์ก่อนเรียก)
   * สมาชิกทั่วไปยังเห็นแค่ยอดรวมต่อตัวเลือก (getFeed ส่งเฉพาะโหวตของผู้ดูเอง)
   * เจ้าของเว็บขอ "การโหวตโพลแอดมินสามารถดูได้ว่าใครมาโหวต" (28 ธ.ค. 2569)
   */
  async listPollVoters(pollId: number) {
    const { rows: poll } = await pool.query(`SELECT id, question FROM tr_polls WHERE id = $1`, [pollId]);
    if (poll.length === 0) throw new Error(TARGET_SQL.poll.notFound);

    const { rows: options } = await pool.query(
      `SELECT id, option_text AS text FROM tr_poll_options WHERE poll_id = $1 ORDER BY id ASC`,
      [pollId]
    );
    const { rows: votes } = await pool.query(
      `SELECT pv.option_id AS "optionId", u.id, u.name, COALESCE(u.nickname, '') AS nickname,
              u.avatar_url AS "avatarUrl", gen.label AS generation, pv.voted_at AS "votedAt"
       FROM tr_poll_votes pv
       JOIN ms_users u ON u.id = pv.user_id
       LEFT JOIN ms_generations gen ON gen.id = u.generation_id
       WHERE pv.poll_id = $1
       ORDER BY pv.voted_at DESC, pv.id DESC`,
      [pollId]
    );

    return {
      question: poll[0].question as string,
      total: votes.length,
      options: options.map((o) => ({
        id: o.id as number,
        text: o.text as string,
        voters: votes.filter((v) => v.optionId === o.id).map(({ optionId: _optionId, ...v }) => v),
      })),
    };
  }

  /**
   * Toggle Like โพสต์ — กด = +1, ยกเลิก = −1 (ไลก์/เลิกไลก์วนไปมาได้แต้มสุทธิ 0)
   * ทุกขั้นอยู่ใน transaction เดียว และมี unique index (post_id, user_id) กันกดเบิ้ลได้ 2 แถว (migration 028)
   */
  async toggleLike(target: FeedTarget, userId: number) {
    const t = TARGET_SQL[target.kind];
    const { rows: post } = await pool.query(
      `SELECT 1 FROM ${t.table} WHERE id = $1 AND ${t.live} AND NOT is_hidden`,
      [target.id]
    );
    if (post.length === 0) throw new Error(t.notFound);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: removed } = await client.query(
        `DELETE FROM tr_post_interactions WHERE ${t.fk} = $1 AND user_id = $2 AND type IN ('reaction', 'like') RETURNING id`,
        [target.id, userId]
      );
      let result: { liked: boolean; pointsAwarded?: number };
      if (removed.length > 0) {
        await client.query(
          `INSERT INTO tr_point_transactions (user_id, points, reason, reference_id) VALUES ($1, $2, $4, $3)`,
          [userId, -removed.length, String(target.id), t.reason.unlike]
        );
        result = { liked: false };
      } else {
        const { rows: added } = await client.query(
          `INSERT INTO tr_post_interactions (${t.fk}, user_id, type) VALUES ($1, $2, 'reaction')
           ON CONFLICT (${t.fk}, user_id) WHERE type = 'reaction' DO NOTHING
           RETURNING id`,
          [target.id, userId]
        );
        if (added.length > 0) {
          await client.query(
            `INSERT INTO tr_point_transactions (user_id, points, reason, reference_id) VALUES ($1, 1, $3, $2)`,
            [userId, String(target.id), t.reason.like]
          );
        }
        result = { liked: true, pointsAwarded: added.length > 0 ? 1 : 0 };
      }
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * รายชื่อคนที่กดส่งความรัก (reaction) โพสต์/โพล — ใหม่สุดก่อน (ผู้ใช้ขอ "อยากให้ดูคนที่กดไลก์เราได้" 28 ธ.ค. 2569)
   * นับเฉพาะ type='reaction' · เห็นได้เฉพาะสมาชิกที่ล็อกอิน (เช็คที่ route) · โพสต์ที่ถูกซ่อน/ยังไม่เผยแพร่ ไม่คืนรายชื่อ
   * แสดงเฉพาะบัญชีที่อนุมัติแล้ว (บัญชีถูกระงับไม่ขึ้นชื่อ) — total จึงอาจน้อยกว่าตัวเลขบนการ์ดเล็กน้อย
   */
  async getLikers(target: FeedTarget, limit = 200) {
    const t = TARGET_SQL[target.kind];
    const { rows: post } = await pool.query(
      `SELECT 1 FROM ${t.table} WHERE id = $1 AND ${t.live} AND NOT is_hidden`,
      [target.id]
    );
    if (post.length === 0) throw new Error(t.notFound);

    const { rows } = await pool.query(
      `SELECT u.id, u.name, COALESCE(u.nickname, '') AS nickname, u.avatar_url, gen.label AS generation,
              COUNT(*) OVER ()::int AS total
       FROM tr_post_interactions pi
       JOIN ms_users u ON u.id = pi.user_id
       LEFT JOIN ms_generations gen ON gen.id = u.generation_id
       WHERE pi.${t.fk} = $1 AND pi.type = 'reaction' AND u.status = 'approved'
       ORDER BY pi.created_at DESC, pi.id DESC
       LIMIT $2`,
      [target.id, limit]
    );
    return {
      total: rows[0]?.total ?? 0,
      likers: rows.map((r) => ({
        id: r.id as number,
        name: r.name as string,
        nickname: (r.nickname as string) ?? '',
        avatarUrl: (r.avatar_url as string | null) ?? null,
        generation: (r.generation as string | null) ?? null,
        // ไม่ส่งเวลาที่กด (created_at ใช้แค่เรียงลำดับ) — ไม่ให้ไล่ดูได้ว่าใครออนไลน์ช่วงไหน
      })),
    };
  }

  /**
   * โหวต Poll — คืน error string ถ้าโหวตแล้ว, โพลปิด หรือตัวเลือกไม่ใช่ของโพลนี้
   * เจ้าของโพลโหวตโพลตัวเองได้ แต่ไม่ได้แต้ม (กันสร้างโพลแล้วโหวตเองเพื่อปั๊มแต้ม)
   */
  async votePoll(
    pollId: number,
    optionId: number,
    userId: number
  ): Promise<{ success: boolean; error?: string; pointsAwarded?: number }> {
    const { rows: pollRows } = await pool.query(
      `SELECT points_per_vote, author_id
       FROM tr_polls
       WHERE id = $1 AND (status = 'active' OR status IS NULL) AND NOT is_hidden`,
      [pollId]
    );
    if (pollRows.length === 0) return { success: false, error: 'ไม่พบโพลหรือโพลปิดแล้ว' };

    const isOwnPoll = pollRows[0].author_id === userId;
    const points = isOwnPoll ? 0 : ((pollRows[0].points_per_vote ?? 5) as number);

    // โหวต + แต้ม อยู่ใน transaction เดียว — เดิมบันทึกแต้มแยกนอก transaction ถ้าพัง โหวตติดแต่แต้มไม่เข้า
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // ตัวเลือกต้องเป็นของโพลนี้ — เดิมส่ง optionId ของโพลอื่นมาได้ คะแนนไปเพิ่มให้อีกโพล
      const { rows: inserted } = await client.query(
        `INSERT INTO tr_poll_votes (poll_id, option_id, user_id)
         SELECT $1, po.id, $3 FROM tr_poll_options po WHERE po.id = $2 AND po.poll_id = $1
         RETURNING id`,
        [pollId, optionId, userId]
      );
      if (inserted.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'ตัวเลือกนี้ไม่ใช่ของโพลนี้' };
      }
      if (points > 0) {
        await client.query(
          `INSERT INTO tr_point_transactions (user_id, points, reason, reference_id) VALUES ($1, $2, 'poll_vote', $3)`,
          [userId, points, String(pollId)]
        );
      }
      await client.query('COMMIT');
    } catch (err: any) {
      await client.query('ROLLBACK');
      // UNIQUE (poll_id, user_id) — โหวตซ้ำ (รวมกดซ้อนกัน 2 ครั้ง)
      if (err?.code === '23505') return { success: false, error: 'คุณได้ร่วมลงคะแนนโหวตในโพลนี้ไปแล้ว' };
      throw err;
    } finally {
      client.release();
    }
    return { success: true, pointsAwarded: points };
  }

  /**
   * สมาชิกส่งคำขอโพสต์ (รองรับโพลแบบสำรวจ) — เผยแพร่ทันที
   */
  /**
   * จำกัดจำนวนโพสต์ที่ user คนหนึ่งสร้างได้ภายในช่วงเวลาสั้นๆ
   * ป้องกันการกดส่งซ้ำๆ เร็วๆ (double-click / spam-click) สร้างโพสต์ซ้ำจำนวนมากในครั้งเดียว
   */
  async assertNotRateLimited(userId: number): Promise<void> {
    const { rows } = await pool.query(
      `SELECT (SELECT COUNT(*) FROM tr_posts WHERE requested_by = $1 AND created_at > NOW() - INTERVAL '15 seconds')
            + (SELECT COUNT(*) FROM tr_polls WHERE author_id = $1 AND created_at > NOW() - INTERVAL '15 seconds')
              AS recent_count`,
      [userId]
    );
    if (Number(rows[0]?.recent_count ?? 0) > 0) {
      throw new Error('กรุณารอสักครู่ก่อนสร้างโพสต์ใหม่ (ป้องกันการส่งซ้ำ)');
    }

    const { rows: hourlyRows } = await pool.query(
      `SELECT (SELECT COUNT(*) FROM tr_posts WHERE requested_by = $1 AND created_at > NOW() - INTERVAL '1 hour')
            + (SELECT COUNT(*) FROM tr_polls WHERE author_id = $1 AND created_at > NOW() - INTERVAL '1 hour')
              AS hourly_count`,
      [userId]
    );
    if (Number(hourlyRows[0]?.hourly_count ?? 0) >= 10) {
      throw new Error('คุณสร้างโพสต์ครบจำนวนสูงสุดต่อชั่วโมงแล้ว กรุณาลองใหม่ภายหลัง');
    }
  }

  /** หมวดหมู่ที่เลือกได้ตอนสร้างโพสต์ (ms_post_categories) — adminOnly = ใช้ได้เฉพาะประกาศของแอดมิน */
  async getCategoryOptions(adminOnly: boolean): Promise<string[]> {
    // แคช 10 นาที — ms_post_categories ไม่มีโค้ดในแอปแก้ (เพิ่ม/ลบหมวดผ่าน migration เท่านั้น)
    return cached(CACHE_KEYS.postCategoryOptions(adminOnly), 10 * 60 * 1000, async () => {
      const { rows } = await pool.query(
        `SELECT name FROM ms_post_categories WHERE admin_only = $1 ORDER BY sort_order, name`,
        [adminOnly]
      );
      return rows.map((r) => r.name as string);
    });
  }

  async submitPostRequest(
    requestedBy: number,
    title: string,
    content: string,
    category: string,
    postType: 'normal' | 'poll' = 'normal',
    pollData?: { question: string; options: string[]; pointsPerVote?: number },
    imageDataUrls: string[] = [],
    audienceInput: unknown = 'all'
  ) {
    if (imageDataUrls.length > MAX_POST_IMAGES) {
      throw new Error(`แนบรูปได้ไม่เกิน ${MAX_POST_IMAGES} รูปต่อโพสต์`);
    }
    await this.assertNotRateLimited(requestedBy);

    // จำกัดความยาวฝั่ง server ให้ตรงกับ maxLength ของฟอร์มจริง (feed-list.tsx ใช้ FIELD_LIMITS ชุดเดียวกัน:
    // หัวข้อ/คำถาม, เนื้อหา, ตัวเลือกโพล) — เดิมมีแค่ maxLength ฝั่ง client เท่านั้น
    // ยิง API ตรงๆ ข้าม UI ใส่ข้อความยาวเท่าไหร่ก็ได้ ไม่มีอะไรกันเลย
    if (!title || title.trim().length === 0) {
      throw new Error('กรุณาระบุหัวข้อโพสต์');
    }

    // ผู้ใช้ที่ authenticated แล้ว (getCurrentUser ตรวจแล้วก่อนเรียกฟังก์ชันนี้) ต้องมีอยู่จริง
    // ใน DB เสมอ — เดิมถ้าไม่เจอ (เช่น user ถูกลบไปกลางที่ session ยังไม่หมดอายุ) จะเงียบๆ
    // สวมรอยเป็นโพสต์ของ user คนแรกในตารางแทน (ระบุตัวคนโพสต์ผิดคน) ควรปฏิเสธคำขอแทน
    const userCheck = await pool.query(
      'SELECT id, name, role, generation_id FROM ms_users WHERE id = $1',
      [requestedBy]
    );
    if (userCheck.rows.length === 0) {
      throw new Error('ไม่พบบัญชีผู้ใช้ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
    }
    const author = userCheck.rows[0] as { id: number; name: string; role: string; generation_id: number | null };
    // แอดมินโพสต์ประกาศจากหน้าวอลล์ได้เลย (แทนแท็บ "สร้างประกาศ" เดิมในหน้าแอดมิน) — หัวข้อ/เนื้อหาโพสต์ปกติ
    // ยาวได้เท่าประกาศ และเลือกหมวดเฉพาะแอดมิน (ประกาศทางการ ฯลฯ) ได้ · สมาชิกทั่วไปยังจำกัดเหมือนเดิม
    const isAdmin = author.role === 'admin';
    const longForm = isAdmin && postType !== 'poll';

    const lengthError =
      checkLength(title, longForm ? 'postTitle' : 'memberPostTitle', 'หัวข้อโพสต์') ||
      checkLength(content, longForm ? 'postContent' : 'memberPostContent', 'เนื้อหาโพสต์') ||
      checkLength(category, 'postCategory', 'หมวดหมู่') ||
      (postType === 'poll' && pollData
        ? checkLength(pollData.question, 'pollQuestion', 'คำถามโพล') ||
          (pollData.options || []).map((opt) => checkLength(opt, 'pollOption', 'ตัวเลือกโพลแต่ละข้อ')).find(Boolean) ||
          null
        : null);
    if (lengthError) throw new Error(lengthError);
    // โพล: คำถามที่ไม่ซ้ำหัวข้อ + รายละเอียด รวมเก็บช่องเดียว (tr_polls.description varchar(1000))
    // เนื้อหายาวได้ถึง 1000 แล้ว — รวมกันอาจเกินคอลัมน์ ให้ตอบเป็นข้อความแทน DB error
    if (postType === 'poll') {
      const description = pollDescription(title.trim(), pollData?.question?.trim() || title.trim(), (content || '').trim());
      if (description && description.length > FIELD_LIMITS.postContent) {
        throw new Error(`คำถามโพลรวมกับรายละเอียดต้องไม่เกิน ${FIELD_LIMITS.postContent} ตัวอักษร`);
      }
    }
    // getCategoryOptions คืนอาร์เรย์จากแคชตัวเดียวกันทุกครั้ง — ห้าม push ใส่ (จะปนหมวดแอดมินเข้าแคชของสมาชิก)
    const allowedCategories = [
      ...(await this.getCategoryOptions(false)),
      ...(isAdmin ? await this.getCategoryOptions(true) : []),
    ];
    if (!allowedCategories.includes(category)) {
      throw new Error('หมวดหมู่ไม่ถูกต้อง');
    }
    // กลุ่มผู้อ่าน: แอดมินเท่านั้นที่เจาะจงได้ — สมาชิกส่งค่าอื่นที่ไม่ใช่ 'all' มา = ปฏิเสธ ไม่แอบเปลี่ยนให้เงียบๆ
    const audience = parseAudience(audienceInput ?? 'all');
    if (!audience) throw new Error('กลุ่มผู้อ่านไม่ถูกต้อง');
    if (audience !== 'all' && !isAdmin) throw new Error('เฉพาะผู้ดูแลระบบที่เลือกกลุ่มผู้อ่านได้');

    // เขียนไฟล์รูปก่อน (sharp ตรวจว่าเป็นรูปจริง) — ถ้ารูปไหนเสีย จะไม่มีโพสต์ครึ่งๆ กลางๆ ค้างใน DB
    const imageUrls: string[] = [];
    try {
      for (const dataUrl of imageDataUrls) imageUrls.push(await savePostImageFromDataUrl(dataUrl));
    } catch (err) {
      await Promise.all(imageUrls.map((url) => deletePostImageFile(url)));
      throw err;
    }

    const isPoll = postType === 'poll';
    const pollOptions = (pollData?.options || []).map((opt) => opt?.trim()).filter((opt): opt is string => Boolean(opt));
    if (isPoll && pollOptions.length < 2) throw new Error('โพลต้องมีตัวเลือกอย่างน้อย 2 ตัวเลือก');

    // โพสต์ หรือ โพล (+ ตัวเลือก) + รูป อยู่ใน transaction เดียว พังขั้นไหนย้อนกลับทั้งหมด
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let created: Record<string, unknown> & { id: number };
      if (isPoll) {
        const question = title.trim();
        const { rows } = await client.query(
          `insert into tr_polls (author_id, category, question, description, points_per_vote, status, audience)
           values ($1, $2, $3, $4, $5, 'active', $6)
           returning *`,
          [requestedBy, category, question, pollDescription(question, pollData?.question?.trim() || question, content.trim()),
           pollData?.pointsPerVote || 5, audience]
        );
        created = { ...rows[0], kind: 'poll' };
        for (const opt of pollOptions) {
          await client.query(`insert into tr_poll_options (poll_id, option_text) values ($1, $2)`, [created.id, opt]);
        }
      } else {
        const { rows } = await client.query(
          `insert into tr_posts (requested_by, category, title, content, status, published_at, audience)
           values ($1, $2, $3, $4, 'published', now(), $5)
           returning *`,
          [requestedBy, category, title, content, audience]
        );
        created = { ...rows[0], kind: 'post' };
      }

      const fk = TARGET_SQL[isPoll ? 'poll' : 'post'].fk;
      for (const [i, url] of imageUrls.entries()) {
        await client.query(`insert into tr_post_images (${fk}, image_url, sort_order) values ($1, $2, $3)`, [
          created.id,
          url,
          i + 1,
        ]);
      }

      // โบนัสโพสต์แรก (ครั้งเดียวต่อคน — unique index ใน DB กันส่งพร้อมกัน · migration 064) แอดมินไม่ได้
      let firstPostPoints = 0;
      if (author.role !== 'admin') {
        const { rows: bonus } = await client.query(
          `INSERT INTO tr_point_transactions (user_id, points, reason, reference_id)
           VALUES ($1, $2, 'first_post', $3)
           ON CONFLICT (user_id) WHERE reason = 'first_post' DO NOTHING
           RETURNING points`,
          [requestedBy, FIRST_POST_BONUS, `${created.kind}-${created.id}`]
        );
        firstPostPoints = bonus[0]?.points ?? 0;
      }

      await client.query('COMMIT');
      // แจ้งเตือนเพื่อนร่วมรุ่น — นอก transaction พลาดก็ไม่กระทบโพสต์
      void this.notifyBatchmatesNewPost(author, created.kind as FeedTarget['kind'], created.id, title.trim()).catch((err) =>
        console.error('[feed] notify batchmates failed:', err)
      );
      return { ...created, images: imageUrls, firstPostPoints };
    } catch (err) {
      await client.query('ROLLBACK');
      await Promise.all(imageUrls.map((url) => deletePostImageFile(url)));
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * แจ้งเตือนเพื่อนร่วมรุ่น (อนุมัติแล้ว ไม่รวมตัวเอง) เมื่อมีโพสต์/โพลใหม่ — migration 064
   * ผู้โพสต์คนเดียวกันแจ้งได้ไม่เกิน 1 ครั้งต่อ 12 ชม. กันเพื่อนโดนแจ้งเตือนรัวเมื่อโพสต์ติดกันหลายอัน
   * reference_id = "id ผู้โพสต์:kind-id" ใช้เช็คช่วง 12 ชม. นี้
   */
  private async notifyBatchmatesNewPost(
    author: { id: number; name: string; role: string; generation_id: number | null },
    kind: FeedTarget['kind'],
    targetId: number,
    title: string
  ) {
    if (author.role === 'admin' || !author.generation_id) return;
    await pool.query(
      `WITH recent AS (
         SELECT 1 FROM tr_notifications
         WHERE type = 'batchmate_post' AND reference_id LIKE $1 || ':%' AND created_at > now() - interval '12 hours'
         LIMIT 1
       )
       INSERT INTO tr_notifications (user_id, type, title, message, link, reference_id)
       SELECT u.id, 'batchmate_post', $2, $3, $4, $1 || ':' || $5
       FROM ms_users u
       WHERE u.generation_id = $6 AND u.status = 'approved' AND u.id <> $7::int
         AND NOT EXISTS (SELECT 1 FROM recent)`,
      [
        String(author.id),
        `${author.name} เพื่อนร่วมรุ่นของคุณ${kind === 'poll' ? 'สร้างโพลใหม่' : 'โพสต์ใหม่'}`,
        `"${title.slice(0, 60)}" — แวะไปกดถูกใจหรือคอมเมนต์ทักทายกันหน่อย`,
        `/feed#${kind}-${targetId}`,
        `${kind}-${targetId}`,
        author.generation_id,
        author.id,
      ]
    );
  }

  /**
   * ปักหมุด / เลิกปักหมุดโพสต์ (แอดมิน) — โพสต์ที่ปักหมุดขึ้นบนสุดของฟีด (ORDER BY p.pinned DESC ใน getPosts)
   * คืน null ถ้าไม่พบโพสต์ที่แสดงอยู่ในฟีด
   */
  async setPinned(target: FeedTarget, pinned: boolean, adminId: number) {
    const t = TARGET_SQL[target.kind];
    const { rows } = await pool.query(
      `UPDATE ${t.table} SET pinned = $2
       WHERE id = $1 AND ${t.live}
       RETURNING id`,
      [target.id, pinned]
    );
    if (rows.length === 0) return null;

    try {
      await pool.query(
        `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id) VALUES ($1, $2, $3, $4)`,
        [adminId, pinned ? t.audit.pin : t.audit.unpin, target.kind, target.id]
      );
    } catch {
      // tr_audit_logs table optional (เหมือน deletePost)
    }
    return rows[0];
  }

  /** ลบโพสต์/โพลพร้อมข้อมูลที่เกี่ยวข้อง (แอดมินเท่านั้น) */
  async deletePost(target: FeedTarget, adminId: number) {
    const { rows: adminUser } = await pool.query(`select id, role from ms_users where id = $1`, [adminId]);
    if (!adminUser.length || adminUser[0].role !== 'admin') {
      throw new Error('เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถลบโพสต์ได้');
    }

    // ทุกขั้นอยู่ใน transaction เดียว + ปิดรายงานที่ค้างของเป้าหมายนี้ (เดิมรายงานค้าง pending ทั้งที่โพสต์หายไปแล้ว)
    const client = await pool.connect();
    let deleted: { id: number; title: string } | null = null;
    let imageUrls: string[] = [];
    try {
      await client.query('BEGIN');
      if (target.kind === 'poll') {
        const result = await deletePollCascade(client, target.id);
        imageUrls = result.imageUrls;
        deleted = result.poll ? { id: result.poll.id, title: result.poll.question } : null;
      } else {
        const result = await deletePostCascade(client, target.id);
        imageUrls = result.imageUrls;
        deleted = result.post;
      }
      if (deleted) {
        await client.query(
          `UPDATE tr_content_reports SET status = 'deleted', resolved_by = $3, resolved_at = now()
           WHERE target_type = $1 AND target_id = $2 AND status = 'pending'`,
          [target.kind, target.id, adminId]
        );
        await client.query(
          `insert into tr_audit_logs (actor_id, action, target_type, target_id) values ($1, $2, $3, $4)`,
          [adminId, TARGET_SQL[target.kind].audit.delete, target.kind, target.id]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    await Promise.all(imageUrls.map((url) => deletePostImageFile(url)));
    return deleted;
  }

  /**
   * แก้ไขโพสต์ — เฉพาะเจ้าของโพสต์ (คนสร้าง) เท่านั้น แอดมินลบได้แต่แก้คำพูดคนอื่นไม่ได้
   * - ข้อความ/หมวด/รูป แก้ได้เสมอ (keepImages = รูปเดิมที่เก็บไว้ตามลำดับ, newImages = data URL รูปใหม่)
   * - คำถาม/ตัวเลือกโพล แก้ได้เฉพาะตอนยังไม่มีใครโหวต กันเปลี่ยนคำถามหลังคนตอบไปแล้ว
   */
  async updatePost(
    target: FeedTarget,
    userId: number,
    data: {
      title: string;
      content: string;
      category: string;
      keepImages: string[];
      newImages: string[];
      poll?: { question: string; options: string[] };
      /** ไม่ส่งมา = คงกลุ่มผู้อ่านเดิม */
      audience?: unknown;
    }
  ) {
    const isPoll = target.kind === 'poll';
    const t = TARGET_SQL[target.kind];
    const { rows: found } = await pool.query(
      isPoll
        ? `SELECT author_id AS requested_by, author_id AS owner_id, COALESCE(description, '') AS current_content,
                  category AS current_category, audience AS current_audience
           FROM tr_polls WHERE id = $1 AND NOT is_hidden`
        : `SELECT requested_by, COALESCE(requested_by, published_by) AS owner_id, COALESCE(content, '') AS current_content,
                  category AS current_category, audience AS current_audience
           FROM tr_posts WHERE id = $1 AND status IN ('published', 'approved') AND NOT is_hidden`,
      [target.id]
    );
    if (found.length === 0) throw new Error(t.notFound);
    const post = found[0];
    if (post.owner_id !== userId) throw new Error(`แก้ไขได้เฉพาะเจ้าของ${t.noun}เท่านั้น`);

    const title = data.title.trim();
    const content = data.content.trim();
    const category = data.category.trim();
    if (!title) throw new Error(isPoll ? 'กรุณาระบุคำถามของโพล' : 'กรุณาระบุหัวข้อโพสต์');
    // โพสต์ของสมาชิกใช้เพดานสั้นกว่าประกาศของแอดมิน (เหมือนตอนสร้าง) — แอดมินโพสต์จากหน้าวอลล์ได้แล้ว
    // (requested_by = แอดมิน) จึงดูจาก role ของเจ้าของด้วย ไม่ใช่แค่ว่ามาจากฟอร์มสมาชิกหรือไม่
    const { rows: ownerRows } = await pool.query(`SELECT role FROM ms_users WHERE id = $1`, [userId]);
    const ownerIsAdmin = ownerRows[0]?.role === 'admin';
    const isMemberPost = post.requested_by !== null && !ownerIsAdmin;
    const lengthError =
      checkLength(title, isMemberPost ? 'memberPostTitle' : 'postTitle', 'หัวข้อโพสต์') ||
      // ข้อความเดิมที่ไม่ได้แก้ไม่ต้องตรวจซ้ำ — ข้อมูลที่ย้ายมา (เช่นรายละเอียดโพลจาก migration 040) อาจยาวกว่าเพดานปัจจุบัน
      (content === post.current_content ? null : checkLength(content, isMemberPost ? 'memberPostContent' : 'postContent', 'เนื้อหาโพสต์')) ||
      checkLength(category, 'postCategory', 'หมวดหมู่');
    if (lengthError) throw new Error(lengthError);
    // หมวดต้องอยู่ในรายการที่เลือกได้ (หมวดเฉพาะแอดมินสงวนให้แอดมิน) — หมวดเดิมของโพสต์คงไว้ได้เสมอ
    if (category !== post.current_category) {
      // สร้างอาร์เรย์ใหม่ — ผลของ getCategoryOptions เป็นอาร์เรย์ในแคช แก้ตรงๆ ไม่ได้
      const allowedCategories = [
        ...(await this.getCategoryOptions(false)),
        ...(ownerIsAdmin ? await this.getCategoryOptions(true) : []),
      ];
      if (!allowedCategories.includes(category)) throw new Error('หมวดหมู่ไม่ถูกต้อง');
    }
    // กลุ่มผู้อ่าน — เปลี่ยนได้เฉพาะแอดมิน (เจ้าของโพสต์เท่านั้นที่มาถึงตรงนี้)
    const audience = data.audience === undefined ? (post.current_audience as PostAudience) : parseAudience(data.audience);
    if (!audience) throw new Error('กลุ่มผู้อ่านไม่ถูกต้อง');
    if (audience !== post.current_audience && !ownerIsAdmin) throw new Error('เฉพาะผู้ดูแลระบบที่เลือกกลุ่มผู้อ่านได้');

    // โพล: หัวเรื่อง = คำถาม · แก้คำถาม/ตัวเลือกได้เฉพาะตอนยังไม่มีใครโหวต
    let pollUpdate: { question: string; options: string[] } | null = null;
    if (isPoll) {
      const { rows: current } = await pool.query(
        `SELECT pl.question, COALESCE(array_agg(po.option_text ORDER BY po.id) FILTER (WHERE po.id IS NOT NULL), '{}') AS options,
                (SELECT COUNT(*)::int FROM tr_poll_votes pv WHERE pv.poll_id = pl.id) AS vote_count
         FROM tr_polls pl LEFT JOIN tr_poll_options po ON po.poll_id = pl.id
         WHERE pl.id = $1 GROUP BY pl.id, pl.question`,
        [target.id]
      );
      const question = title;
      const options = data.poll ? data.poll.options.map((o) => o.trim()).filter(Boolean) : (current[0]?.options ?? []);
      const unchanged =
        current[0]?.question === question && JSON.stringify(current[0]?.options ?? []) === JSON.stringify(options);
      if (!unchanged) {
        if (current[0]?.vote_count > 0) throw new Error('โพลนี้มีคนโหวตแล้ว แก้คำถามหรือตัวเลือกไม่ได้');
        if (options.length < 2) throw new Error('โพลต้องมีตัวเลือกอย่างน้อย 2 ตัวเลือก');
        const pollError =
          checkLength(question, 'pollQuestion', 'คำถามโพล') ||
          options.map((opt: string) => checkLength(opt, 'pollOption', 'ตัวเลือกโพลแต่ละข้อ')).find(Boolean) ||
          null;
        if (pollError) throw new Error(pollError);
        pollUpdate = { question, options };
      }
    } else if (!content) {
      throw new Error('กรุณากรอกเนื้อหาของโพสต์');
    }

    const { rows: currentImages } = await pool.query(
      `SELECT image_url FROM tr_post_images WHERE ${t.fk} = $1 ORDER BY sort_order`,
      [target.id]
    );
    const existingUrls = currentImages.map((r) => r.image_url as string);
    // รับเฉพาะรูปที่เป็นของโพสต์นี้จริง — กันยิง API ใส่ URL รูปของโพสต์อื่น
    const keepImages = data.keepImages.filter((url, i, arr) => existingUrls.includes(url) && arr.indexOf(url) === i);
    if (keepImages.length + data.newImages.length > MAX_POST_IMAGES) {
      throw new Error(`แนบรูปได้ไม่เกิน ${MAX_POST_IMAGES} รูปต่อโพสต์`);
    }

    const newUrls: string[] = [];
    try {
      for (const dataUrl of data.newImages) newUrls.push(await savePostImageFromDataUrl(dataUrl));
    } catch (err) {
      await Promise.all(newUrls.map((url) => deletePostImageFile(url)));
      throw err;
    }
    const finalImages = [...keepImages, ...newUrls];

    const client = await pool.connect();
    let editedAt: string;
    try {
      await client.query('BEGIN');
      const { rows } = isPoll
        ? await client.query(
            `UPDATE tr_polls SET description = $2, category = $3, audience = $4, edited_at = now() WHERE id = $1 RETURNING edited_at`,
            [target.id, content && content !== title ? content : null, category, audience]
          )
        : await client.query(
            `UPDATE tr_posts SET title = $2, content = $3, category = $4, audience = $5, edited_at = now() WHERE id = $1 RETURNING edited_at`,
            [target.id, title, content, category, audience]
          );
      editedAt = rows[0].edited_at;

      await client.query(`DELETE FROM tr_post_images WHERE ${t.fk} = $1`, [target.id]);
      for (const [i, url] of finalImages.entries()) {
        await client.query(`INSERT INTO tr_post_images (${t.fk}, image_url, sort_order) VALUES ($1, $2, $3)`, [target.id, url, i + 1]);
      }

      if (pollUpdate) {
        // ยังไม่มีใครโหวต (ตรวจแล้วด้านบน) — ล็อกแถวโพลแล้วเช็คซ้ำ กันมีคนโหวตแทรกระหว่างแก้
        await client.query(`SELECT 1 FROM tr_polls WHERE id = $1 FOR UPDATE`, [target.id]);
        const { rows: votes } = await client.query(`SELECT 1 FROM tr_poll_votes WHERE poll_id = $1 LIMIT 1`, [target.id]);
        if (votes.length > 0) throw new Error('โพลนี้มีคนโหวตแล้ว แก้คำถามหรือตัวเลือกไม่ได้');
        await client.query(`UPDATE tr_polls SET question = $2 WHERE id = $1`, [target.id, pollUpdate.question]);
        await client.query(`DELETE FROM tr_poll_options WHERE poll_id = $1`, [target.id]);
        for (const opt of pollUpdate.options) {
          await client.query(`INSERT INTO tr_poll_options (poll_id, option_text) VALUES ($1, $2)`, [target.id, opt]);
        }
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      await Promise.all(newUrls.map((url) => deletePostImageFile(url)));
      throw err;
    } finally {
      client.release();
    }

    // ลบไฟล์รูปที่ถูกเอาออกหลัง commit แล้วเท่านั้น
    const removed = existingUrls.filter((url) => !finalImages.includes(url));
    await Promise.all(removed.map((url) => deletePostImageFile(url)));

    return {
      kind: target.kind,
      id: target.id,
      title,
      body: isPoll && content === title ? '' : content,
      category,
      images: finalImages,
      editedAt,
      audience,
      pollChanged: Boolean(pollUpdate),
    };
  }

  /** ดึง leaderboard คะแนนรวมของ alumni */
  async getLeaderboard(limit = 20) {
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.avatar_url, u.lifetime_points AS total_points, u.position, u.company,
              gen.label AS generation
       FROM ms_users u
       LEFT JOIN ms_generations gen ON gen.id = u.generation_id
       WHERE u.status = 'approved' AND ${alumniMemberSql('u')}
       ORDER BY u.lifetime_points DESC, u.name
       LIMIT $1`,
      [limit]
    );
    return rows;
  }

  /** สมาชิกที่เข้าร่วมเดือนนี้ — สำหรับวิดเจ็ต sidebar */
  async getBirthdayAlumni(currentMonth: number, limit = 5) {
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.avatar_url, gen.label as generation
       FROM ms_users u
       LEFT JOIN ms_generations gen ON gen.id = u.generation_id
       WHERE u.status = 'approved'
         AND EXTRACT(MONTH FROM u.created_at) = $1
       ORDER BY u.created_at DESC
       LIMIT $2`,
      [currentMonth, limit]
    );
    return rows;
  }

  /**
   * ส่งคำอวยพรวันเกิดให้ศิษย์เก่าอีกคน — ให้ +1 แต้มแก่ผู้ส่งจริงๆ (idempotent ต่อวัน)
   *
   * เดิม UI (feed-list.tsx handleSendWish) โชว์ "+1 แต้ม" ให้ผู้ใช้เห็น แต่ยิง PUT
   * /api/user/profile ด้วยฟิลด์ pointsAdded ซึ่งฝั่ง server ไม่เคยอ่านฟิลด์นี้เลย (เงียบๆ ทิ้งไป)
   * แต้มที่เห็นเป็นแค่ state ฝั่ง browser พอรีเฟรช/ล็อกอินใหม่ก็หายไป — ทำให้เป็นสัญญาปลอม
   * ย้ายมาเป็น endpoint เฉพาะที่ให้แต้มจริงใน DB และกันสแปม (ส่งซ้ำคนเดิมวันเดียวกันไม่ได้แต้มซ้ำ)
   * โดยใช้ tr_point_transactions เป็นตัวเช็คความซ้ำ (reason='birthday_wish', reference_id=`recipientId:วันที่`)
   *
   * 29 ธ.ค. 2569: เดิมให้แค่แต้มกับคนกด เจ้าของวันเกิดไม่ได้รับอะไรเลย — ตอนนี้ส่งการแจ้งเตือน
   * 'birthday_wish' (migration 068) ถึงเจ้าของวันเกิดใน transaction เดียวกับแต้ม (ครั้งแรกของวันเท่านั้น)
   */
  async sendBirthdayWish(senderId: number, recipientId: number): Promise<{ alreadySent: boolean }> {
    if (senderId === recipientId) {
      throw new Error('อวยพรวันเกิดให้ตัวเองไม่ได้');
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // ผู้รับต้องเป็นสมาชิกจริงที่วันเกิดตรงกับ "วันนี้" ตามเวลาไทย — เดิมไม่ตรวจเลย ส่งให้ id 1, 2, 3, ...
      // ไปเรื่อยๆ ได้แต้มคนละ +1 ทุกวัน และวันที่ใช้ UTC (หลัง 07:00 น. ถึงจะขึ้นวันใหม่)
      const { rows: recipient } = await client.query(
        `SELECT to_char((now() AT TIME ZONE 'Asia/Bangkok')::date, 'YYYY-MM-DD') AS today
         FROM ms_users
         WHERE id = $1 AND status = 'approved' AND birth_date IS NOT NULL
           AND to_char(birth_date, 'MM-DD') = to_char(now() AT TIME ZONE 'Asia/Bangkok', 'MM-DD')`,
        [recipientId]
      );
      if (recipient.length === 0) throw new Error('วันนี้ไม่ใช่วันเกิดของสมาชิกคนนี้');
      const referenceId = `${recipientId}:${recipient[0].today}`;

      // unique index (migration 028) — ส่งซ้ำ/กดซ้อนกันได้แต้มครั้งเดียว
      const { rows: inserted } = await client.query(
        `INSERT INTO tr_point_transactions (user_id, points, reason, reference_id) VALUES ($1, 1, 'birthday_wish', $2)
         ON CONFLICT (user_id, reason, reference_id) WHERE reason IN ('unlock_generation', 'birthday_wish', 'comment_post', 'comment_poll') DO NOTHING
         RETURNING id`,
        [senderId, referenceId]
      );
      const alreadySent = inserted.length === 0;

      if (!alreadySent) {
        const { rows: sender } = await client.query(
          `SELECT u.name, g.label AS generation
           FROM ms_users u LEFT JOIN ms_generations g ON g.id = u.generation_id
           WHERE u.id = $1`,
          [senderId]
        );
        const senderName = sender[0]?.name || 'เพื่อนสมาชิก';
        const senderGen = sender[0]?.generation ? ` (${sender[0].generation})` : '';
        await client.query(
          `INSERT INTO tr_notifications (user_id, type, title, message, link, reference_id)
           VALUES ($1, 'birthday_wish', $2, $3, '/feed', $4)`,
          [
            recipientId,
            `${senderName} อวยพรวันเกิดคุณ`,
            `${senderName}${senderGen} ส่งคำอวยพรวันเกิดถึงคุณ สุขสันต์วันเกิด ขอให้ปีนี้เป็นปีที่ดีของคุณ`,
            String(senderId),
          ]
        );
      }

      await client.query('COMMIT');
      return { alreadySent };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * id ของเจ้าของวันเกิดวันนี้ที่ผู้ใช้คนนี้อวยพรไปแล้ว — ให้ปุ่มในวิดเจ็ตขึ้น "ส่งแล้ว" หลังรีเฟรชด้วย
   * (เดิมจำไว้แค่ใน state ของหน้า รีเฟรชแล้วปุ่ม "อวยพร" กลับมา)
   */
  async getBirthdayWishedIds(senderId: number): Promise<number[]> {
    const { rows } = await pool.query(
      `SELECT split_part(reference_id, ':', 1)::int AS recipient_id
       FROM tr_point_transactions
       WHERE user_id = $1 AND reason = 'birthday_wish'
         AND split_part(reference_id, ':', 2) = to_char((now() AT TIME ZONE 'Asia/Bangkok')::date, 'YYYY-MM-DD')`,
      [senderId]
    );
    return rows.map((r) => Number(r.recipient_id));
  }

  /** ศิษย์เก่าแบบสุ่ม — สำหรับวิดเจ็ต icebreaker บน sidebar */
  async getRandomAlumniPool(excludeUserId: number, limit = 5) {
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.avatar_url, u.position, u.company, u.bio,
              gen.label as generation
       FROM ms_users u
       LEFT JOIN ms_generations gen ON gen.id = u.generation_id
       WHERE u.status = 'approved' AND ${alumniMemberSql('u')}
         AND u.id != $1
       ORDER BY RANDOM()
       LIMIT $2`,
      [excludeUserId, limit]
    );
    return rows;
  }
}

export const feedDbService = new FeedDbService();

/**
 * ลบโพสต์และข้อมูลที่ผูกอยู่ (คอมเมนต์/ไลก์, แถวรูป) — เรียกภายใน transaction ของผู้เรียก
 * คืน path รูปไว้ลบไฟล์บนดิสก์หลัง COMMIT (ใช้ทั้งปุ่มลบในฟีด และคิวรายงานเนื้อหา)
 */
export async function deletePostCascade(
  client: PoolClient,
  postId: number
): Promise<{ post: { id: number; title: string } | null; imageUrls: string[] }> {
  const { rows: images } = await client.query(`SELECT image_url FROM tr_post_images WHERE post_id = $1`, [postId]);
  await client.query(`DELETE FROM tr_post_interactions WHERE post_id = $1`, [postId]);
  const { rows } = await client.query(`DELETE FROM tr_posts WHERE id = $1 RETURNING id, title`, [postId]);
  return { post: rows[0] ?? null, imageUrls: rows.length > 0 ? images.map((r) => r.image_url) : [] };
}

/**
 * ลบโพลและข้อมูลที่ผูกอยู่ — ตัวเลือก โหวต คอมเมนต์/ถูกใจ แถวรูป ลบตาม FK (ON DELETE CASCADE)
 * เรียกภายใน transaction ของผู้เรียก คืน path รูปไว้ลบไฟล์หลัง COMMIT
 */
export async function deletePollCascade(
  client: PoolClient,
  pollId: number
): Promise<{ poll: { id: number; question: string } | null; imageUrls: string[] }> {
  const { rows: images } = await client.query(`SELECT image_url FROM tr_post_images WHERE poll_id = $1`, [pollId]);
  const { rows } = await client.query(`DELETE FROM tr_polls WHERE id = $1 RETURNING id, question`, [pollId]);
  return { poll: rows[0] ?? null, imageUrls: rows.length > 0 ? images.map((r) => r.image_url) : [] };
}
