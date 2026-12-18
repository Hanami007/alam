/**
 * กติการูปโปรไฟล์ (ใช้ได้ทั้งฝั่ง client และ server — ไม่มี fs/sharp)
 *
 * ตั้งแต่ 18 ธ.ค. 2569 สมาชิกทุกคนต้องใช้รูปที่อัปโหลดเองจากเครื่องเท่านั้น
 * — เลิกรูปตัวเลือกสำเร็จรูป (รูปสต็อกคนแปลกหน้าจาก unsplash) และการวางลิงก์รูปจากเว็บอื่น
 * เพราะทำให้หนังสือรุ่น/ฟีดแสดงหน้าคนอื่นเหมือนเป็นสมาชิกคนนั้นจริง
 *
 * บัญชีที่ยังไม่มีรูปที่อัปโหลดเอง (ไม่มีรูป / รูปตัวเลือกเดิม / ลิงก์ภายนอก / อาจารย์ที่เข้าผ่าน SSO)
 * จะเจอหน้าต่างบังคับอัปโหลดใน app-shell (avatar-required-gate.tsx) จนกว่าจะอัปโหลด
 */
export const AVATAR_URL_PREFIX = '/api/uploads/avatars/';

/** รูปนี้เป็นไฟล์ที่สมาชิกอัปโหลดเข้าระบบเองหรือไม่ */
export function hasOwnAvatar(avatarUrl: string | null | undefined): boolean {
  return typeof avatarUrl === 'string' && avatarUrl.startsWith(AVATAR_URL_PREFIX);
}

export const AVATAR_REQUIRED_MESSAGE = 'กรุณาอัปโหลดรูปโปรไฟล์ของคุณเอง';
export const AVATAR_UPLOAD_ONLY_MESSAGE = 'รูปโปรไฟล์ต้องอัปโหลดจากเครื่องเท่านั้น (ไม่รับลิงก์รูปจากเว็บอื่น)';

/**
 * ตรวจค่ารูปโปรไฟล์ "ใหม่" แบบไม่แตะไฟล์ — ต้องเป็นรูปที่อัปโหลดจากเครื่อง (data:image/...)
 * คืนข้อความ error หรือ null ถ้าใช้ได้ (ขนาด/ชนิดไฟล์จริงตรวจอีกรอบตอนบันทึกใน saveAvatarFromDataUrl)
 */
export function avatarUploadError(input: unknown): string | null {
  const value = typeof input === 'string' ? input.trim() : '';
  if (!value) return AVATAR_REQUIRED_MESSAGE;
  if (!value.startsWith('data:image/')) return AVATAR_UPLOAD_ONLY_MESSAGE;
  return null;
}
