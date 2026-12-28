import { pool } from '@/lib/db';
import { deletePostImageFile } from '@/lib/upload-storage';
import { leaderService } from '@/modules/member/services/leader.service';
import { compareRosterName, type RosterNameMatch } from './roster-name';

export interface AdminOverviewStats {
  totalAlumni: number;
  totalGenerations: number;
  outstandingAlumni: number;
  pendingApprovals: number;
}

export interface PendingUserVerification {
  id: number;
  studentId: string | null;
  name: string;
  email: string;
  generation: string | null;
  province: string | null;
  studentStatus: 'studying' | 'alumni';
  avatarUrl: string | null;
  status: string;
  createdAt: string;
  /** รหัสอยู่ในรายชื่อนักศึกษาทางการที่นำเข้า (ms_student_roster) */
  inRoster: boolean;
  /** ปีเข้านี้นำเข้ารายชื่อแล้ว แต่ไม่พบรหัสนี้ */
  rosterNotFound: boolean;
  rosterStatusText: string | null;
  /** ชื่อ-นามสกุลตามรายชื่อทางการ (null = รายชื่อนำเข้าก่อนเริ่มเก็บชื่อ / อ่านชื่อไม่ได้) */
  rosterName: string | null;
  /** ผลเทียบชื่อผู้สมัครกับรายชื่อทางการ — แค่ช่วยแอดมินตรวจ ไม่ใช่เกณฑ์ปฏิเสธ */
  rosterNameMatch: RosterNameMatch | null;
}

export interface AdminMemberSummary {
  id: number;
  studentId: string | null;
  name: string;
  email: string;
  /** เบอร์โทร — ส่งให้หน้าแอดมินเท่านั้น */
  phone: string | null;
  role: string;
  status: string;
  studentStatus: string | null;
  generation: string | null;
  province: string | null;
  careerType: string | null;
  company: string | null;
  position: string | null;
  avatarUrl: string | null;
  createdAt: string;
  /** เป็นหัวหน้ารุ่นของรุ่นตัวเองอยู่ (ms_generations.leader_user_id) */
  isGenerationLeader: boolean;
}

export class AdminDbService {
  /**
   * ดึงสถิติภาพรวมแดชบอร์ดผู้ดูแลระบบ
   */
  async getOverviewStats(): Promise<AdminOverviewStats> {
    try {
      const { rows: alumniCount } = await pool.query(
        // ศิษย์เก่าจริง = จบแล้ว (role 'alumni' รวมนักศึกษาปัจจุบันด้วย)
        `SELECT COUNT(*)::int as count FROM ms_users WHERE role = 'alumni' AND status = 'approved' AND student_status = 'alumni'`
      );
      // เดิมนับ COUNT(*) ของ "ตัวเลือกรุ่น" ทั้งหมดใน dropdown สมัครสมาชิก (ปัจจุบัน 44 ตัวเลือก)
      // ซึ่งเป็นค่าคงที่ของ dropdown ไม่ใช่จำนวนรุ่นที่มีศิษย์เก่าจริงอยู่เลย — เปลี่ยนมานับจำนวน
      // รุ่นที่แตกต่างกันจริงจากศิษย์เก่าที่อนุมัติแล้วแทน ให้ตรงกับความหมายของป้าย "รุ่นศิษย์เก่าทั้งหมด"
      const { rows: genCount } = await pool.query(
        `SELECT COUNT(DISTINCT generation_id)::int as count
         FROM ms_users WHERE status = 'approved' AND generation_id IS NOT NULL`
      );
      // เดิมนับ COUNT(*) ของ tr_hof_candidates ทุกแคมเปญสะสมตลอดกาล ซึ่งมีแต่จะโตขึ้นเรื่อยๆ ไม่เคย
      // ลดลง และไม่ได้แปลว่า "ดีเด่น/ชนะแล้ว" จริง (ระบบนี้ไม่มีสถานะผู้ชนะเลย) — จำกัดเฉพาะ
      // แคมเปญล่าสุดแทน ให้สื่อถึง "ผู้เข้าชิงรอบปัจจุบัน" ซึ่งมีความหมายและเปลี่ยนแปลงตามจริง
      const { rows: candidateCount } = await pool.query(
        `SELECT COUNT(*)::int as count FROM tr_hof_candidates
         WHERE campaign_id = (SELECT id FROM ms_hof_campaigns ORDER BY id DESC LIMIT 1)`
      );
      const { rows: pendingUsers } = await pool.query(
        `SELECT COUNT(*)::int as count FROM ms_users WHERE status = 'pending'`
      );

      return {
        totalAlumni: alumniCount[0]?.count || 0,
        totalGenerations: genCount[0]?.count || 0,
        outstandingAlumni: candidateCount[0]?.count || 0,
        pendingApprovals: pendingUsers[0]?.count || 0,
      };
    } catch (err) {
      console.error('[AdminDbService] getOverviewStats error:', err);
      return {
        totalAlumni: 0,
        totalGenerations: 0,
        outstandingAlumni: 0,
        pendingApprovals: 0,
      };
    }
  }

