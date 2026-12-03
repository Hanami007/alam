import type { FeedTarget } from './services/feed.service';

/**
 * อ่านเป้าหมายจาก body ของ API ฟีด — ส่ง { postId } หรือ { pollId } อย่างใดอย่างหนึ่ง
 * (โพสต์กับโพลเป็นคนละตาราง id ชนกันได้ จึงต้องบอกชนิดมาด้วยเสมอ) ไม่ถูกต้องคืน null
 */
export function targetFromBody(body: { postId?: unknown; pollId?: unknown }): FeedTarget | null {
  const hasPost = body.postId !== undefined && body.postId !== null;
  const hasPoll = body.pollId !== undefined && body.pollId !== null;
  if (hasPost === hasPoll) return null;
  const id = Number(hasPoll ? body.pollId : body.postId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return { kind: hasPoll ? 'poll' : 'post', id };
}
