import { pool } from '@/lib/db';

/**
 * สถิติภาพรวมสำหรับแท็บ "สถิติ" ในหน้าจัดการระบบ (แอดมินเท่านั้น — ดู /api/admin/stats)
 * นับจากข้อมูลจริงใน DB ทั้งหมด ไม่นับบัญชีแอดมินเป็นสมาชิก
 */

export interface CountItem {
  label: string;
  count: number;
}

export interface AdminStats {
  generatedAt: string;
  members: {
    total: number;
    approved: number;
    pending: number;
    rejected: number;
    alumni: number;
    studying: number;
    mentors: number;
    inYearbook: number;
    newLast30Days: number;
    /** ผู้ใช้ active จาก users.last_active_at (อัปเดตทุกครั้งที่ใช้งาน ไม่เกิน 5 นาทีครั้ง) */
    activeNow: number;
    activeToday: number;
    active7Days: number;
    activeLast30Days: number;
    generationLeaders: number;
  };
  signupsByMonth: CountItem[];
  byGeneration: CountItem[];
  hometownProvinces: CountItem[];
  workLocations: CountItem[];
  careerTypes: CountItem[];
  topCompanies: CountItem[];
  engagement: {
    publishedPosts: number;
    comments: number;
    postReactions: number;
    commentReactions: number;
    pollVotes: number;
    yearbookStars: number;
    hofVotesCurrentCampaign: number;
    photos: number;
    postsLast30Days: number;
    commentsLast30Days: number;
  };
  topContributors: { id: number; name: string; generation: string | null; points: number }[];
  moderation: {
    pendingReports: number;
    hiddenPosts: number;
    hiddenComments: number;
    bannedKeywords: number;
  };
}

// สมาชิกที่นับในสถิติ = อนุมัติแล้ว และไม่ใช่แอดมิน
const MEMBER = `u.role = 'alumni' AND u.status = 'approved'`;

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await pool.query(sql, params);
  return Number(rows[0]?.count ?? 0);
}

/** ตารางที่ migration ใหม่สร้าง (เช่น tr_comment_reactions) อาจยังไม่มีในเครื่องที่ยังไม่รัน migrate — นับเป็น 0 */
async function countIfTableExists(table: string, sql: string): Promise<number> {
  const { rows } = await pool.query(`SELECT to_regclass($1) IS NOT NULL AS ok`, [table]);
  return rows[0]?.ok ? count(sql) : 0;
}

async function countItems(sql: string): Promise<CountItem[]> {
  const { rows } = await pool.query(sql);
  return rows.map((r) => ({ label: String(r.label), count: Number(r.count) }));
}

/**
 * ผู้ใช้ active (ไม่นับแอดมิน)
 * - ออนไลน์ตอนนี้: ใช้งานภายใน 10 นาที (last_active_at อัปเดตไม่เกิน 5 นาทีครั้ง)
 * - วันนี้: ตั้งแต่เที่ยงคืนเวลาไทย
 * ถ้ายังไม่ได้รัน migration (ไม่มี last_active_at) ใช้จำนวนคนที่ล็อกอินใน 30 วันจาก sessions แทน
 */
