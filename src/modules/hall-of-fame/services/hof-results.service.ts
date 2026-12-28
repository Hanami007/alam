import { pool } from '@/lib/db';
import { randomBytes, createHash, timingSafeEqual } from 'crypto';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface HofResultRecord {
  id: number;
  campaignId: number;
  campaignTitle: string;
  quarter: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  finalizedAt: string;
  rank: number;
  userId: number;
  totalVotes: number;
  totalPoints: number;
  // Snapshot ณ วันประกาศ
  name: string;
  avatarUrl: string | null;
  company: string | null;
  position: string | null;
  generation: string | null;
  achievement: string | null;
}

export interface HofCampaignWithResults {
  id: number;
  title: string;
  status: 'open' | 'closed' | 'finalized';
  cycleNumber: number | null;
  quarter: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  autoCloseAt: string | null;
  finalizedAt: string | null;
  totalVotes: number;
  totalCandidates: number;
  top10: HofResultRecord[];
  /**
   * คะแนนสดของรอบที่ยังไม่ประกาศผล (ผู้เข้าชิงทุกคน เรียงแบบเดียวกับตอนประกาศผล) — รอบที่ประกาศแล้วเป็น []
   * เดิมหน้าแอดมินขึ้นหัวข้อ "อันดับปัจจุบัน (Real-time)" แต่ไม่มีข้อมูลส่งมา จึงไม่เห็นคะแนนเลยจนกว่าจะกดประกาศผล
   */
  liveStandings: HofLiveStanding[];
  /** อันดับ 1–3 ของแต่ละรุ่นที่บันทึกไว้ตอนประกาศผล (เรียงตามเลขรุ่น) — รอบที่ยังไม่ประกาศเป็น [] */
  generationTop3: HofGenerationTop3[];
  /**
   * พรีวิวอันดับ 1–3 แต่ละรุ่นแบบสด ของรอบที่ยังไม่ประกาศผล — คำนวณเฉพาะหน้าแอดมิน (includeLive)
   * route สาธารณะได้ [] เสมอ (ไม่หลุดคะแนนระหว่างรอบ) · รอบที่ประกาศแล้วเป็น []
   */
  liveGenerationTop3: HofGenerationTop3[];
}

/** ผู้ติดอันดับในรุ่น 1 คน */
export interface HofGenerationRankEntry {
  rank: number; // 1–3
  candidateId: number;
  /** null = สมาชิกถูกลบไปแล้ว (ผลที่ประกาศยังอยู่พร้อม snapshot) */
  userId: number | null;
  name: string;
  avatarUrl: string | null;
  totalVotes: number;
  totalPoints: number;
}

/** อันดับ 1–3 ของรุ่นหนึ่งในรอบหนึ่ง */
export interface HofGenerationTop3 {
  /** null = รุ่นถูกลบออกจาก ms_generations ภายหลัง (ยังมี label จาก snapshot) */
  generationId: number | null;
  generation: string | null;
  entries: HofGenerationRankEntry[];
}

export interface HofLiveStanding {
  candidateId: number;
  userId: number;
  name: string;
  avatarUrl: string | null;
  generation: string | null;
  /** ผู้ถูกเสนอชื่อที่ยังไม่จบ (นักศึกษาปัจจุบัน) โหวตไม่ได้และไม่ติดอันดับตอนประกาศผล */
  eligible: boolean;
  totalVotes: number;
  totalPoints: number;
  sameGenerationVotes: number;
  otherGenerationVotes: number;
}