  /**
   * ดึงรายการผู้ใช้ที่รอการอนุมัติ
   */
  async getPendingVerifications(): Promise<PendingUserVerification[]> {
    try {
      const { rows } = await pool.query(`
        SELECT 
          u.id, u.student_id, u.name, u.email, u.status, u.created_at, u.student_status, u.avatar_url,
          gen.label as generation, prov.label as province,
          ros.status_text AS roster_status_text, ros.full_name AS roster_name, (ros.student_id IS NOT NULL) AS in_roster,
          -- ปีเข้าของรุ่นนี้นำเข้ารายชื่อทางการแล้ว แต่ไม่พบรหัส → ให้แอดมินตรวจ (ปีที่ยังไม่นำเข้า = ไม่รู้)
          (ros.student_id IS NULL AND EXISTS (
            SELECT 1 FROM ms_student_roster r2 WHERE r2.entry_year_be = gen.entry_year_be
          )) AS roster_not_found
        FROM ms_users u
        LEFT JOIN ms_generations gen ON gen.id = u.generation_id
        LEFT JOIN ms_locations prov ON prov.id = u.hometown_location_id
        LEFT JOIN ms_student_roster ros ON ros.student_id = u.student_id
        WHERE u.status = 'pending'
        ORDER BY u.created_at ASC
      `);

      return rows.map((r) => ({
        id: r.id,
        studentId: r.student_id,
        name: r.name,
        email: r.email,
        generation: r.generation,
        province: r.province,
        studentStatus: r.student_status,
        avatarUrl: r.avatar_url,
        status: r.status,
        createdAt: r.created_at,
        inRoster: Boolean(r.in_roster),
        rosterNotFound: Boolean(r.roster_not_found),
        rosterStatusText: r.roster_status_text ?? null,
        rosterName: r.roster_name ?? null,
        rosterNameMatch: compareRosterName(r.name, r.roster_name),
      }));
    } catch (err) {
      console.error('[AdminDbService] getPendingVerifications error:', err);
      return [];
    }
  }

  /**
   * ดึงรายชื่อสมาชิกทั้งหมดในระบบ (ทุกสถานะ) สำหรับหน้าจัดการระบบของแอดมิน
   */
  async getAllUsers(): Promise<AdminMemberSummary[]> {
    try {
      const { rows } = await pool.query(`
        SELECT
          u.id, u.student_id, u.name, u.email, u.phone, u.role, u.status, u.student_status,
          u.company, u.position, u.avatar_url, u.created_at,
          gen.label as generation, prov.label as province, ct.label as career_type
        FROM ms_users u
        LEFT JOIN ms_generations gen ON gen.id = u.generation_id
        LEFT JOIN ms_locations prov ON prov.id = u.hometown_location_id
        LEFT JOIN ms_career_types ct ON ct.id = u.career_type_id
        ORDER BY u.created_at DESC
      `);
      const leaderIds = new Set((await leaderService.listLeaders()).map((l) => l.userId));

      return rows.map((r) => ({
        id: r.id,
        studentId: r.student_id,
        isGenerationLeader: leaderIds.has(r.id),
        name: r.name,
        email: r.email,
        phone: r.phone,
        role: r.role,
        status: r.status,
        studentStatus: r.student_status,
        generation: r.generation,
        province: r.province,
        careerType: r.career_type,
        company: r.company,
        position: r.position,
        avatarUrl: r.avatar_url,
        createdAt: r.created_at,
      }));
    } catch (err) {
      console.error('[AdminDbService] getAllUsers error:', err);
      return [];
    }
  }

