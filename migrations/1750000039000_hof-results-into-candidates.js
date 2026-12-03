/* eslint-disable camelcase */

/**
 * ศิษย์เก่าดีเด่น: รวม tr_hof_results เข้า tr_hof_candidates
 *
 * เดิม tr_hof_results เก็บ total_votes / total_points ที่นับมาจาก tr_hof_votes อยู่แล้ว (ข้อมูลซ้ำ)
 * ตอนนี้:
 *   tr_hof_votes       ประวัติคนโหวต = แหล่งข้อมูลเดียวของคะแนน (นับสดตอนแสดงผล)
 *   tr_hof_candidates  + final_rank (อันดับที่ประกาศ) + snapshot_* (ชื่อ/ที่ทำงาน ณ วันประกาศ ไม่ไหลตามโปรไฟล์)
 *
 * ให้ผลที่ประกาศแล้วไม่เปลี่ยนเมื่อมีการลบสมาชิก:
 *   - ลบผู้โหวต → โหวตยังอยู่แบบไม่ระบุตัว (voter_id → NULL)
 *   - ลบผู้ได้อันดับ → แถวผู้เข้าชิงยังอยู่พร้อม snapshot (user_id → NULL)
 *   (โค้ดลบสมาชิกลบเฉพาะโหวต/การเข้าชิงในรอบที่ยังไม่ประกาศผล)
 */

const SNAPSHOT_COLS = `
  ADD COLUMN final_rank integer CHECK (final_rank > 0),
  ADD COLUMN snapshot_name varchar(100),
  ADD COLUMN snapshot_avatar varchar(255),
  ADD COLUMN snapshot_company varchar(150),
  ADD COLUMN snapshot_position varchar(100),
  ADD COLUMN snapshot_generation varchar(100)`;