const RESULT_SELECT = `
  SELECT
    hcand.id,
    hcand.campaign_id,
    hc.title          AS campaign_title,
    hc.quarter,
    hc.period_start::text,
    hc.period_end::text,
    hc.finalized_at::text,
    hcand.final_rank  AS rank,
    hcand.user_id,
    COUNT(hv.id)::int                AS total_votes,
    COALESCE(SUM(hv.points), 0)::int AS total_points,
    hcand.snapshot_name       AS name,
    hcand.snapshot_avatar     AS avatar_url,
    hcand.snapshot_company    AS company,
    hcand.snapshot_position   AS position,
    hcand.snapshot_generation AS generation,
    hcand.description         AS achievement
  FROM tr_hof_candidates hcand
  JOIN ms_hof_campaigns hc ON hc.id = hcand.campaign_id
  LEFT JOIN tr_hof_votes hv ON hv.candidate_id = hcand.id
`;
const RESULT_GROUP = `GROUP BY hcand.id, hc.id`;

/**
 * อันดับ 1–3 ของแต่ละรุ่น นับสดจาก tr_hof_votes — ใช้ทั้งตอนประกาศผล (finalizeCampaign) และพรีวิวสดหน้าแอดมิน
 * เรียงแบบเดียวกับอันดับรวม (โหวตมาก → แต้มมาก) แล้วตัดสินเสมอด้วยชื่อ → id ผู้เข้าชิง (ผลไม่สลับไปมา)
 * นับเฉพาะศิษย์เก่า (student_status = 'alumni' เหมือน TOP 10) ที่มีรุ่น และได้อย่างน้อย 1 โหวต
 * $1 = campaign id (int[]) · backfill รอบเก่าใน migration 066 ใช้กติกาเดียวกัน — แก้ที่นี่ให้แก้ที่นั่นด้วย
 */
const GENERATION_TOP3_SQL = `
  SELECT * FROM (
    SELECT
      hcand.campaign_id,
      hcand.id          AS candidate_id,
      u.id              AS user_id,
      u.name,
      u.avatar_url,
      u.company,
      u.position,
      u.generation_id,
      gen.label         AS generation,
      gen.gen_number,
      COUNT(hv.id)::int                AS total_votes,
      COALESCE(SUM(hv.points), 0)::int AS total_points,
      ROW_NUMBER() OVER (
        PARTITION BY hcand.campaign_id, u.generation_id
        ORDER BY COUNT(hv.id) DESC, COALESCE(SUM(hv.points), 0) DESC, u.name, hcand.id
      )::int AS generation_rank
    FROM tr_hof_candidates hcand
    JOIN ms_users u ON u.id = hcand.user_id
    JOIN ms_generations gen ON gen.id = u.generation_id
    LEFT JOIN tr_hof_votes hv ON hv.candidate_id = hcand.id AND hv.campaign_id = hcand.campaign_id
    WHERE hcand.campaign_id = ANY($1::int[]) AND u.student_status = 'alumni'
    GROUP BY hcand.id, u.id, gen.id
    HAVING COUNT(hv.id) > 0
  ) ranked
  WHERE generation_rank <= 3
`;

interface GenerationRankRow {
  campaign_id: number;
  candidate_id: number;
  user_id: number | null;
  name: string;
  avatar_url: string | null;
  generation_id: number | null;
  generation: string | null;
  gen_number: number | null;
  generation_rank: number;
  total_votes: number;
  total_points: number;
}