  /**
   * แอดมินแก้สถานะศิษย์เก่า/ศิษย์ปัจจุบันให้สมาชิก (ปกติผู้ใช้ยืนยันเองที่หน้าโปรไฟล์
   * ใช้กรณีกดผิดหรือแจ้งสถานะไม่ตรงความจริง) พร้อมบันทึก audit log
   */
  async setStudentStatus(
    userId: number,
    studentStatus: 'studying' | 'alumni',
    actorId: number
  ): Promise<{ success: boolean; error?: string }> {
    if (studentStatus !== 'studying' && studentStatus !== 'alumni') {
      return { success: false, error: 'สถานะนักศึกษาไม่ถูกต้อง' };
    }
    const { rows } = await pool.query(
      `UPDATE ms_users u SET student_status = $2
       FROM (SELECT id, student_status AS previous FROM ms_users WHERE id = $1) old
       WHERE u.id = old.id
       RETURNING u.name, old.previous`,
      [userId, studentStatus]
    );
    if (rows.length === 0) return { success: false, error: 'ไม่พบสมาชิก' };

    try {
      await pool.query(
        `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
         VALUES ($1, 'set_student_status', 'user', $2, $3)`,
        [actorId, userId, JSON.stringify({ name: rows[0].name, from: rows[0].previous, to: studentStatus })]
      );
    } catch (e) {
      console.error('[AdminDbService] setStudentStatus audit log error:', e);
    }
    return { success: true };
  }

  /**
   * ลบสมาชิกออกจากระบบ พร้อมล้างข้อมูลทั้งหมดที่ผูกกับสมาชิกคนนั้น
   * (โพสต์ที่ขอลง, คอมเมนต์/ปฏิกิริยา, โหวตโพล, การเป็นผู้สมัคร/โหวต HOF,
   *  รูปที่อัปโหลด, การถูกแท็ก/แท็กผู้อื่นในรูป, ประวัติปลดล็อกรูป)
   * ส่วนข้อมูลของ "คนอื่น" ที่แค่มีสมาชิกคนนี้เป็นแอดมินผู้อนุมัติ จะแค่ล้างอ้างอิง (set null)
   * ไม่ลบข้อมูลของคนอื่นทิ้งไปด้วย
   */
  async deleteUser(
    userId: number,
    actorId?: number,
    opts: { reject?: { remark?: string } } = {}
  ): Promise<{ success: boolean; error?: string }> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // เก็บชื่อไว้ก่อนลบ เพื่อบันทึกลง audit log — หลังลบแล้ว user row จะหายไป join หาชื่อย้อนหลังไม่ได้
      // ปฏิเสธผู้สมัคร: ลบได้เฉพาะคนที่ยังไม่ได้รับอนุมัติ (pending / rejected แบบเดิม) และไม่ใช่แอดมิน
      const { rows: targetRows } = await client.query(
        `SELECT name, student_id FROM ms_users WHERE id = $1
         ${opts.reject ? `AND role <> 'admin' AND status IN ('pending', 'rejected')` : ''}
         FOR UPDATE`,
        [userId]
      );
      if (opts.reject && !targetRows[0]) {
        await client.query('ROLLBACK');
        return { success: false, error: 'ไม่พบผู้สมัคร หรือผู้สมัครได้รับอนุมัติไปแล้ว' };
      }
      const targetName = targetRows[0]?.name || null;

      // ล้างอ้างอิงที่สมาชิกคนนี้เป็นเพียง "ผู้ดำเนินการ" ให้คนอื่น — ไม่ลบข้อมูลของคนอื่น
      await client.query(`UPDATE tr_posts SET published_by = NULL WHERE published_by = $1`, [userId]);
      await client.query(`UPDATE tr_user_verifications SET verified_by = NULL WHERE verified_by = $1`, [userId]);

