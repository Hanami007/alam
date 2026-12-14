import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { pool } from '@/lib/db';
import { parseStudentId } from '@/lib/student-id';

/**
 * สิทธิ์ดูรูปจาก NAS (/api/nas/image และ /api/nas/image/[...slug])
 *
 * เดิม route รูปไม่ตรวจอะไรเลย (middleware ข้าม /api/nas) — ใครรู้ path ก็เปิดรูปได้แม้ไม่ได้ล็อกอิน
 * การ "ล็อก" ในคลังภาพเป็นแค่การเบลอรูปฝั่งหน้าเว็บ ตอนนี้ตรวจที่ server:
 *  - ไม่ได้ล็อกอิน → 401
 *  - แอดมิน → ดูได้ทุกรูป
 *  - สมาชิก → รุ่นที่ปลดล็อกแล้ว, รูปทำเนียบของตัวเอง (ชื่อไฟล์ = รหัสนักศึกษา), รูปที่ตัวเองถูกแท็ก
 */

// ไอคอนแม่กุญแจ = path ของ lucide "lock" (24×24) ขยาย ~64px วางกลางภาพ
const LOCK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><rect width="300" height="400" fill="#e2e8f0"/><g transform="translate(118 168) scale(2.6667)" fill="none" stroke="#94a3b8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></g></svg>`;

function denied(status: 401 | 403) {
  return new NextResponse(LOCK_SVG, {
    status,
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** คืน null = ดูได้, คืน response = ถูกปฏิเสธ (ส่งกลับได้เลย) */
export async function checkNasImageAccess(target: {
  path?: string;
  generationNumber?: number;
  studentId?: string;
}): Promise<NextResponse | null> {
  const user = await getCurrentUser();
  if (!user) return denied(401);
  if (user.role === 'admin') return null;

  const genFromPath = target.path?.match(/รุ่น\s*(\d+)/);
  const genNumber = genFromPath ? Number(genFromPath[1]) : target.generationNumber;

  // รูปทำเนียบของตัวเอง — ให้อัลบั้มแสดงได้แม้ยังไม่ได้ปลดล็อกรุ่น
  // ต้องเป็นโฟลเดอร์รุ่นของตัวเองด้วย — เดิมส่ง code=รหัสตัวเอง คู่กับ gen=รุ่นอื่น ได้สิทธิ์ผ่าน แล้ว route
  // ไปลองไฟล์ "<3 หลักท้าย>.jpg" ในโฟลเดอร์รุ่นนั้น ซึ่งเป็นรูปของคนอื่นที่เลขท้ายตรงกัน (ไม่ต้องปลดล็อก)
  const ownId = user.student_id && /^\d{8,10}$/.test(user.student_id) ? user.student_id : null;
  const ownGen = ownId ? parseStudentId(ownId)?.generationNumber : undefined;
  if (ownId && ownGen && genNumber === ownGen) {
    const fileName = target.path?.split('/').pop() ?? '';
    if (target.studentId === ownId || fileName.startsWith(ownId)) return null;
  }

  if (genNumber) {
    const { rows } = await pool.query(
      `SELECT 1 FROM tr_point_transactions t JOIN ms_generations g ON g.id::text = t.reference_id
       WHERE t.user_id = $1 AND t.reason = 'unlock_generation' AND g.gen_number = $2 LIMIT 1`,
      [user.id, genNumber]
    );
    if (rows.length > 0) return null;
  }

  // รูปที่ตัวเองถูกแท็ก (รวมที่รอยืนยัน — ต้องเห็นรูปก่อนจึงกดยอมรับ/ปฏิเสธได้)
  if (target.path) {
    try {
      const { rows } = await pool.query(
        `SELECT 1 FROM tr_photo_tags t JOIN ms_gallery_photos p ON p.id = t.photo_id
         WHERE p.nas_path = $1 AND t.tagged_user_id = $2 AND t.status <> 'declined' LIMIT 1`,
        [target.path, user.id]
      );
      if (rows.length > 0) return null;
    } catch {
      // ยังไม่ได้รัน migration ms_gallery_photos
    }
  }

  return denied(403);
}