/** จัดแถวอันดับในรุ่นเป็น campaign → รุ่น (เรียงตามเลขรุ่น) → อันดับ 1–3 */
function groupGenerationTop3(rows: GenerationRankRow[]): Map<number, HofGenerationTop3[]> {
  const byCampaign = new Map<number, Map<string, { sortNo: number; group: HofGenerationTop3 }>>();
  for (const r of rows) {
    const groups = byCampaign.get(r.campaign_id) ?? new Map();
    // คีย์ = id รุ่น · รุ่นที่ถูกลบไปแล้ว (id เป็น NULL) จัดกลุ่มด้วย label แทน
    const key = r.generation_id != null ? `id:${r.generation_id}` : `label:${r.generation ?? ''}`;
    let g = groups.get(key);
    if (!g) {
      // label หน้าตา "รุ่น 25" — ใช้ gen_number ก่อน ไม่มีก็แกะตัวเลขจาก label (เรียงแบบตัวเลข ไม่ใช่ตัวอักษร)
      const fromLabel = Number.parseInt(r.generation?.match(/\d+/)?.[0] ?? '', 10);
      g = {
        sortNo: r.gen_number ?? (Number.isNaN(fromLabel) ? Number.POSITIVE_INFINITY : fromLabel),
        group: { generationId: r.generation_id, generation: r.generation, entries: [] },
      };
      groups.set(key, g);
    }
    g.group.entries.push({
      rank: r.generation_rank,
      candidateId: r.candidate_id,
      userId: r.user_id,
      name: r.name,
      avatarUrl: r.avatar_url,
      totalVotes: r.total_votes,
      totalPoints: r.total_points,
    });
    byCampaign.set(r.campaign_id, groups);
  }

  const result = new Map<number, HofGenerationTop3[]>();
  for (const [campaignId, groups] of byCampaign) {
    const list = [...groups.values()]
      .sort((a, b) => a.sortNo - b.sortNo || (a.group.generation ?? '').localeCompare(b.group.generation ?? '', 'th'))
      .map(({ group }) => ({ ...group, entries: group.entries.sort((a, b) => a.rank - b.rank) }));
    result.set(campaignId, list);
  }
  return result;
}

// ─── Service ─────────────────────────────────────────────────────────────────

export class HofResultsService {
  /**
   * ดึง TOP 10 ของรอบล่าสุดที่ finalized แล้ว
   * สำหรับ Public API — ไม่ต้องล็อกอิน
   */
  async getLatestTop10(): Promise<HofResultRecord[]> {
    const { rows } = await pool.query(`
      ${RESULT_SELECT}
      WHERE hcand.final_rank IS NOT NULL
        AND hc.id = (
          SELECT id FROM ms_hof_campaigns
          WHERE finalized_at IS NOT NULL
          ORDER BY finalized_at DESC
          LIMIT 1
        )
      ${RESULT_GROUP}
      ORDER BY hcand.final_rank ASC
    `);

    return rows.map(this.mapRow);
  }

  /**
   * ดึง TOP 10 ของรอบที่ระบุ campaign_id
   */
  async getTop10ByCampaign(campaignId: number): Promise<HofResultRecord[]> {
    const { rows } = await pool.query(`
      ${RESULT_SELECT}
      WHERE hcand.campaign_id = $1 AND hcand.final_rank IS NOT NULL
      ${RESULT_GROUP}
      ORDER BY hcand.final_rank ASC
    `, [campaignId]);

    return rows.map(this.mapRow);
  }

