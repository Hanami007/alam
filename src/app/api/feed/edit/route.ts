import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { feedDbService } from '@/modules/feed/services/feed.service';
import { targetFromBody } from '@/modules/feed/feed-target';
import { bannedWordsResponse, findBannedWords } from '@/lib/content-filter';
import { NextResponse } from 'next/server';

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string');

/** แก้ไขโพสต์ — เฉพาะเจ้าของโพสต์ (ตรวจสิทธิ์ใน feed.service) */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
    }

    const body = await req.json();
    const { title, content, category, poll } = body;
    const target = targetFromBody(body); // { postId } หรือ { pollId }
    const keepImages: unknown = body.keepImages ?? [];
    const newImages: unknown = body.newImages ?? [];
    if (!target || typeof title !== 'string') {
      return NextResponse.json({ success: false, error: 'ข้อมูลไม่ครบถ้วน' }, { status: 400 });
    }
    if (!isStringArray(keepImages) || !isStringArray(newImages)) {
      return NextResponse.json({ success: false, error: 'รูปแบบรูปภาพไม่ถูกต้อง' }, { status: 400 });
    }
    const pollData =
      poll && typeof poll.question === 'string' && isStringArray(poll.options)
        ? { question: poll.question as string, options: poll.options as string[] }
        : undefined;

    const foundKeywords = await findBannedWords(
      [title, content ?? '', pollData?.question ?? '', ...(pollData?.options ?? [])].filter(Boolean)
    );
    if (foundKeywords.length > 0) {
      return bannedWordsResponse(foundKeywords, target.kind === 'poll' ? 'โพล' : 'โพสต์');
    }

    const post = await feedDbService.updatePost(target, user.id, {
      title,
      content: typeof content === 'string' ? content : '',
      category: typeof category === 'string' ? category : '',
      keepImages,
      newImages,
      poll: pollData,
      audience: body.audience, // ไม่ส่งมา = คงเดิม · ตรวจสิทธิ์ใน feed.service
    });
    return NextResponse.json({ success: true, post });
  } catch (err: unknown) {
    console.error('Error editing post:', err);
    const message = publicErrorMessage(err, '');
    return NextResponse.json(
      { success: false, error: message || 'เกิดข้อผิดพลาดในการแก้ไขโพสต์' },
      { status: message ? 400 : 500 }
    );
  }
}