async function getActiveUsers() {
  try {
    const { rows } = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE last_active_at >= now() - interval '10 minutes')::int AS now,
        COUNT(*) FILTER (WHERE last_active_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok'))::int AS today,
        COUNT(*) FILTER (WHERE last_active_at >= now() - interval '7 days')::int AS d7,
        COUNT(*) FILTER (WHERE last_active_at >= now() - interval '30 days')::int AS d30
      FROM ms_users WHERE role = 'alumni'
    `);
    const r = rows[0];
    return { activeNow: r.now, activeToday: r.today, active7Days: r.d7, activeLast30Days: r.d30 };
  } catch {
    const d30 = await count(`
      SELECT COUNT(DISTINCT s.user_id) AS count
      FROM sys_sessions s JOIN ms_users u ON u.id = s.user_id
      WHERE u.role = 'alumni' AND s.created_at >= now() - interval '30 days'
    `);
    return { activeNow: 0, activeToday: 0, active7Days: 0, activeLast30Days: d30 };
  }
}

export class AdminStatsService {
  async getStats(): Promise<AdminStats> {
    const [
      members,
      activeUsers,
      signupsByMonth,
      byGeneration,
      hometownProvinces,
      workLocations,
      careerTypes,
      topCompanies,
      engagementRow,
      commentReactions,
      yearbookStars,
      bannedKeywords,
      pendingReports,
      topContributors,
    ] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE u.role = 'alumni')::int AS total,
          COUNT(*) FILTER (WHERE ${MEMBER})::int AS approved,
          COUNT(*) FILTER (WHERE u.role = 'alumni' AND u.status = 'pending')::int AS pending,
          COUNT(*) FILTER (WHERE u.role = 'alumni' AND u.status = 'rejected')::int AS rejected,
          COUNT(*) FILTER (WHERE ${MEMBER} AND u.student_status = 'alumni')::int AS alumni,
          COUNT(*) FILTER (WHERE ${MEMBER} AND u.student_status = 'studying')::int AS studying,
          COUNT(*) FILTER (WHERE ${MEMBER} AND u.is_available_for_mentorship)::int AS mentors,
          COUNT(*) FILTER (WHERE ${MEMBER} AND u.yearbook_published)::int AS in_yearbook,
          COUNT(*) FILTER (WHERE u.role = 'alumni' AND u.created_at >= now() - interval '30 days')::int AS new_30
        FROM ms_users u
      `),
      getActiveUsers(),
      // สมัครรายเดือน 12 เดือนล่าสุด (รวมเดือนที่ไม่มีคนสมัครเป็น 0)
      countItems(`
        SELECT to_char(m.month, 'YYYY-MM') AS label, COUNT(u.id) AS count
        -- นับเดือนตามเวลาไทย (DB เป็น UTC — คนสมัครช่วง 00:00–06:59 น. วันที่ 1 จะถูกนับเป็นเดือนก่อน)
        FROM generate_series(date_trunc('month', now() AT TIME ZONE 'Asia/Bangkok') - interval '11 months',
                             date_trunc('month', now() AT TIME ZONE 'Asia/Bangkok'), interval '1 month') AS m(month)
        LEFT JOIN ms_users u ON u.role = 'alumni' AND date_trunc('month', u.created_at AT TIME ZONE 'Asia/Bangkok') = m.month
        GROUP BY m.month ORDER BY m.month
      `),
      // จำนวนสมาชิกต่อรุ่น เรียงตามเลขรุ่น (ข้อมูลเชิงลำดับ ไม่ใช่จัดอันดับ)
      countItems(`
        SELECT g.label, COUNT(*) AS count
        FROM ms_users u JOIN ms_generations g ON g.id = u.generation_id
        WHERE ${MEMBER}
        GROUP BY g.label, g.gen_number
        ORDER BY COALESCE(g.gen_number, 0)
      `),
      countItems(`
        SELECT p.label, COUNT(*) AS count
        FROM ms_users u JOIN ms_locations p ON p.id = u.hometown_location_id
        WHERE ${MEMBER}
        GROUP BY p.label ORDER BY count DESC, p.label LIMIT 8
      `),
      countItems(`
        SELECT p.label, COUNT(*) AS count
        FROM ms_users u JOIN ms_locations p ON p.id = u.work_location_id
        WHERE ${MEMBER}
        GROUP BY p.label ORDER BY count DESC, p.label LIMIT 8
      `),
      countItems(`
        SELECT c.label, COUNT(*) AS count
        FROM ms_users u JOIN ms_career_types c ON c.id = u.career_type_id
        WHERE ${MEMBER} AND (u.company IS NOT NULL OR u.position IS NOT NULL)
        GROUP BY c.label ORDER BY count DESC, c.label
      `),
      countItems(`
        SELECT btrim(u.company) AS label, COUNT(*) AS count
        FROM ms_users u
        WHERE ${MEMBER} AND btrim(coalesce(u.company, '')) <> ''
        GROUP BY btrim(u.company) ORDER BY count DESC, label LIMIT 5
      `),
      pool.query(`
        SELECT
          ((SELECT COUNT(*) FROM tr_posts WHERE status IN ('published', 'approved')) + (SELECT COUNT(*) FROM tr_polls))::int AS published_posts,
          (SELECT COUNT(*) FROM tr_post_interactions WHERE type = 'comment')::int AS comments,
          (SELECT COUNT(*) FROM tr_post_interactions WHERE type IN ('reaction', 'like'))::int AS post_reactions,
          (SELECT COUNT(*) FROM tr_poll_votes)::int AS poll_votes,
          (SELECT COUNT(*) FROM tr_hof_votes
            WHERE campaign_id = (SELECT id FROM ms_hof_campaigns ORDER BY id DESC LIMIT 1))::int AS hof_votes,
          (SELECT COUNT(DISTINCT photo_id) FROM tr_photo_tags)::int AS photos,
          ((SELECT COUNT(*) FROM tr_posts WHERE created_at >= now() - interval '30 days')
            + (SELECT COUNT(*) FROM tr_polls WHERE created_at >= now() - interval '30 days'))::int AS posts_30,
          (SELECT COUNT(*) FROM tr_post_interactions
            WHERE type = 'comment' AND created_at >= now() - interval '30 days')::int AS comments_30,
          ((SELECT COUNT(*) FROM tr_posts WHERE is_hidden) + (SELECT COUNT(*) FROM tr_polls WHERE is_hidden))::int AS hidden_posts,
          (SELECT COUNT(*) FROM tr_post_interactions WHERE type = 'comment' AND is_hidden)::int AS hidden_comments
      `),
      countIfTableExists('tr_comment_reactions', `SELECT COUNT(*) AS count FROM tr_comment_reactions`),
      countIfTableExists('tr_quote_stars', `SELECT COUNT(*) AS count FROM tr_quote_stars`),
      countIfTableExists('ms_banned_keywords', `SELECT COUNT(*) AS count FROM ms_banned_keywords`),
      countIfTableExists('tr_content_reports', `SELECT COUNT(*) AS count FROM tr_content_reports WHERE status = 'pending'`),
      pool.query(`
        SELECT u.id, u.name, g.label AS generation, u.total_points AS points
        FROM ms_users u LEFT JOIN ms_generations g ON g.id = u.generation_id
        WHERE ${MEMBER} AND u.total_points > 0
        ORDER BY u.total_points DESC, u.name LIMIT 5
      `),
    ]);

    const m = members.rows[0];
    const generationLeaders = await countIfTableExists('ms_generations', `SELECT COUNT(*) AS count FROM ms_generations WHERE leader_user_id IS NOT NULL`);
    const e = engagementRow.rows[0];
    return {
      generatedAt: new Date().toISOString(),
      members: {
        total: m.total,
        approved: m.approved,
        pending: m.pending,
        rejected: m.rejected,
        alumni: m.alumni,
        studying: m.studying,
        mentors: m.mentors,
        inYearbook: m.in_yearbook,
        newLast30Days: m.new_30,
        ...activeUsers,
        generationLeaders,
      },
      signupsByMonth,
      byGeneration,
      hometownProvinces,
      workLocations,
      careerTypes,
      topCompanies,
      engagement: {
        publishedPosts: e.published_posts,
        comments: e.comments,
        postReactions: e.post_reactions,
        commentReactions,
        pollVotes: e.poll_votes,
        yearbookStars,
        hofVotesCurrentCampaign: e.hof_votes,
        photos: e.photos,
        postsLast30Days: e.posts_30,
        commentsLast30Days: e.comments_30,
      },
      topContributors: topContributors.rows.map((r) => ({
        id: r.id,
        name: r.name,
        generation: r.generation,
        points: r.points,
      })),
      moderation: {
        pendingReports,
        hiddenPosts: e.hidden_posts,
        hiddenComments: e.hidden_comments,
        bannedKeywords,
      },
    };
  }
}

export const adminStatsService = new AdminStatsService();
