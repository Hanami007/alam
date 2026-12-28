'use client';

import { useState } from 'react';
import { LogOut, Upload } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { buttonClass } from '@/components/ui/primitives';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { hasOwnAvatar } from '@/lib/avatar-policy';
import { resizeImageToDataUrl } from '@/lib/image-resize';

const MAX_SOURCE_BYTES = 15 * 1024 * 1024; // ไฟล์ต้นฉบับ — ย่อเหลือ ≤512px ก่อนส่งเหมือนหน้าแก้โปรไฟล์

/**
 * หน้าต่างบังคับอัปโหลดรูปโปรไฟล์ — แสดงทุกหน้าใน app-shell ถ้าบัญชียังไม่มีรูปที่อัปโหลดเอง
 * (ไม่มีรูป / รูปตัวเลือกเดิมจาก unsplash / ลิงก์ภายนอก / อาจารย์ที่เข้าผ่าน SSO ซึ่งสร้างบัญชีโดยไม่มีรูป)
 * ปิดไม่ได้ (ไม่มีปุ่มปิด, กดพื้นหลัง/Esc ไม่ปิด) จนกว่าจะอัปโหลดสำเร็จ — มีปุ่มออกจากระบบไว้ ไม่ให้ติดค้าง
 *
 * หมายเหตุ: บังคับที่หน้าเว็บ ส่วน API บังคับแค่ "รูปใหม่ต้องอัปโหลดเอง" (saveOwnAvatar) — กติกาอยู่ที่
 * src/lib/avatar-policy.ts
 */
export function AvatarRequiredGate({
  avatarUrl,
  onLogout,
}: {
  avatarUrl: string | null | undefined;
  onLogout: () => void;
}) {
  const [preview, setPreview] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (hasOwnAvatar(avatarUrl)) return null;

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_SOURCE_BYTES) {
      setError('ขนาดรูปภาพต้องไม่เกิน 15MB');
      return;
    }
    setError(null);
    resizeImageToDataUrl(file)
      .then(setPreview)
      .catch((err) => setError(err?.message || 'ไม่สามารถอ่านไฟล์รูปภาพนี้ได้'));
  }

  async function handleSave() {
    if (!preview || saving || saved) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/user/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatarUrl: preview }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'บันทึกรูปไม่สำเร็จ ลองใหม่อีกครั้ง');
      setSaved(true);
      // โหลดหน้าใหม่ให้ทุกส่วน (แถบข้าง ฟีด หน้าโปรไฟล์) ดึงรูปใหม่พร้อมกัน — เกิดครั้งเดียวต่อบัญชี
      window.location.reload();
    } catch (err: any) {
      setError(err?.message || 'บันทึกรูปไม่สำเร็จ ลองใหม่อีกครั้ง');
      setSaving(false);
    }
  }

  const hadOtherImage = Boolean(avatarUrl);
  // ยังไม่เลือกรูป = ปุ่มเลือกไฟล์เป็นปุ่มหลัก · เลือกแล้ว = ปุ่มรอง (ปุ่มบันทึกเป็นปุ่มหลักแทน)
  const fileButtonClass = buttonClass(preview ? 'secondary' : 'primary', 'lg');

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] flex animate-fade-in items-center justify-center bg-overlay p-4"
        role="presentation"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="avatar-required-title"
          aria-describedby="avatar-required-desc"
          className="relative max-h-full w-full max-w-sm space-y-5 overflow-y-auto overflow-x-hidden rounded-2xl border border-line bg-surface p-6 text-center shadow-pop"
        >
          {/* แถบไล่สีด้านบน (ตกแต่งล้วน) — รูปโปรไฟล์ซ้อนขอบแบบเดียวกับหน้าโปรไฟล์ */}
          <span className="absolute inset-x-0 top-0 h-20 bg-vivid" aria-hidden />
          <img
            src={preview || DEFAULT_AVATAR}
            alt={preview ? 'รูปโปรไฟล์ที่เลือก' : 'ยังไม่ได้เลือกรูปโปรไฟล์'}
            className="relative mx-auto h-28 w-28 rounded-full bg-surface-2 object-cover shadow-card ring-4 ring-surface"
          />

          <div className="space-y-1.5">
            <h2 id="avatar-required-title" className="text-xl font-bold text-fg">
              อัปโหลดรูปโปรไฟล์ของคุณ
            </h2>
            <p id="avatar-required-desc" className="text-sm leading-relaxed text-fg-muted">
              สมาชิกทุกคนต้องใช้รูปของตัวเอง เพื่อนในรุ่นจะได้จำกันได้ เลือกรูปที่เห็นหน้าคุณชัด ๆ แล้วกดบันทึกเพื่อใช้งานต่อ
            </p>
            {hadOtherImage && (
              <p className="text-xs leading-relaxed text-fg-muted">
                รูปตัวเลือกสำเร็จรูปและลิงก์รูปจากเว็บอื่นใช้เป็นรูปโปรไฟล์ไม่ได้แล้ว
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger-fg">
              {error}
            </p>
          )}

          <div className="space-y-2">
            {/* input เป็น sr-only (ไม่ใช่ hidden) — กด Tab มาโฟกัสแล้วเลือกไฟล์ได้ด้วยคีย์บอร์ด */}
            <label
              className={`${fileButtonClass} w-full cursor-pointer focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-surface ${saving || saved ? 'pointer-events-none opacity-50' : ''}`}
            >
              <Upload className="h-4 w-4" aria-hidden />
              <span>{preview ? 'เลือกรูปใหม่' : 'เลือกรูปจากเครื่อง'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFile}
                disabled={saving || saved}
                autoFocus
                className="sr-only"
              />
            </label>

            {preview && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || saved}
                className={buttonClass('primary', 'lg', 'w-full cursor-pointer')}
              >
                {saved ? 'บันทึกแล้ว กำลังโหลด...' : saving ? 'กำลังบันทึก...' : 'บันทึกรูปโปรไฟล์'}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onLogout}
            disabled={saving || saved}
            className={buttonClass('ghost', 'sm', 'min-h-10! cursor-pointer')}
          >
            <LogOut className="h-4 w-4" aria-hidden />
            ออกจากระบบ
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}
