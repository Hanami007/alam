import { NextResponse } from 'next/server';
import { publicErrorMessage } from '@/lib/api-error';
import { getCurrentUser } from '@/lib/auth';
import { pool } from '@/lib/db';
import { leaderService } from '@/modules/member/services/leader.service';
import { placementsFor } from '@/modules/shop/services/shop.service';

/**
 * GET /api/admin/yearbook — รายชื่อหนังสือรุ่น (ใช้ใน yearbook-grid)
 * เดิมมี POST/PUT/DELETE ให้แอดมินสร้าง "บัญชีปลอม" (รหัส MJxxxxxxxx, อีเมลสุ่ม, รูปสต็อก) และลบ users ตรงๆ
 * โดยไม่ล้างข้อมูลที่ผูกอยู่ — ไม่มีหน้าไหนเรียกใช้แล้ว จึงลบออก หนังสือรุ่นมาจากสมาชิกที่สมัครจริงเท่านั้น
 *
 * แบ่งหน้าฝั่ง server (28 ธ.ค. 2569 — ผู้ใช้ขอ "โชว์การ์ดแค่ส่วนนึงแล้วให้เลือกหน้า 2, 3 จะได้ไม่ช้า"):
 *   ?page=1&pageSize=20&gen=28&sort=latest|stars[&q=&career=&province=]
 *     → { items, total, totalAll, page, pageSize, medalRanks, mine }
 *     ดาว/ฉายา/สติกเกอร์ ดึงเฉพาะคนในหน้านั้น (+ รายการของฉัน) ไม่ดึงทั้งหนังสือรุ่น
 *   ?id=123 → { item } คนเดียว (ลิงก์ /search?user=ID จากการแจ้งเตือน)
 *   ไม่มี page/id → อาร์เรย์ทั้งหมดแบบเดิม (เผื่อโค้ดเก่าที่ยังเรียกอยู่)
 */

const MAX_PAGE_SIZE = 60;

// คอลัมน์ที่ส่งให้หน้าเว็บ — รหัสนักศึกษาแสดงเฉพาะคนที่เปิด "แสดงรหัสนักศึกษา" (แอดมินและเจ้าของเห็นเสมอ)
const SELECT_COLUMNS = `
  u.id,
  CASE WHEN u.show_student_id OR $1 OR u.id = $2 THEN u.student_id END as "studentId",
  u.name,
  COALESCE(u.nickname, '') as nickname,
  gen.label as generation,
  u.avatar_url as "avatarUrl",
  COALESCE(u.bio, '') as quote,
  COALESCE(u.company, '') as company,
  COALESCE(u.position, '') as position,
  COALESCE(u.is_available_for_mentorship, false) as "isAvailableForMentorship",
  u.student_status as "studentStatus",
  u.expected_graduation_year as "expectedGraduationYear",
  prov.label as province,
  ct.label as "careerType",
  u.created_at`;

const FROM_JOINS = `
  FROM ms_users u
  LEFT JOIN ms_generations gen ON gen.id = u.generation_id
  LEFT JOIN ms_locations prov ON prov.id = u.hometown_location_id
  LEFT JOIN ms_career_types ct ON ct.id = u.career_type_id`;

// บัญชีที่ยังรออนุมัติ/ถูกปฏิเสธ หรือไม่ได้เผยแพร่หนังสือรุ่น ไม่แสดง
const BASE_WHERE = `u.yearbook_published = true AND u.status = 'approved'`;

// ยอดดาวสะสมต่อคน (ใช้เรียง "ดาวมากสุด" และหาเหรียญ 3 อันดับแรก)
const STAR_JOIN = `LEFT JOIN (SELECT receiver_id, COUNT(*)::int AS c FROM tr_quote_stars GROUP BY receiver_id) st ON st.receiver_id = u.id`;

type Row = Record<string, any> & { id: number };