      // ลบโพสต์ที่สมาชิกคนนี้ร้องขอเอง (ลบโพลของโพสต์ก่อน เพราะไม่มี cascade จาก posts)
      // แถว tr_post_images ลบตาม cascade ส่วนไฟล์บนดิสก์เก็บ path ไว้ลบหลัง COMMIT
      const { rows: postImageRows } = await client.query(
        `SELECT pi.image_url FROM tr_post_images pi
         LEFT JOIN tr_posts p ON p.id = pi.post_id
         LEFT JOIN tr_polls pl ON pl.id = pi.poll_id
         WHERE p.requested_by = $1 OR pl.author_id = $1`,
        [userId]
      );
      await client.query(
        `DELETE FROM tr_polls WHERE author_id = $1`, // ตัวเลือก โหวต คอมเมนต์ แถวรูป ลบตาม (CASCADE)
        [userId]
      );
      await client.query(`DELETE FROM tr_posts WHERE requested_by = $1`, [userId]);

      // ลบกิจกรรมของสมาชิกคนนี้บนโพสต์/โพลของคนอื่น
      await client.query(`DELETE FROM tr_post_interactions WHERE user_id = $1`, [userId]);
      await client.query(`DELETE FROM tr_poll_votes WHERE user_id = $1`, [userId]);
      // HOF: ลบเฉพาะในรอบที่ยังไม่ประกาศผล — รอบที่ประกาศแล้ว โหวตกลายเป็นไม่ระบุตัว (voter_id → NULL)
      // และผู้ได้อันดับยังอยู่พร้อม snapshot (user_id → NULL) ผลที่ประกาศไปจึงไม่เปลี่ยน
      await client.query(
        `DELETE FROM tr_hof_votes WHERE voter_id = $1
           AND campaign_id IN (SELECT id FROM ms_hof_campaigns WHERE finalized_at IS NULL)`,
        [userId]
      );
      // คนที่ติดอันดับ 1–3 ของรุ่น (generation_rank — migration 063) ก็เป็นผลที่ประกาศแล้ว ต้องคงไว้เหมือน final_rank
      await client.query(
        `DELETE FROM tr_hof_candidates WHERE user_id = $1 AND final_rank IS NULL AND generation_rank IS NULL`,
        [userId]
      );

      // แท็กรูป NAS: คนในรูปลบตาม (CASCADE) ส่วนแท็กที่คนนี้แท็กให้คนอื่นคงไว้ (tagged_by → NULL)

      // ลบประวัติการยืนยันตัวตนของสมาชิกคนนี้เอง
      await client.query(`DELETE FROM tr_user_verifications WHERE user_id = $1`, [userId]);

      const { rowCount } = await client.query(`DELETE FROM ms_users WHERE id = $1`, [userId]);
      if (!rowCount) {
        await client.query('ROLLBACK');
        return { success: false, error: 'ไม่พบสมาชิกที่ต้องการลบ' };
      }

      if (actorId) {
        // SAVEPOINT: ถ้าบันทึกประวัติพัง ย้อนเฉพาะคำสั่งนี้ — เดิม catch เงียบๆ แต่ Postgres ยกเลิก
        // transaction ทั้งก้อนไปแล้ว COMMIT จึงกลายเป็น rollback แต่ยังตอบ success (สมาชิกไม่ถูกลบจริง)
        await client.query('SAVEPOINT audit_log');
        try {
          await client.query(
            `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
             VALUES ($1, $2, 'user', $3, $4)`,
            [
              actorId,
              opts.reject ? 'reject_user' : 'delete_user',
              userId,
              JSON.stringify({
                name: targetName,
                studentId: targetRows[0]?.student_id || null,
                ...(opts.reject ? { remark: opts.reject.remark || '' } : {}),
              }),
            ]
          );
          await client.query('RELEASE SAVEPOINT audit_log');
        } catch (auditErr) {
          await client.query('ROLLBACK TO SAVEPOINT audit_log');
          console.error('[AdminDbService] deleteUser audit log error:', auditErr);
        }
      }

