import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { bannedWordsResponse, findBannedWords } from '@/lib/content-filter';
import { leaderService, MAX_UNLOCK_QUESTIONS } from '@/modules/member/services/leader.service';
import { NextRequest, NextResponse } from 'next/server';

/**
 * คำถามปลดล็อกคลังภาพของรุ่น — รุ่นละไม่เกิน 5 ข้อ สมาชิกแต่ละคนได้สุ่ม 1 ข้อ (รวมคำตอบ — เห็นเฉพาะคนที่แก้ได้)
 *  - หัวหน้ารุ่น: รุ่นของตัวเองเท่านั้น
 *  - แอดมิน: รุ่นไหนก็ได้ (ส่ง generationId หรือ generation = "รุ่น 28")
 *  GET ?generationId= | ?generation=   ·   PUT { generationId? | generation?, questions: [{ question, answers: string[] }] }
 */
async function resolveGeneration(params: { generationId?: unknown; generation?: unknown }): Promise<
  { ok: true; generationId: number; userId: number } | { ok: false; status: number; error: string }
> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, status: 401, error: 'กรุณาเข้าสู่ระบบ' };

  const label = typeof params.generation === 'string' && params.generation ? params.generation : null;
  const idParam = params.generationId !== undefined && params.generationId !== null && params.generationId !== '' ? Number(params.generationId) : null;
  const requestedId = label ? await leaderService.generationIdByLabel(label) : idParam;
  if (label && !requestedId) return { ok: false, status: 404, error: 'ไม่พบรุ่นนี้ในระบบ' };

  if (user.role === 'admin') {
    if (!requestedId || !Number.isInteger(requestedId) || requestedId <= 0) return { ok: false, status: 400, error: 'กรุณาเลือกรุ่น' };
    return { ok: true, generationId: requestedId, userId: user.id };
  }

  const leaderOf = await leaderService.getLeaderGeneration(user.id);
  if (!leaderOf) return { ok: false, status: 403, error: 'เฉพาะ Head หรือผู้ดูแลระบบเท่านั้น' };
  if (requestedId && requestedId !== leaderOf.id) {
    return { ok: false, status: 403, error: 'Head แก้ได้เฉพาะคำถามของรุ่นตัวเอง' };
  }
  return { ok: true, generationId: leaderOf.id, userId: user.id };
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const r = await resolveGeneration({ generationId: sp.get('generationId'), generation: sp.get('generation') });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json({ ...(await leaderService.getQuestions(r.generationId)), max: MAX_UNLOCK_QUESTIONS });
  } catch (err) {
    console.error('[API /api/generation/unlock-question GET] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const r = await resolveGeneration({ generationId: body.generationId, generation: body.generation });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    const items = (Array.isArray(body.questions) ? body.questions : []).map((q: { question?: unknown; answers?: unknown }) => ({
      question: String(q?.question ?? ''),
      answers: Array.isArray(q?.answers) ? q.answers.map((a: unknown) => String(a ?? '')) : [],
    }));
    // คำถามแสดงให้คนในรุ่นเห็น — ตรวจคำไม่เหมาะสมเหมือนโพสต์ (คำตอบไม่แสดงให้ใครเห็น จึงไม่ต้องตรวจ)
    const banned = await findBannedWords(items.map((it: { question: string }) => it.question));
    if (banned.length > 0) return bannedWordsResponse(banned, 'คำถาม');
    await leaderService.setQuestions(r.generationId, items, r.userId);
    return NextResponse.json({ success: true, ...(await leaderService.getQuestions(r.generationId)), max: MAX_UNLOCK_QUESTIONS });
  } catch (err) {
    console.error('[API /api/generation/unlock-question PUT] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'บันทึกคำถามไม่สำเร็จ') }, { status: 400 });
  }
}