/** ดาว / ฉายา / สติกเกอร์ / Head รุ่น ของรายชื่อที่จะส่ง (ดึงเฉพาะ id ที่ส่งมา) */
async function enrich(rows: Row[], viewerId: number) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const [starRes, titleRes, stickerRes, leaders] = await Promise.all([
    // ดาวสะสมของคำคม (ระบบเดียวกับเมนูละลายแต้ม — tr_quote_stars) + วันนี้ผู้ดูให้ดาวคนนี้ไปแล้วหรือยัง
    pool.query(
      `SELECT receiver_id, COUNT(*)::int AS star_count,
              BOOL_OR(giver_id = $2 AND given_on = (now() AT TIME ZONE 'Asia/Bangkok')::date) AS starred_today
       FROM tr_quote_stars WHERE receiver_id = ANY($1::int[])
       GROUP BY receiver_id`,
      [ids, viewerId]
    ),
    // ฉายาที่ติดตัวแล้ว (เพื่อนเห็นด้วยครบ 3 คน) เรียงจากเสียงเห็นด้วยมากสุด — เท่ากันให้ฉายาที่เจ้าของเลือกโชว์ขึ้นก่อน
    pool.query(
      `SELECT t.owner_id, t.label, t.is_featured,
              (SELECT COUNT(*)::int FROM tr_title_votes v WHERE v.title_id = t.id) AS vote_count
       FROM tr_user_titles t
       WHERE t.owner_id = ANY($1::int[]) AND t.status = 'active'
       ORDER BY vote_count DESC, t.is_featured DESC, t.activated_at`,
      [ids]
    ),
    // สติกเกอร์ที่เพื่อนแปะบนคำคม (จากเมนูละลายแต้ม): stickers = รวมตามแบบ, placements = ทีละชิ้นพร้อมชื่อคนแปะ
    pool.query(
      `SELECT qs.id AS placement_id, qs.to_user_id, qs.from_user_id, f.name AS from_name,
              s.id, s.name, s.image_url, s.emoji, s.rarity
       FROM tr_quote_stickers qs
       JOIN ms_stickers s ON s.id = qs.sticker_id
       LEFT JOIN ms_users f ON f.id = qs.from_user_id
       WHERE qs.to_user_id = ANY($1::int[])
       ORDER BY qs.created_at DESC, qs.id DESC`,
      [ids]
    ),
    leaderService.listLeaders(),
  ]);

  const stars = new Map<number, { star_count: number; starred_today: boolean }>();
  for (const s of starRes.rows) stars.set(s.receiver_id, s);

  const titles = new Map<number, { label: string; isFeatured: boolean; voteCount: number }[]>();
  for (const t of titleRes.rows) {
    titles.set(t.owner_id, [
      ...(titles.get(t.owner_id) ?? []),
      { label: t.label, isFeatured: t.is_featured, voteCount: t.vote_count },
    ]);
  }

  const placementRows: Parameters<typeof placementsFor>[0] = stickerRes.rows;
  const leaderIds = new Set(leaders.map((l) => l.userId));

  return rows.map((r) => ({
    ...r,
    isGenerationLeader: leaderIds.has(r.id),
    starCount: stars.get(r.id)?.star_count ?? 0,
    starredToday: Boolean(stars.get(r.id)?.starred_today),
    titles: titles.get(r.id) ?? [],
    ...placementsFor(placementRows, r.id),
  }));
}

