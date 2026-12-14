import { getCurrentUser } from '@/lib/auth';
import { nasCatalogService } from '@/services/nas/catalog.service';
import { leaderService } from '@/modules/member/services/leader.service';
import { publicErrorMessage } from '@/lib/api-error';
import { pool } from '@/lib/db';
import { NextResponse } from 'next/server';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const genParam = searchParams.get('gen') || 'รุ่น 20';
    const subfolder = searchParams.get('sub') || '';
    const query = searchParams.get('q')?.toLowerCase().trim() || '';
    const codeParam = searchParams.get('code')?.trim() || '';

    const genNum = parseInt(genParam.replace(/[^0-9]/g, ''), 10) || 20;

    const user = await getCurrentUser();
    const [photos, rawGenerations, leaderQuestions] = await Promise.all([
      nasCatalogService.getPhotosForGeneration(genNum, subfolder),
      nasCatalogService.getGenerationsSummary(),
      leaderService.getQuestionsByLabel(user?.id ?? 0),
    ]);
    // คำถามปลดล็อกที่หัวหน้ารุ่นตั้งไว้ (ข้อที่ผู้ใช้คนนี้ได้จากการสุ่ม) แทนคำถามตั้งต้นของ catalog — ส่งแค่คำถาม ไม่ส่งคำตอบ
    const generations = rawGenerations.map((g) => ({
      ...g,
      quiz: leaderQuestions.get(g.generationLabel) ?? g.quiz,
    }));

    let filtered = photos;

    if (codeParam) {
      const cleanCode = codeParam.replace(/[^0-9]/g, '');
      filtered = filtered.filter((p) => p.personCode.includes(cleanCode) || p.studentId.includes(cleanCode));
    }

    if (query) {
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
