/* eslint-disable camelcase */

/**
 * ศิษย์เก่าดีเด่น: เก็บอันดับ 1–3 ของแต่ละรุ่นในทุกรอบที่ประกาศผล (เจ้าของเว็บขอ 28 ธ.ค. 2569)
 *
 * tr_hof_candidates
 *   + generation_rank         อันดับในรุ่น 1–3 ณ วันประกาศผล (NULL = ไม่ติดอันดับในรุ่น)
 *   + snapshot_generation_id  รุ่น ณ วันประกาศผลแบบ id (ใช้จัดกลุ่ม — label แก้ชื่อได้ จึงไม่ใช้เป็นคีย์)
 *   ไม่ซ้ำ: (รอบ, รุ่น, อันดับในรุ่น)
 *   snapshot_* ต้องมีทั้งคนติด TOP 10 และคนติดอันดับในรุ่น (คนที่ติดแค่ในรุ่นก็ต้องเก็บชื่อ ณ วันประกาศไว้)
 *
 * อันดับในรุ่น = เรียงแบบเดียวกับอันดับรวม (โหวตมาก → แต้มมาก) แล้วตัดสินเสมอด้วยชื่อ → id ผู้เข้าชิง
 *   นับเฉพาะศิษย์เก่า (student_status = 'alumni') ที่มีรุ่น และได้อย่างน้อย 1 โหวต
 *   โค้ดตอนประกาศผล: hof-results.service.ts → finalizeCampaign() (GENERATION_TOP3_SQL)
 *
 * Backfill รอบที่ประกาศผลไปแล้ว: คำนวณจากโหวตเดิม · รุ่น = รุ่นปัจจุบันของสมาชิก (เดิมไม่ได้เก็บ id รุ่นไว้)
 *   snapshot_* เติมจากข้อมูลปัจจุบันเฉพาะแถวที่ยังไม่มี snapshot (คนติด TOP 10 คง snapshot เดิม ณ วันประกาศ)
 */

exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE tr_hof_candidates
      ADD COLUMN generation_rank smallint
        CONSTRAINT tr_hof_candidates_generation_rank_check CHECK (generation_rank BETWEEN 1 AND 3),
      ADD COLUMN snapshot_generation_id integer
        CONSTRAINT tr_hof_candidates_snapshot_generation_id_fkey REFERENCES ms_generations(id) ON DELETE SET NULL;

    COMMENT ON COLUMN tr_hof_candidates.generation_rank IS 'อันดับในรุ่น 1–3 ณ วันประกาศผล (migration 066)';
    COMMENT ON COLUMN tr_hof_candidates.snapshot_generation_id IS 'รุ่น ณ วันประกาศผล (id) — คีย์จัดกลุ่มอันดับในรุ่น';

    CREATE UNIQUE INDEX tr_hof_candidates_generation_rank_uq
      ON tr_hof_candidates (campaign_id, snapshot_generation_id, generation_rank)
      WHERE generation_rank IS NOT NULL;

    -- คนที่ติดอันดับในรุ่นอย่างเดียว (ไม่ติด TOP 10) ก็ต้องมี snapshot ชื่อ
    ALTER TABLE tr_hof_candidates DROP CONSTRAINT chk_tr_hof_candidates_snapshot;
    ALTER TABLE tr_hof_candidates ADD CONSTRAINT chk_tr_hof_candidates_snapshot
      CHECK ((final_rank IS NULL AND generation_rank IS NULL) OR snapshot_name IS NOT NULL);

    -- Backfill อันดับในรุ่นของรอบที่ประกาศผลแล้ว
    WITH ranked AS (
      SELECT
        hcand.id AS candidate_id,
        u.generation_id,
        u.name, u.avatar_url, u.company, u.position,
        gen.label AS generation,
        ROW_NUMBER() OVER (
          PARTITION BY hcand.campaign_id, u.generation_id
          ORDER BY COUNT(hv.id) DESC, COALESCE(SUM(hv.points), 0) DESC, u.name, hcand.id
        ) AS generation_rank
      FROM tr_hof_candidates hcand
      JOIN ms_hof_campaigns hc ON hc.id = hcand.campaign_id
      JOIN ms_users u ON u.id = hcand.user_id
      JOIN ms_generations gen ON gen.id = u.generation_id
      LEFT JOIN tr_hof_votes hv ON hv.candidate_id = hcand.id AND hv.campaign_id = hcand.campaign_id
      WHERE hc.finalized_at IS NOT NULL AND u.student_status = 'alumni'
      GROUP BY hcand.id, u.id, gen.label
      HAVING COUNT(hv.id) > 0
    )
    UPDATE tr_hof_candidates hcand SET
      generation_rank        = r.generation_rank,
      snapshot_generation_id = r.generation_id,
      -- มี snapshot อยู่แล้ว (ติด TOP 10) → คงของเดิม ณ วันประกาศ · ยังไม่มี → ใช้ข้อมูลปัจจุบัน
      snapshot_name       = CASE WHEN hcand.snapshot_name IS NULL THEN r.name       ELSE hcand.snapshot_name END,
      snapshot_avatar     = CASE WHEN hcand.snapshot_name IS NULL THEN r.avatar_url ELSE hcand.snapshot_avatar END,
      snapshot_company    = CASE WHEN hcand.snapshot_name IS NULL THEN r.company    ELSE hcand.snapshot_company END,
      snapshot_position   = CASE WHEN hcand.snapshot_name IS NULL THEN r.position   ELSE hcand.snapshot_position END,
      snapshot_generation = CASE WHEN hcand.snapshot_name IS NULL THEN r.generation ELSE hcand.snapshot_generation END
    FROM ranked r
    WHERE r.candidate_id = hcand.id AND r.generation_rank <= 3;

    -- คนติด TOP 10 เดิมที่ไม่ได้อันดับในรุ่น: เติม id รุ่นจาก label ที่ snapshot ไว้ (เฉพาะ label ที่ไม่ซ้ำกัน)
    UPDATE tr_hof_candidates hcand SET snapshot_generation_id = gen.id
    FROM ms_generations gen
    WHERE hcand.final_rank IS NOT NULL AND hcand.snapshot_generation_id IS NULL
      AND gen.label = hcand.snapshot_generation
      AND NOT EXISTS (SELECT 1 FROM ms_generations g2 WHERE g2.label = gen.label AND g2.id <> gen.id);
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DROP INDEX IF EXISTS tr_hof_candidates_generation_rank_uq;

    -- snapshot ของคนที่ติดแค่อันดับในรุ่น (ไม่ติด TOP 10) ล้างทิ้ง ให้กลับไปเหมือนก่อน migration นี้
    UPDATE tr_hof_candidates SET snapshot_name = NULL, snapshot_avatar = NULL, snapshot_company = NULL,
      snapshot_position = NULL, snapshot_generation = NULL
    WHERE final_rank IS NULL AND generation_rank IS NOT NULL;

    ALTER TABLE tr_hof_candidates DROP CONSTRAINT IF EXISTS chk_tr_hof_candidates_snapshot;
    ALTER TABLE tr_hof_candidates DROP COLUMN IF EXISTS generation_rank, DROP COLUMN IF EXISTS snapshot_generation_id;
    ALTER TABLE tr_hof_candidates ADD CONSTRAINT chk_tr_hof_candidates_snapshot
      CHECK (final_rank IS NULL OR snapshot_name IS NOT NULL);
  `);
};