  /**
   * ดึงประวัติทุกรอบ + TOP 10 ของแต่ละรอบ (Admin & Public)
   */
  async getAllCycleHistory({ includeLive = false }: { includeLive?: boolean } = {}): Promise<HofCampaignWithResults[]> {
    // ดึง campaigns ทั้งหมดที่มีผลแล้ว
    const { rows: campaigns } = await pool.query(`
      SELECT
        hc.id,
        hc.title,
        hc.status,
        hc.cycle_number,
        hc.quarter,
        hc.period_start::text,
        hc.period_end::text,
        hc.auto_close_at::text,
        hc.finalized_at::text,
        COUNT(DISTINCT hv.id)::int   AS total_votes,
        COUNT(DISTINCT hcand.id)::int AS total_candidates
      FROM ms_hof_campaigns hc
      LEFT JOIN tr_hof_candidates hcand ON hcand.campaign_id = hc.id
      LEFT JOIN tr_hof_votes hv ON hv.campaign_id = hc.id
      GROUP BY hc.id, hc.title, hc.status, hc.cycle_number, hc.quarter,
               hc.period_start, hc.period_end, hc.auto_close_at, hc.finalized_at
      ORDER BY hc.id DESC
    `);

    if (campaigns.length === 0) return [];

    // ดึง results ทั้งหมดในคราวเดียว
    const campaignIds = campaigns.map((c: any) => c.id);
    const { rows: results } = await pool.query(`
      ${RESULT_SELECT}
      WHERE hcand.campaign_id = ANY($1::int[]) AND hcand.final_rank IS NOT NULL
      ${RESULT_GROUP}
      ORDER BY hcand.campaign_id DESC, hcand.final_rank ASC
    `, [campaignIds]);

    // คะแนนสดของรอบที่ยังไม่ประกาศผล — นับจาก tr_hof_votes ตรงๆ เรียงเหมือน finalizeCampaign()
    // เฉพาะหน้าแอดมิน (includeLive) — route สาธารณะไม่ต้องคำนวณ และไม่มีทางหลุดคะแนนระหว่างรอบออกไป
    const liveIds = includeLive ? campaigns.filter((c: any) => !c.finalized_at).map((c: any) => c.id) : [];
    const { rows: live } = liveIds.length
      ? await pool.query(
          `SELECT hcand.campaign_id, hcand.id AS candidate_id, u.id AS user_id, u.name, u.avatar_url,
                  gen.label AS generation, (u.student_status = 'alumni') AS eligible,
                  COUNT(hv.id)::int AS total_votes,
                  COALESCE(SUM(hv.points), 0)::int AS total_points,
                  (COUNT(hv.id) FILTER (WHERE hv.vote_category = 'same_generation'))::int AS same_gen,
                  (COUNT(hv.id) FILTER (WHERE hv.vote_category = 'other_generation'))::int AS other_gen
           FROM tr_hof_candidates hcand
           JOIN ms_users u ON u.id = hcand.user_id
           LEFT JOIN ms_generations gen ON gen.id = u.generation_id
           LEFT JOIN tr_hof_votes hv ON hv.candidate_id = hcand.id AND hv.campaign_id = hcand.campaign_id
           WHERE hcand.campaign_id = ANY($1::int[])
           GROUP BY hcand.id, u.id, gen.label
           ORDER BY hcand.campaign_id, eligible DESC, total_votes DESC, total_points DESC, u.name`,
          [liveIds]
        )
      : { rows: [] as any[] };
    const liveByCampaign = new Map<number, HofLiveStanding[]>();
    for (const r of live) {
      const list = liveByCampaign.get(r.campaign_id) ?? [];
      list.push({
        candidateId: r.candidate_id,
        userId: r.user_id,
        name: r.name,
        avatarUrl: r.avatar_url,
        generation: r.generation,
        eligible: Boolean(r.eligible),
        totalVotes: r.total_votes,
        totalPoints: r.total_points,
        sameGenerationVotes: r.same_gen,
        otherGenerationVotes: r.other_gen,
      });
      liveByCampaign.set(r.campaign_id, list);
    }

    // อันดับ 1–3 แต่ละรุ่นที่บันทึกไว้ตอนประกาศผล — ชื่อ/รูปจาก snapshot · คะแนนนับสด
    // label รุ่นอ่านจาก ms_generations ตาม id ที่ snapshot ไว้ (กลุ่มกับชื่อตรงกันเสมอ) · รุ่นถูกลบแล้วใช้ label snapshot
    const { rows: generationRows } = await pool.query<GenerationRankRow>(`
      SELECT
        hcand.campaign_id,
        hcand.id                  AS candidate_id,
        hcand.user_id,
        hcand.snapshot_name       AS name,
        hcand.snapshot_avatar     AS avatar_url,
        hcand.snapshot_generation_id AS generation_id,
        COALESCE(gen.label, hcand.snapshot_generation) AS generation,
        gen.gen_number,
        hcand.generation_rank,
        COUNT(hv.id)::int                AS total_votes,
        COALESCE(SUM(hv.points), 0)::int AS total_points
      FROM tr_hof_candidates hcand
      LEFT JOIN ms_generations gen ON gen.id = hcand.snapshot_generation_id
      LEFT JOIN tr_hof_votes hv ON hv.candidate_id = hcand.id AND hv.campaign_id = hcand.campaign_id
      WHERE hcand.campaign_id = ANY($1::int[]) AND hcand.generation_rank IS NOT NULL
      GROUP BY hcand.id, gen.id
    `, [campaignIds]);
    const generationByCampaign = groupGenerationTop3(generationRows);

    // พรีวิวสดอันดับในรุ่นของรอบที่ยังไม่ประกาศ (กติกาเดียวกับตอนประกาศผล) — เฉพาะ includeLive
    const { rows: liveGenerationRows } = liveIds.length
      ? await pool.query<GenerationRankRow>(GENERATION_TOP3_SQL, [liveIds])
      : { rows: [] as GenerationRankRow[] };
    const liveGenerationByCampaign = groupGenerationTop3(liveGenerationRows);

    // Group results by campaign_id
    const resultsByCampaign = new Map<number, HofResultRecord[]>();
    for (const r of results) {
      const list = resultsByCampaign.get(r.campaign_id) ?? [];
      list.push(this.mapRow(r));
      resultsByCampaign.set(r.campaign_id, list);
    }

    return campaigns.map((c: any) => ({
      id: c.id,
      title: c.title,
      status: c.status,
      cycleNumber: c.cycle_number,
      quarter: c.quarter,
      periodStart: c.period_start,
      periodEnd: c.period_end,
      autoCloseAt: c.auto_close_at,
      finalizedAt: c.finalized_at,
      totalVotes: c.total_votes,
      totalCandidates: c.total_candidates,
      top10: resultsByCampaign.get(c.id) ?? [],
      liveStandings: liveByCampaign.get(c.id) ?? [],
      generationTop3: generationByCampaign.get(c.id) ?? [],
      liveGenerationTop3: liveGenerationByCampaign.get(c.id) ?? [],
    }));
  }

