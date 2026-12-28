/**
 * กลุ่มผู้อ่านของโพสต์/โพล (tr_posts.audience, tr_polls.audience — migration 067)
 * เฉพาะแอดมินตั้งได้ ค่า alumni/studying ตรงกับ ms_users.student_status จึงเทียบกันตรงๆ ได้ใน SQL
 * ไฟล์นี้ไม่มีโค้ดฝั่ง server — ใช้ได้ทั้งหน้าเว็บและ service
 */
export type PostAudience = 'all' | 'alumni' | 'studying';

export const POST_AUDIENCES: { value: PostAudience; label: string; badge: string }[] = [
  { value: 'all', label: 'ทุกคน', badge: '' },
  { value: 'alumni', label: 'เฉพาะศิษย์เก่า', badge: 'เฉพาะศิษย์เก่า' },
  { value: 'studying', label: 'เฉพาะศิษย์ปัจจุบัน', badge: 'เฉพาะศิษย์ปัจจุบัน' },
];

/** ค่าจาก body ของ API → PostAudience (ไม่รู้จัก/ไม่ส่งมา = null ให้ผู้เรียกตัดสินใจ) */
export function parseAudience(value: unknown): PostAudience | null {
  return value === 'all' || value === 'alumni' || value === 'studying' ? value : null;
}

export const audienceBadge = (a: PostAudience | undefined) =>
  POST_AUDIENCES.find((x) => x.value === a)?.badge ?? '';