export async function GET(req: Request) {
  try {
    const viewer = await getCurrentUser();
    const isAdmin = viewer?.role === 'admin';
    const viewerId = viewer?.id ?? 0;
    const sp = new URL(req.url).searchParams;

    // ─── คนเดียว (?id=) ───────────────────────────────────────────────
    const idParam = sp.get('id');
    if (idParam !== null) {
      const id = Number(idParam);
      if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ item: null });
      const { rows } = await pool.query(
        `SELECT ${SELECT_COLUMNS} ${FROM_JOINS} WHERE ${BASE_WHERE} AND u.id = $3`,
        [isAdmin, viewerId, id]
      );
      const [item] = await enrich(rows, viewerId);
      return NextResponse.json({ item: item ?? null });
    }

    // ─── แบบเดิม: ทั้งหมด (ไม่มี ?page=) ────────────────────────────────
    if (!sp.has('page')) {
      const { rows } = await pool.query(
        `SELECT ${SELECT_COLUMNS} ${FROM_JOINS} WHERE ${BASE_WHERE} ORDER BY u.id DESC`,
        [isAdmin, viewerId]
      );
      return NextResponse.json(await enrich(rows, viewerId));
    }

    // ─── แบ่งหน้า ─────────────────────────────────────────────────────
    const pageSize = Math.min(Math.max(Number(sp.get('pageSize')) || 20, 1), MAX_PAGE_SIZE);
    const sort = sp.get('sort') === 'stars' ? 'stars' : 'latest';

    // ตัวกรอง — ค่าทุกตัวส่งเป็นพารามิเตอร์ ไม่ต่อสตริง SQL
    const params: unknown[] = [isAdmin, viewerId];
    // $1/$2 ต้องถูกอ้างในทุกคิวรีที่ส่ง params ชุดนี้ (คิวรีนับจำนวนไม่ได้เลือกคอลัมน์ที่ใช้มัน) ไม่งั้น Postgres เดาชนิดไม่ได้
    const where: string[] = [BASE_WHERE, '$1::boolean IS NOT NULL', '$2::int IS NOT NULL'];
    const gen = (sp.get('gen') || '').replace(/\D/g, '');
    if (gen) {
      params.push(gen);
      // เลขรุ่นจาก gen_number (ถ้ามี) ไม่งั้นแกะจาก label "รุ่น 28" — ตรงกับตัวกรองเดิมฝั่งหน้าเว็บ
      where.push(`COALESCE(gen.gen_number::text, regexp_replace(COALESCE(gen.label, ''), '\\D', '', 'g')) = $${params.length}`);
    }
    const career = sp.get('career');
    if (career) {
      params.push(career);
      where.push(`ct.label = $${params.length}`);
    }
    const province = sp.get('province');
    if (province) {
      params.push(province);
      where.push(`prov.label = $${params.length}`);
    }
    const q = (sp.get('q') || '').trim().toLowerCase();
    if (q) {
      params.push(`%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
      const p = `$${params.length}`;
      // รหัสนักศึกษาค้นได้เฉพาะคนที่เปิดให้เห็น (เหมือนคอลัมน์ studentId ที่ส่งออก)
      where.push(`(lower(u.name) LIKE ${p} OR lower(COALESCE(u.nickname, '')) LIKE ${p} OR lower(COALESCE(u.bio, '')) LIKE ${p}
        OR lower(COALESCE(u.position, '')) LIKE ${p} OR lower(COALESCE(u.company, '')) LIKE ${p}
        OR ((u.show_student_id OR $1 OR u.id = $2) AND COALESCE(u.student_id, '') LIKE ${p}))`);
    }
    const whereSql = where.join(' AND ');
    // ดาวมากสุด → น้อยสุด · ดาวเท่ากันคนที่ใหม่กว่าก่อน (ลำดับเดียวกับเดิม)
    const orderSql = sort === 'stars' ? 'COALESCE(st.c, 0) DESC, u.id DESC' : 'u.id DESC';

    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*)::int AS n ${FROM_JOINS} WHERE ${whereSql}`,
      params
    );
    const total: number = countRows[0]?.n ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(Math.max(Number(sp.get('page')) || 1, 1), totalPages);

    const pageParams = [...params, pageSize, (page - 1) * pageSize];
    const [pageRes, allRes, medalRes, mineRes] = await Promise.all([
      pool.query(
        `SELECT ${SELECT_COLUMNS} ${FROM_JOINS} ${STAR_JOIN}
         WHERE ${whereSql}
         ORDER BY ${orderSql}
         LIMIT $${pageParams.length - 1} OFFSET $${pageParams.length}`,
        pageParams
      ),
      // จำนวนทั้งหนังสือรุ่น (ปุ่ม "ทุกรุ่น") ไม่ขึ้นกับตัวกรอง
      gen || career || province || q
        ? pool.query(`SELECT COUNT(*)::int AS n ${FROM_JOINS} WHERE ${BASE_WHERE}`)
        : Promise.resolve({ rows: [{ n: total }] }),
      // เหรียญดาวเด่น 3 อันดับแรก นับทั้งหนังสือรุ่น ไม่ขึ้นกับตัวกรอง · ต้องมีดาวอย่างน้อย 1 ดวง
      pool.query(
        `SELECT u.id ${FROM_JOINS} JOIN (SELECT receiver_id, COUNT(*)::int AS c FROM tr_quote_stars GROUP BY receiver_id) st ON st.receiver_id = u.id
         WHERE ${BASE_WHERE} AND st.c > 0
         ORDER BY st.c DESC, u.id DESC LIMIT 3`
      ),
      // รายการของฉัน (ปุ่มแก้ไขของฉันต้องใช้ แม้ไม่ได้อยู่ในหน้านี้)
      viewerId
        ? pool.query(`SELECT ${SELECT_COLUMNS} ${FROM_JOINS} WHERE ${BASE_WHERE} AND u.id = $2`, [isAdmin, viewerId])
        : Promise.resolve({ rows: [] as Row[] }),
    ]);

    const pageRows: Row[] = pageRes.rows;
    const mineRow: Row | undefined = mineRes.rows[0];
    const enriched = await enrich(
      mineRow && !pageRows.some((r) => r.id === mineRow.id) ? [...pageRows, mineRow] : pageRows,
      viewerId
    );
    const mine = mineRow ? enriched.find((r) => r.id === mineRow.id) ?? null : null;
    const items = enriched.filter((r) => pageRows.some((p) => p.id === r.id));

    const medalRanks: Record<number, number> = {};
    medalRes.rows.forEach((r: { id: number }, i: number) => {
      medalRanks[r.id] = i + 1;
    });

    return NextResponse.json({
      items,
      total,
      totalAll: allRes.rows[0]?.n ?? total,
      page,
      pageSize,
      medalRanks,
      mine,
    });
  } catch (err: any) {
    console.error('[API /api/admin/yearbook GET] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'Error fetching yearbook list') }, { status: 500 });
  }
}