  /**
   * Finalize campaign: ดึง TOP 10 จาก tr_hof_votes แล้วบันทึกอันดับ + snapshot ไว้ที่ tr_hof_candidates
   * พร้อมอันดับ 1–3 ของแต่ละรุ่น (generation_rank) ใน transaction เดียวกัน
   * Admin เท่านั้น
   */
  async finalizeCampaign(campaignId: number, adminId: number): Promise<HofResultRecord[]> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // ตรวจสอบ campaign
      const { rows: campaignRows } = await client.query(
        `SELECT id, status, finalized_at FROM ms_hof_campaigns WHERE id = $1`,
        [campaignId]
      );
      if (campaignRows.length === 0) throw new Error('ไม่พบ campaign');
      if (campaignRows[0].finalized_at) throw new Error('campaign นี้ประกาศผลไปแล้ว');

      // ดึง TOP 10 จาก tr_hof_votes พร้อม snapshot ข้อมูล user
      const { rows: top10 } = await client.query(`
        SELECT
          hcand.id        AS candidate_id,
          u.id            AS user_id,
          u.name          AS snapshot_name,
          u.avatar_url    AS snapshot_avatar,
          u.company       AS snapshot_company,
          u.position      AS snapshot_position,
          gen.label       AS snapshot_generation,
          u.generation_id AS snapshot_generation_id,
          hcand.description AS snapshot_achievement,
          COUNT(hv.id)::int    AS total_votes,
          COALESCE(SUM(hv.points), 0)::int AS total_points
        FROM tr_hof_candidates hcand
        JOIN ms_users u ON u.id = hcand.user_id
        LEFT JOIN ms_generations gen ON gen.id = u.generation_id
        LEFT JOIN tr_hof_votes hv ON hv.candidate_id = hcand.id AND hv.campaign_id = $1
        WHERE hcand.campaign_id = $1 AND u.student_status = 'alumni'
        GROUP BY hcand.id, u.id, u.name, u.avatar_url, u.company, u.position, gen.label, hcand.description
        -- คะแนนเท่ากันตัดสินด้วยชื่อ → id (เดิมไม่มี ลำดับคนคะแนนเท่ากันสุ่มตามแผนของ DB) ตรงกับคะแนนสดหน้าแอดมิน
        ORDER BY total_votes DESC, total_points DESC, u.name, hcand.id
        LIMIT 10
      `, [campaignId]);

