import { feedDbService } from '@/modules/feed/services/feed.service';
import { targetFromBody } from '@/modules/feed/feed-target';
import { publicErrorMessage } from '@/lib/api-error';
import { getCurrentUser } from '@/lib/auth';
import { checkLength } from '@/lib/field-limits';
import { bannedWordsResponse, findBannedWords } from '@/lib/content-filter';
import { NextResponse } from 'next/server';

/** ตรวจข้อความความคิดเห็น (ความยาว + คำต้องห้าม) คืน response ถ้าไม่ผ่าน */
async function validateCommentText(content: unknown) {
  if (typeof content !== 'string' || !content.trim()) {
    return NextResponse.json({ error: 'กรุณาพิมพ์ความคิดเห็น' }, { status: 400 });
  }
  // เดิมไม่มีการจำกัดความยาวคอมเมนต์เลยทั้ง client/server ยิง API ตรงใส่ยาวเท่าไหร่ก็ได้
  const lengthError = checkLength(content, 'comment', 'ความคิดเห็น');
  if (lengthError) {
    return NextResponse.json({ error: lengthError }, { status: 400 });
  }
  // เดิมตัวกรองคำใช้กับโพสต์/โพลเท่านั้น ความคิดเห็นหลุดได้ทั้งหมด
  const banned = await findBannedWords([content]);
  if (banned.length > 0) {
    return bannedWordsResponse(banned, 'ความคิดเห็น');
  }
  return null;
}

/** ข้อความที่ service ตั้งใจให้ผู้ใช้อ่าน (ไม่พบ/ไม่มีสิทธิ์) = 400 ไม่ใช่ 500 */
function errorResponse(err: unknown) {
  const message = publicErrorMessage(err, '');
  // กรณีที่หน้าเว็บจัดการเองได้ (เช่น ความคิดเห็นที่จะตอบถูกลบไปแล้ว → เอาออกจากจอ)
  const feedCode = (err as { feedCode?: unknown } | null)?.feedCode;
  return NextResponse.json(
    { error: message || 'เกิดข้อผิดพลาด กรุณาลองใหม่', ...(feedCode === 'reply_target_missing' ? { code: feedCode } : {}) },
    { status: message ? 400 : 500 }
  );
}

/** แสดงความคิดเห็น / ตอบกลับ (parentCommentId) */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อนแสดงความคิดเห็น' }, { status: 401 });
    }
    const body = await req.json();
    const { content, parentCommentId, stickerId } = body;
    const target = targetFromBody(body); // { postId } หรือ { pollId }
    if (!target) {
      return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
    }
    // คอมเมนต์สติกเกอร์อย่างเดียว (ไม่มีข้อความ) ได้ — มีข้อความต้องผ่านการตรวจตามปกติ
    const text = typeof content === 'string' ? content.trim() : '';
    if (!(stickerId && !text)) {
      const invalid = await validateCommentText(content);
      if (invalid) return invalid;
    }
    // ใช้ user.id จาก session เสมอ — ห้ามเชื่อ userId ที่ client ส่งมา (กันคอมเมนต์แทนคนอื่น)
    const comment = await feedDbService.addComment(
      target,
      user.id,
      text,
      parentCommentId ? Number(parentCommentId) : null,
      stickerId ? Number(stickerId) : null
    );
    return NextResponse.json({ success: true, comment, pointsAwarded: comment.pointsAwarded });
  } catch (err: unknown) {
    return errorResponse(err);
  }
}

/** แก้ไขความคิดเห็น — เฉพาะเจ้าของ */
export async function PATCH(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
    }
    const { commentId, content } = await req.json();
    if (!commentId) {
      return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
    }
    const invalid = await validateCommentText(content);
    if (invalid) return invalid;
    const comment = await feedDbService.editComment(Number(commentId), user.id, content.trim());
    return NextResponse.json({ success: true, comment });
  } catch (err: unknown) {
    return errorResponse(err);
  }
}

/** ลบความคิดเห็น — เจ้าของความคิดเห็น เจ้าของโพสต์ หรือแอดมิน */
export async function DELETE(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
    }
    const { commentId } = await req.json();
    if (!commentId) {
      return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
    }
    const result = await feedDbService.deleteComment(Number(commentId), user.id, user.role === 'admin');
    return NextResponse.json({ success: true, ...result });
  } catch (err: unknown) {
    return errorResponse(err);
  }
}