exports.up = (pgm) => {
  pgm.sql(`
    ALTER TABLE tr_hof_candidates ${SNAPSHOT_COLS};

    -- ผลเดิม: ผู้เข้าชิงยังอยู่ → ย้ายอันดับ/snapshot ไปที่แถวนั้น
    UPDATE tr_hof_candidates hc SET
      final_rank = r.rank,
      snapshot_name = r.snapshot_name, snapshot_avatar = r.snapshot_avatar,
      snapshot_company = r.snapshot_company, snapshot_position = r.snapshot_position,
      snapshot_generation = r.snapshot_generation,
      description = COALESCE(r.snapshot_achievement, hc.description)
    FROM tr_hof_results r WHERE r.candidate_id = hc.id;

    -- ผลเดิมที่ผู้เข้าชิงถูกลบไปแล้ว → สร้างแถวผู้เข้าชิงจาก snapshot (ไม่มีโหวตเหลือ)
    ALTER TABLE tr_hof_candidates ALTER COLUMN user_id DROP NOT NULL;
    INSERT INTO tr_hof_candidates (campaign_id, user_id, description, final_rank, snapshot_name, snapshot_avatar,
                                   snapshot_company, snapshot_position, snapshot_generation, created_at)
    SELECT r.campaign_id, r.user_id, r.snapshot_achievement, r.rank, r.snapshot_name, r.snapshot_avatar,
           r.snapshot_company, r.snapshot_position, r.snapshot_generation, r.finalized_at
    FROM tr_hof_results r WHERE r.candidate_id IS NULL
    ON CONFLICT (campaign_id, user_id) DO NOTHING;

    DROP TABLE tr_hof_results;

    ALTER TABLE tr_hof_candidates ADD CONSTRAINT tr_hof_candidates_campaign_rank_uq UNIQUE (campaign_id, final_rank);
    ALTER TABLE tr_hof_candidates ADD CONSTRAINT chk_tr_hof_candidates_snapshot
      CHECK (final_rank IS NULL OR snapshot_name IS NOT NULL);
    ALTER TABLE tr_hof_candidates DROP CONSTRAINT hof_candidates_user_id_fkey;
    ALTER TABLE tr_hof_candidates ADD CONSTRAINT tr_hof_candidates_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES ms_users(id) ON DELETE SET NULL;

    ALTER TABLE tr_hof_votes ALTER COLUMN voter_id DROP NOT NULL;
    ALTER TABLE tr_hof_votes DROP CONSTRAINT hof_votes_voter_id_fkey;
    ALTER TABLE tr_hof_votes ADD CONSTRAINT tr_hof_votes_voter_id_fkey
      FOREIGN KEY (voter_id) REFERENCES ms_users(id) ON DELETE SET NULL;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    CREATE TABLE tr_hof_results (
      id serial PRIMARY KEY,
      campaign_id integer NOT NULL REFERENCES ms_hof_campaigns(id) ON DELETE CASCADE,
      candidate_id integer REFERENCES tr_hof_candidates(id) ON DELETE SET NULL,
      user_id integer REFERENCES ms_users(id) ON DELETE SET NULL,
      rank integer NOT NULL,
      total_votes integer NOT NULL DEFAULT 0,
      total_points integer NOT NULL DEFAULT 0,
      snapshot_name varchar(100) NOT NULL,
      snapshot_avatar varchar(255),
      snapshot_company varchar(150),
      snapshot_position varchar(100),
      snapshot_generation varchar(100),
      snapshot_achievement varchar(500),
      finalized_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT hof_results_unique_rank_per_campaign UNIQUE (campaign_id, rank)
    );
    INSERT INTO tr_hof_results (campaign_id, candidate_id, user_id, rank, total_votes, total_points,
      snapshot_name, snapshot_avatar, snapshot_company, snapshot_position, snapshot_generation, snapshot_achievement, finalized_at)
    SELECT hc.campaign_id, hc.id, hc.user_id, hc.final_rank,
      (SELECT COUNT(*) FROM tr_hof_votes v WHERE v.candidate_id = hc.id),
      (SELECT COALESCE(SUM(points), 0) FROM tr_hof_votes v WHERE v.candidate_id = hc.id),
      hc.snapshot_name, hc.snapshot_avatar, hc.snapshot_company, hc.snapshot_position, hc.snapshot_generation,
      hc.description, COALESCE(c.finalized_at, now())
    FROM tr_hof_candidates hc JOIN ms_hof_campaigns c ON c.id = hc.campaign_id
    WHERE hc.final_rank IS NOT NULL;

    DELETE FROM tr_hof_votes WHERE voter_id IS NULL;
    ALTER TABLE tr_hof_votes DROP CONSTRAINT tr_hof_votes_voter_id_fkey;
    ALTER TABLE tr_hof_votes ALTER COLUMN voter_id SET NOT NULL;
    ALTER TABLE tr_hof_votes ADD CONSTRAINT hof_votes_voter_id_fkey FOREIGN KEY (voter_id) REFERENCES ms_users(id);

    DELETE FROM tr_hof_candidates WHERE user_id IS NULL;
    ALTER TABLE tr_hof_candidates DROP CONSTRAINT tr_hof_candidates_user_id_fkey;
    ALTER TABLE tr_hof_candidates ALTER COLUMN user_id SET NOT NULL;
    ALTER TABLE tr_hof_candidates ADD CONSTRAINT hof_candidates_user_id_fkey FOREIGN KEY (user_id) REFERENCES ms_users(id);
    ALTER TABLE tr_hof_candidates DROP CONSTRAINT chk_tr_hof_candidates_snapshot;
    ALTER TABLE tr_hof_candidates DROP CONSTRAINT tr_hof_candidates_campaign_rank_uq;
    ALTER TABLE tr_hof_candidates DROP COLUMN final_rank, DROP COLUMN snapshot_name, DROP COLUMN snapshot_avatar,
      DROP COLUMN snapshot_company, DROP COLUMN snapshot_position, DROP COLUMN snapshot_generation;
  `);
};
