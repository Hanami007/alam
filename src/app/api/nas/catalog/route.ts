import { nasCatalogService, type ParsedNasPhoto } from '@/services/nas/catalog.service';
import { leaderService } from '@/modules/member/services/leader.service';
import { galleryDbService } from '@/modules/gallery/services/gallery.service';
import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { pool } from '@/lib/db';
import { NextResponse } from 'next/server';

/**
 * รุ่นที่ผู้ดูยังไม่ปลดล็อก: ส่งแค่จำนวนรูป ไม่ส่งรหัสนักศึกษา/ชื่อไฟล์/path
 * (ชื่อไฟล์รูปทำเนียบ = รหัสนักศึกษา) — ตั้งแต่เปิดให้สมาชิกเลือกดูได้ทุกรุ่น (14 ธ.ค. 2569)
 * ใครก็ดึงรายชื่อรหัสของทุกรุ่นได้ถ้าไม่ตัดออก หน้าเว็บแสดงแค่กรอบรูปล็อกอยู่แล้ว
 */
function lockedPlaceholder(p: ParsedNasPhoto, index: number): ParsedNasPhoto {
  return {
    ...p,
    id: `locked-${p.generationNumber}-${index}`,
    filename: '',
    rawPath: '',
    studentId: '',
    personCode: '',
    photoUrl: '',
    isPlaceholder: true,
  };
}

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const genParam = searchParams.get('gen') || 'รุ่น 20';
    const subfolder = searchParams.get('sub') || '';
    const query = searchParams.get('q')?.toLowerCase().trim() || '';
    const codeParam = searchParams.get('code')?.trim() || '';

    const genNum = parseInt(genParam.replace(/[^0-9]/g, ''), 10) || 20;

    const [photos, rawGenerations, leaderQuestions, unlocked, generationIds] = await Promise.all([
      nasCatalogService.getPhotosForGeneration(genNum, subfolder),
      nasCatalogService.getGenerationsSummary(),
      leaderService.getQuestionsByLabel(user.id),
      user.role === 'admin' ? Promise.resolve(true) : galleryDbService.hasUnlockedGeneration(user.id, genNum),
      pool.query(`SELECT id, gen_number FROM ms_generations`),
    ]);
    // id รุ่นใน DB — แอดมินใช้ตั้งคำถามของรุ่นจากหน้าคลังภาพ (/api/generation/unlock-question ต้องการ generationId)
    const idByNumber = new Map<number, number>(generationIds.rows.map((r) => [r.gen_number, r.id]));
    // คำถามปลดล็อกที่ Head/แอดมินตั้งไว้ — ข้อที่ผู้ใช้คนนี้ได้จากการสุ่ม (ส่งแค่คำถาม ไม่ส่งคำตอบ)
    // รุ่นที่ยังไม่ตั้ง: ไม่ส่งคำถามตั้งต้นของ catalog — ไม่มีคำตอบเก็บไว้ แสดงไปก็ตอบไม่ได้
    const generations = rawGenerations.map((g) => {
      const question = leaderQuestions.get(g.generationLabel);
      return {
        ...g,
        generationId: idByNumber.get(g.generationNumber) ?? null,
        quiz: question ?? '',
        hasQuestion: question !== undefined,
      };
    });

    let filtered = unlocked ? photos : photos.map(lockedPlaceholder);

    if (unlocked && codeParam) {
      const cleanCode = codeParam.replace(/[^0-9]/g, '');
      filtered = filtered.filter((p) => p.personCode.includes(cleanCode) || p.studentId.includes(cleanCode));
    }

    if (unlocked && query) {
      // ค้นด้วยชื่อจริง: หาสมาชิกที่ชื่อ/ชื่อเล่นตรง แล้วจับคู่กับรหัสในชื่อไฟล์
      // (เดิมสุ่มชื่อปลอมจากรายชื่อ 24 ชื่อใส่ให้ทุกรูป ค้นชื่อปลอมแล้วเจอรูปของคนอื่น)
      const { rows } = await pool.query(
        // ชื่อไฟล์คือรหัสนักศึกษา — จับคู่เฉพาะคนที่เปิด "แสดงรหัสนักศึกษา" ไม่งั้นค้นชื่อแล้วรู้รหัสของคนที่ปิดไว้
        `SELECT student_id FROM ms_users
         WHERE status = 'approved' AND student_id IS NOT NULL AND show_student_id
           AND (name ILIKE $1 OR nickname ILIKE $1)`,
        [`%${query}%`]
      );
      const matchedIds = new Set(rows.map((r) => String(r.student_id)));
      filtered = filtered.filter(
        (p) =>
          matchedIds.has(p.studentId) ||
          p.studentId.includes(query) ||
          p.personCode.includes(query) ||
          p.filename.toLowerCase().includes(query)
      );
    }

    const availableYears = generations.map((g) => g.year).sort((a, b) => a - b);

    return NextResponse.json({
      success: true,
      currentGen: `รุ่น ${genNum}`,
      currentSubfolder: subfolder,
      unlocked,
      totalCount: filtered.length,
      photos: filtered,
      generations,
      availableYears,
    });
  } catch (err: any) {
    console.error('Error fetching NAS catalog:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'Error fetching catalog') }, { status: 500 });
  }
}