      if (top10.length === 0) throw new Error('ไม่มีผู้ได้รับการเสนอชื่อในรอบนี้');

      // ล้างอันดับเก่าถ้ามี (กรณี re-finalize) — รวมอันดับในรุ่น
      await client.query(`
        UPDATE tr_hof_candidates SET final_rank = NULL, generation_rank = NULL, snapshot_generation_id = NULL,
          snapshot_name = NULL, snapshot_avatar = NULL,
          snapshot_company = NULL, snapshot_position = NULL, snapshot_generation = NULL
        WHERE campaign_id = $1`, [campaignId]);

      // บันทึกอันดับ + snapshot ณ วันประกาศ (คะแนนไม่เก็บ นับสดจาก tr_hof_votes)
      // คำสั่งเดียวทั้ง 10 อันดับ (เดิม UPDATE ทีละแถวในลูป) — unnest คู่ array เป็นแถว อันดับ = ลำดับใน array
      await client.query(`
        UPDATE tr_hof_candidates c SET final_rank = v.rank,
          snapshot_name = v.name, snapshot_avatar = v.avatar, snapshot_company = v.company,
          snapshot_position = v.position, snapshot_generation = v.generation,
          snapshot_generation_id = v.generation_id
        FROM unnest($1::int[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::int[])
          WITH ORDINALITY AS v(id, name, avatar, company, position, generation, generation_id, rank)
        WHERE c.id = v.id
      `, [
        top10.map((r) => r.candidate_id),
        top10.map((r) => r.snapshot_name),
        top10.map((r) => r.snapshot_avatar),
        top10.map((r) => r.snapshot_company),
        top10.map((r) => r.snapshot_position),
        top10.map((r) => r.snapshot_generation),
        top10.map((r) => r.snapshot_generation_id),
      ]);

      // อันดับ 1–3 ของแต่ละรุ่น + snapshot (คนติดแค่ในรุ่นก็ต้องเก็บชื่อ ณ วันประกาศ)
      // คนที่ติด TOP 10 ด้วยมี snapshot จากขั้นบนแล้ว → คงไว้ ไม่เขียนทับ
      const { rowCount: generationRankCount } = await client.query(`
        UPDATE tr_hof_candidates hcand SET
          generation_rank = g.generation_rank,
          snapshot_generation_id = g.generation_id,
          snapshot_name       = CASE WHEN hcand.snapshot_name IS NULL THEN g.name       ELSE hcand.snapshot_name END,
          snapshot_avatar     = CASE WHEN hcand.snapshot_name IS NULL THEN g.avatar_url ELSE hcand.snapshot_avatar END,
          snapshot_company    = CASE WHEN hcand.snapshot_name IS NULL THEN g.company    ELSE hcand.snapshot_company END,
          snapshot_position   = CASE WHEN hcand.snapshot_name IS NULL THEN g.position   ELSE hcand.snapshot_position END,
          snapshot_generation = CASE WHEN hcand.snapshot_name IS NULL THEN g.generation ELSE hcand.snapshot_generation END
        FROM (${GENERATION_TOP3_SQL}) g
        WHERE g.candidate_id = hcand.id
      `, [[campaignId]]);

      // อัปเดต campaign status → closed + finalized_at
      await client.query(`
        UPDATE ms_hof_campaigns
        SET status = 'closed', finalized_at = now()
        WHERE id = $1
      `, [campaignId]);

