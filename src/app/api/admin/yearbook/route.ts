import { NextResponse } from 'next/server';
import { publicErrorMessage } from '@/lib/api-error';
import { getCurrentUser } from '@/lib/auth';
import { pool } from '@/lib/db';
import { leaderService } from '@/modules/member/services/leader.service';

/**
 * GET /api/admin/yearbook — รายชื่อหนังสือรุ่น (ใช้ใน yearbook-grid)
 * เดิมมี POST/PUT/DELETE ให้แอดมินสร้าง "บัญชีปลอม" (รหัส MJxxxxxxxx, อีเมลสุ่ม, รูปสต็อก) และลบ users ตรงๆ
 * โดยไม่ล้างข้อมูลที่ผูกอยู่ — ไม่มีหน้าไหนเรียกใช้แล้ว จึงลบออก หนังสือรุ่นมาจากสมาชิกที่สมัครจริงเท่านั้น
 */
export async function GET() {
  try {
    const viewer = await getCurrentUser();
    // รหัสนักศึกษาแสดงเฉพาะคนที่เปิด "แสดงรหัสนักศึกษา" (แอดมินและเจ้าของเห็นเสมอ)
    const { rows } = await pool.query(`
      SELECT 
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
        u.created_at
      FROM ms_users u
      LEFT JOIN ms_generations gen ON gen.id = u.generation_id
      LEFT JOIN ms_locations prov ON prov.id = u.hometown_location_id
      LEFT JOIN ms_career_types ct ON ct.id = u.career_type_id
      WHERE u.yearbook_published = true
        AND u.status = 'approved'  -- บัญชีที่ยังรออนุมัติ/ถูกปฏิเสธ ไม่แสดงในหนังสือรุ่น
      ORDER BY u.id DESC
    `, [viewer?.role === 'admin', viewer?.id ?? 0]);

    // ดาวสะสมของคำคม (ระบบเดียวกับเมนูละลายแต้ม — tr_quote_stars) + วันนี้ผู้ดูให้ดาวคนนี้ไปแล้วหรือยัง
    const stars = new Map<number, { star_count: number; starred_today: boolean }>();
    if (rows.length > 0) {
      const { rows: starRows } = await pool.query(
        `SELECT receiver_id, COUNT(*)::int AS star_count,
                BOOL_OR(giver_id = $2 AND given_on = (now() AT TIME ZONE 'Asia/Bangkok')::date) AS starred_today
         FROM tr_quote_stars WHERE receiver_id = ANY($1::int[])
         GROUP BY receiver_id`,
        [rows.map((r) => r.id), viewer?.id ?? 0]
      );
      for (const s of starRows) stars.set(s.receiver_id, s);
    }

    // ฉายาที่ติดตัวแล้ว (เพื่อนเห็นด้วยครบ 3 คน) เรียงจากเสียงเห็นด้วยมากสุด — เท่ากันให้ฉายาที่เจ้าของเลือกโชว์ขึ้นก่อน
    const titles = new Map<number, { label: string; isFeatured: boolean; voteCount: number }[]>();
    if (rows.length > 0) {
      const { rows: titleRows } = await pool.query(
        `SELECT t.owner_id, t.label, t.is_featured,
                (SELECT COUNT(*)::int FROM tr_title_votes v WHERE v.title_id = t.id) AS vote_count
         FROM tr_user_titles t
         WHERE t.owner_id = ANY($1::int[]) AND t.status = 'active'
         ORDER BY vote_count DESC, t.is_featured DESC, t.activated_at`,
        [rows.map((r) => r.id)]
      );
      for (const t of titleRows) {
        titles.set(t.owner_id, [
          ...(titles.get(t.owner_id) ?? []),
          { label: t.label, isFeatured: t.is_featured, voteCount: t.vote_count },
        ]);
      }
    }

    // สติกเกอร์ที่เพื่อนแปะบนคำคม (จากเมนูละลายแต้ม) รวมตามแบบ — แบบเดียวกันแปะหลายครั้งนับเป็น count
    type QuoteSticker = { id: number; name: string; imageUrl: string | null; emoji: string | null; rarity: string; count: number };
    const stickers = new Map<number, QuoteSticker[]>();
    if (rows.length > 0) {
      const { rows: stickerRows } = await pool.query(
        `SELECT qs.to_user_id, s.id, s.name, s.image_url, s.emoji, s.rarity, COUNT(*)::int AS count
         FROM tr_quote_stickers qs JOIN ms_stickers s ON s.id = qs.sticker_id
         WHERE qs.to_user_id = ANY($1::int[])
         GROUP BY qs.to_user_id, s.id
         ORDER BY qs.to_user_id, MIN(qs.created_at)`,
        [rows.map((r) => r.id)]
      );
      for (const s of stickerRows) {
        stickers.set(s.to_user_id, [
          ...(stickers.get(s.to_user_id) ?? []),
          { id: s.id, name: s.name, imageUrl: s.image_url, emoji: s.emoji, rarity: s.rarity, count: s.count },
        ]);
      }
    }

    const leaderIds = new Set((await leaderService.listLeaders()).map((l) => l.userId));

    return NextResponse.json(
      rows.map((r) => ({
        ...r,
        isGenerationLeader: leaderIds.has(r.id),
        starCount: stars.get(r.id)?.star_count ?? 0,
        starredToday: Boolean(stars.get(r.id)?.starred_today),
        titles: titles.get(r.id) ?? [],
        stickers: stickers.get(r.id) ?? [],
      }))
    );
  } catch (err: any) {
    console.error('[API /api/admin/yearbook GET] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'Error fetching yearbook list') }, { status: 500 });
  }
}