      await client.query('COMMIT');
      await Promise.all(postImageRows.map((r) => deletePostImageFile(r.image_url)));
      return { success: true };
    } catch (err: any) {
      await client.query('ROLLBACK');
      console.error('[AdminDbService] deleteUser error:', err);
      return { success: false, error: 'เกิดข้อผิดพลาดในการลบสมาชิก' };
    } finally {
      client.release();
    }
  }

  /**
   * ปฏิเสธผู้สมัคร = ลบบัญชีออกจากระบบไปเลย (ไม่ค้างเป็น "ปฏิเสธแล้ว" ในรายชื่อสมาชิก)
   * ใช้ขั้นตอนเดียวกับ deleteUser แต่ลบได้เฉพาะผู้สมัครที่ยังไม่อนุมัติ และบันทึกประวัติเป็น reject_user
   * ถ้าต้องการเข้าระบบภายหลัง ผู้สมัครสมัครใหม่ได้ (รหัสนักศึกษา/อีเมลว่างแล้ว)
   */
  async rejectApplicant(userId: number, adminId: number, remark?: string) {
    return this.deleteUser(userId, adminId, { reject: { remark } });
  }

  /**
   * อนุมัติ หรือ ปฏิเสธผู้ใช้งาน — ปฏิเสธ = ลบบัญชี (rejectApplicant)
   */
  async decideUserVerification(
    userId: number,
    adminId: number,
    decision: 'approved' | 'rejected',
    remark?: string
  ) {
    if (decision === 'rejected') return this.rejectApplicant(userId, adminId, remark);
    try {
      const { rows } = await pool.query(
        `UPDATE ms_users SET status = $1 WHERE id = $2 RETURNING id, name, status`,
        [decision, userId]
      );

      try {
        await pool.query(
          `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
           VALUES ($1, $2, 'user', $3, $4)`,
          [
            adminId,
            decision === 'approved' ? 'approve_user' : 'reject_user',
            userId,
            JSON.stringify({ remark: remark || '' }),
          ]
        );
      } catch {}

      return rows[0] || null;
    } catch (err) {
      console.error('[AdminDbService] decideUserVerification error:', err);
      return null;
    }
  }

  // ---------------------------------------------------------------
  // Banned Keywords (Keyword Filter) — จัดการรายการคำใน /api/admin/keywords
  // การตรวจข้อความ (ตัดคำภาษาไทย) อยู่ที่ src/lib/content-filter.ts
  // ตาราง ms_banned_keywords สร้างโดย migration 1750000017000 (เดิมสร้างเองตอน runtime)
  // ---------------------------------------------------------------

  /** ดึงรายการคำต้องห้ามทั้งหมด */
  async getBannedKeywords() {
    const { rows } = await pool.query(
      `SELECT bk.id, bk.keyword, bk.created_at, u.name AS added_by_name
       FROM ms_banned_keywords bk
       LEFT JOIN ms_users u ON u.id = bk.added_by
       ORDER BY bk.created_at DESC`
    );
    return rows;
  }

  /** เพิ่มคำต้องห้ามใหม่ */
  async addBannedKeyword(keyword: string, adminId: number) {
    const { rows } = await pool.query(
      `INSERT INTO ms_banned_keywords (keyword, added_by)
       VALUES ($1, $2)
       ON CONFLICT (keyword) DO NOTHING
       RETURNING *`,
      [keyword.trim().toLowerCase(), adminId]
    );
    return rows[0] ?? null;
  }

  /** ลบคำต้องห้าม */
  async removeBannedKeyword(id: number) {
    const { rows } = await pool.query(`DELETE FROM ms_banned_keywords WHERE id = $1 RETURNING *`, [id]);
    return rows[0] ?? null;
  }

  // ---------------------------------------------------------------
  // Wall Widgets (เซียมซี / วันเกิดประจำเดือน / อันดับกิจกรรม)
  // ใช้จริงใน /api/admin/wall-widgets (แอดมินจัดการ) และ /api/wall-widgets (หน้าวอลล์ดึงไปแสดง)
  // หมายเหตุ: วันเกิด ดึงจาก users.birth_date จริง, อันดับกิจกรรม ดึงจาก Top 3 Hall of Fame จริง
  // เหลือแค่ "เซียมซี" ที่ยังเป็นข้อความจัดการมือ เพราะไม่มีข้อมูลจริงในระบบให้ดึงมาแทน
  // ---------------------------------------------------------------

  /** สร้างตารางวิดเจ็ตหน้าวอลล์หากยังไม่มี (auto-migrate) */
  private async ensureWallWidgetsTables() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ms_wall_fortunes (
        id         SERIAL PRIMARY KEY,
        message    TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now()
      );
    `);
  }

  /** ดึงข้อความเซียมซีทั้งหมด */
  async getWallFortunes() {
    await this.ensureWallWidgetsTables();
    const { rows } = await pool.query(
      `SELECT id, message, created_at FROM ms_wall_fortunes ORDER BY created_at DESC`
    );
    return rows;
  }

  /** เพิ่มข้อความเซียมซีใหม่ */
  async addWallFortune(message: string) {
    await this.ensureWallWidgetsTables();
    const { rows } = await pool.query(
      `INSERT INTO ms_wall_fortunes (message) VALUES ($1) RETURNING *`,
      [message.trim()]
    );
    return rows[0];
  }

  /** ลบข้อความเซียมซี */
  async removeWallFortune(id: number) {
    await this.ensureWallWidgetsTables();
    const { rows } = await pool.query(`DELETE FROM ms_wall_fortunes WHERE id = $1 RETURNING *`, [id]);
    return rows[0] ?? null;
  }

  /**
   * ดึงรายชื่อสมาชิกที่วันนี้ตรงกับวันเกิดจริง (เดือน+วันของ birth_date ตรงกับวันนี้)
   * มาจากข้อมูลที่สมาชิกกรอกตอนสมัคร หรือแก้ไขย้อนหลังในหน้าทำเนียบรุ่น — ไม่ใช่ข้อมูลจำลอง
   */
  async getTodaysBirthdays() {
    const { rows } = await pool.query(`
      SELECT u.id, u.name, u.birth_date, gen.label as generation
      FROM ms_users u
      LEFT JOIN ms_generations gen ON gen.id = u.generation_id
      WHERE u.status = 'approved'
        AND u.birth_date IS NOT NULL
        AND u.show_birth_date
        -- "วันนี้" ตามเวลาไทย — DB ใช้ UTC ถ้าใช้ CURRENT_DATE ช่วง 00:00–06:59 น. จะได้วันเกิดของเมื่อวาน
        AND to_char(u.birth_date, 'MM-DD') = to_char(now() AT TIME ZONE 'Asia/Bangkok', 'MM-DD')
      ORDER BY u.name
    `);

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      generation: r.generation,
      birthLabel: new Date(r.birth_date).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }),
      avatar: r.name ? String(r.name).trim().slice(0, 2) : null,
    }));
  }

  /**
   * ดึงประวัติการดำเนินการของแอดมิน (audit trail) — ใช้จริงใน /api/admin/audit-logs
   * และแท็บ "ประวัติการดำเนินการ" ในแดชบอร์ด join ชื่อเป้าหมายจริงมาด้วยเท่าที่รู้จัก
   * target_type (user/post/campaign) ให้อ่านง่ายกว่าโชว์แค่ id ดิบๆ
   */
  async getAuditLogs(limit = 50) {
    const { rows } = await pool.query(
      `SELECT al.id, al.action, al.target_type, al.target_id,
              al.metadata, al.created_at,
              act.label AS action_label,
              u.name AS actor_name,
              CASE WHEN al.target_type = 'user' THEN tu.name ELSE NULL END AS target_user_name,
              CASE al.target_type WHEN 'post' THEN tp.title WHEN 'poll' THEN tpl.question ELSE NULL END AS target_post_title,
              CASE WHEN al.target_type = 'campaign' THEN tc.title ELSE NULL END AS target_campaign_title
       FROM tr_audit_logs al
       JOIN ms_audit_actions act ON act.code = al.action
       LEFT JOIN ms_users u ON u.id = al.actor_id
       LEFT JOIN ms_users tu ON al.target_type = 'user' AND tu.id = al.target_id
       LEFT JOIN tr_posts tp ON al.target_type = 'post' AND tp.id = al.target_id
       LEFT JOIN tr_polls tpl ON al.target_type = 'poll' AND tpl.id = al.target_id
       LEFT JOIN ms_hof_campaigns tc ON al.target_type = 'campaign' AND tc.id = al.target_id
       ORDER BY al.created_at DESC
       LIMIT $1`,
      [limit]
    );
    return rows;
  }
}

export const adminDbService = new AdminDbService();