      // audit log
      // SAVEPOINT: audit พังย้อนเฉพาะคำสั่งนี้ (เดิม catch เงียบแต่ทั้ง transaction ถูกยกเลิก ผลประกาศไม่ถูกบันทึก)
      await client.query('SAVEPOINT audit_log');
      try {
        await client.query(`
          INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
          VALUES ($1, 'hof_finalize', 'campaign', $2, $3)
        `, [adminId, campaignId, JSON.stringify({ top10Count: top10.length, generationRankCount: generationRankCount ?? 0 })]);
        await client.query('RELEASE SAVEPOINT audit_log');
      } catch (auditErr) {
        await client.query('ROLLBACK TO SAVEPOINT audit_log');
        console.error('[HofResults] finalize audit log error:', auditErr);
      }

      await client.query('COMMIT');

      return this.getTop10ByCampaign(campaignId);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * สร้าง campaign รอบใหม่ (Admin เท่านั้น)
   */
  async createNewCycle(adminId: number, opts: {
    title: string;
    periodStart: string;  // ISO date
    periodEnd: string;    // ISO date
    quarter?: string;
  }): Promise<{ id: number; title: string; status: string }> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // นับรอบถัดไป
      const { rows: countRows } = await client.query(
        `SELECT COALESCE(MAX(cycle_number), 0) + 1 AS next_cycle FROM ms_hof_campaigns`
      );
      const nextCycle = countRows[0].next_cycle;

      // ปิด campaign เก่าที่ยังค้าง open
      await client.query(`UPDATE ms_hof_campaigns SET status = 'closed' WHERE status = 'open'`);

      const { rows } = await client.query(`
        INSERT INTO ms_hof_campaigns (title, status, cycle_number, quarter, period_start, period_end, auto_close_at)
        VALUES ($1, 'open', $2, $3, $4, $5, $5::date + interval '1 day')
        RETURNING id, title, status, cycle_number, quarter
      `, [opts.title, nextCycle, opts.quarter ?? null, opts.periodStart, opts.periodEnd]);

      await client.query(`
        INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
        VALUES ($1, 'hof_create_cycle', 'campaign', $2, $3)
      `, [adminId, rows[0].id, JSON.stringify({ cycleNumber: nextCycle })]);

      await client.query('COMMIT');
      return rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * แก้ไข/ลบ result ใน TOP 10 (Admin)
   */
  async updateResult(resultId: number, data: {
    rank?: number;
    snapshotAchievement?: string;
  }): Promise<void> {
    const updates: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (data.rank !== undefined) {
      updates.push(`final_rank = $${idx++}`);
      values.push(data.rank);
    }
    if (data.snapshotAchievement !== undefined) {
      updates.push(`description = $${idx++}`);
      values.push(data.snapshotAchievement);
    }

    if (updates.length === 0) return;
    values.push(resultId);

    await pool.query(
      `UPDATE tr_hof_candidates SET ${updates.join(', ')} WHERE id = $${idx} AND final_rank IS NOT NULL`,
      values
    );
  }

  async deleteResult(resultId: number): Promise<void> {
    // เอาออกจาก TOP 10 (แถวผู้เข้าชิงและโหวตยังอยู่)
    // ยังติดอันดับ 1–3 ในรุ่นอยู่ → คง snapshot ไว้ (อันดับในรุ่นต้องมีชื่อ ณ วันประกาศ — chk_tr_hof_candidates_snapshot)
    await pool.query(
      `UPDATE tr_hof_candidates SET final_rank = NULL,
         snapshot_name          = CASE WHEN generation_rank IS NULL THEN NULL ELSE snapshot_name END,
         snapshot_avatar        = CASE WHEN generation_rank IS NULL THEN NULL ELSE snapshot_avatar END,
         snapshot_company       = CASE WHEN generation_rank IS NULL THEN NULL ELSE snapshot_company END,
         snapshot_position      = CASE WHEN generation_rank IS NULL THEN NULL ELSE snapshot_position END,
         snapshot_generation    = CASE WHEN generation_rank IS NULL THEN NULL ELSE snapshot_generation END,
         snapshot_generation_id = CASE WHEN generation_rank IS NULL THEN NULL ELSE snapshot_generation_id END
       WHERE id = $1`,
      [resultId]
    );
  }

  /** ดึงค่า public_api_key ปัจจุบันจาก sys_settings สำหรับให้แอดมินคัดลอกไปตั้งค่าเว็บภายนอก */
  async getPublicApiKey(): Promise<string | null> {
    const { rows } = await pool.query(
      `SELECT value FROM sys_settings WHERE key = 'public_api_key' LIMIT 1`
    );
    return rows[0]?.value ?? null;
  }

  /**
   * สร้าง public_api_key ใหม่แบบสุ่มปลอดภัย (แทนค่า placeholder 'CHANGE_ME_BEFORE_PRODUCTION'
   * ที่เคย commit ไว้ในโค้ดจริงๆ — ใครอ่าน repo ก็รู้ค่าได้ ถือว่าไม่มีการป้องกันจริง) ให้แอดมิน
   * กดหมุนคีย์เองได้จากหน้าแดชบอร์ดโดยตรง ไม่ต้องพึ่งโปรแกรมเมอร์มาแก้ DB ให้ทุกครั้ง
   */
  async regeneratePublicApiKey(): Promise<string> {
    const newKey = randomBytes(24).toString('hex');
    await pool.query(
      `INSERT INTO sys_settings (key, value, updated_at)
       VALUES ('public_api_key', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [newKey]
    );
    return newKey;
  }

  /**
   * ตรวจสอบ Public API Key จาก sys_settings
   */
  async verifyPublicApiKey(key: string): Promise<boolean> {
    if (!key) return false;
    // เทียบแบบ constant-time (เทียบ hash ที่ยาวเท่ากันเสมอ) — `===` หยุดทันทีที่เจอตัวอักษรแรกที่ต่าง
    // ทำให้เดา key ทีละตัวจากเวลาตอบกลับได้ในทางทฤษฎี
    const safeEqual = (a: string, b: string) => {
      const ha = createHash('sha256').update(a).digest();
      const hb = createHash('sha256').update(b).digest();
      return timingSafeEqual(ha, hb);
    };
    // ถ้ากำหนด PUBLIC_HOF_API_KEY ใน env ให้ใช้ env ก่อน (ง่ายกว่าไม่ต้องแตะ DB)
    if (process.env.PUBLIC_HOF_API_KEY) {
      return safeEqual(key, process.env.PUBLIC_HOF_API_KEY);
    }
    // Fallback: ดูจาก sys_settings
    try {
      const { rows } = await pool.query(
        `SELECT value FROM sys_settings WHERE key = 'public_api_key' LIMIT 1`
      );
      return typeof rows[0]?.value === 'string' && rows[0].value !== '' && safeEqual(key, rows[0].value);
    } catch {
      return false;
    }
  }

  private mapRow(r: any): HofResultRecord {
    return {
      id: r.id,
      campaignId: r.campaign_id,
      campaignTitle: r.campaign_title,
      quarter: r.quarter,
      periodStart: r.period_start,
      periodEnd: r.period_end,
      finalizedAt: r.finalized_at,
      rank: r.rank,
      userId: r.user_id,
      totalVotes: r.total_votes,
      totalPoints: r.total_points,
      name: r.snapshot_name ?? r.name,
      avatarUrl: r.snapshot_avatar ?? r.avatar_url,
      company: r.snapshot_company ?? r.company,
      position: r.snapshot_position ?? r.position,
      generation: r.snapshot_generation ?? r.generation,
      achievement: r.snapshot_achievement ?? r.achievement,
    };
  }
}

export const hofResultsService = new HofResultsService();
