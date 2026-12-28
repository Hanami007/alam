'use client';

import { useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';

/**
 * เลือกรูปแนบโพสต์ (สูงสุด 4 รูป) — ย่อรูปในเบราว์เซอร์ก่อนส่ง (ด้านยาว 1600px, JPEG)
 * รูปจากมือถือมักใหญ่ 5–12MB ถ้าส่งไฟล์เดิม 4 รูปจะหนักหลายสิบ MB ต่อคำขอ
 * ฝั่ง server ยังตรวจชนิด/ขนาดซ้ำ และแปลงเป็น webp อีกรอบ (upload-storage.ts)
 */

export const MAX_POST_IMAGES = 4;
const MAX_SIDE = 1600;
/**
 * ไฟล์ต้นฉบับที่ยอมให้เลือก — รูปจากกล้องมือถือปัจจุบันมัก 3–12MB ถ้าตั้ง 5MB จะปฏิเสธรูปจากมือถือ
 * จำนวนมากโดยไม่จำเป็น เพราะเราย่อก่อนส่งอยู่แล้ว ไฟล์ต้นฉบับไม่เคยถูกส่งขึ้น server
 */
const MAX_ORIGINAL_BYTES = 10 * 1024 * 1024;
/**
 * ขนาดหลังย่อต่อรูป — 4 รูป × 800KB × 4/3 (base64) ≈ 4.3MB ยังต่ำกว่าเพดาน body ของ nginx
 * (client_max_body_size 5m ใน deploy/04-setup-reverse-proxy.sh) ฝั่ง server ตรวจซ้ำที่ 1MB
 */
const MAX_RESULT_BYTES = 800 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

/** ย่อด้านยาวเหลือ 1600px แล้วลดคุณภาพ JPEG ทีละขั้นจนขนาดไม่เกิน MAX_RESULT_BYTES */
async function compressImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    for (const side of [MAX_SIDE, 1280]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      // พื้นขาวกันส่วนโปร่งใสของ PNG กลายเป็นสีดำตอนแปลงเป็น JPEG
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.75, 0.65, 0.55]) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        // base64 ใหญ่กว่าไฟล์จริงราว 4/3 เท่า
        if ((dataUrl.length * 3) / 4 <= MAX_RESULT_BYTES) return dataUrl;
      }
    }
    throw new Error('too-large');
  } finally {
    bitmap.close();
  }
}

export function PostImagePicker({
  images,
  onChange,
  disabled,
}: {
  images: string[];
  onChange: (images: string[]) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  async function handleFiles(fileList: FileList | null) {
    const files = Array.from(fileList ?? []);
    if (inputRef.current) inputRef.current.value = '';
    if (files.length === 0) return;

    const room = MAX_POST_IMAGES - images.length;
    const problems: string[] = [];
    if (files.length > room) problems.push(`แนบได้อีก ${room} รูป (สูงสุด ${MAX_POST_IMAGES} รูปต่อโพสต์)`);

    setProcessing(true);
    const added: string[] = [];
    for (const file of files.slice(0, room)) {
      if (!ACCEPTED.includes(file.type)) {
        problems.push(`${file.name}: รองรับเฉพาะ JPG, PNG หรือ WebP`);
        continue;
      }
      if (file.size > MAX_ORIGINAL_BYTES) {
        problems.push(`${file.name}: ไฟล์ใหญ่เกิน 10MB`);
        continue;
      }
      try {
        added.push(await compressImage(file));
      } catch (err) {
        problems.push(
          err instanceof Error && err.message === 'too-large'
            ? `${file.name}: ย่อแล้วยังใหญ่เกินไป ลองใช้รูปอื่น`
            : `${file.name}: เปิดไฟล์รูปนี้ไม่ได้`
        );
      }
    }
    setProcessing(false);
    setError(problems.join(' · '));
    if (added.length > 0) onChange([...images, ...added]);
  }

  function removeAt(index: number) {
    onChange(images.filter((_, i) => i !== index));
    setError('');
  }

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="block text-sm font-medium text-fg">รูปภาพ (ไม่บังคับ)</span>
        <span className="text-xs tabular-nums text-fg-muted">
          {images.length}/{MAX_POST_IMAGES} รูป
        </span>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {images.map((src, i) => (
          <div key={i} className="relative aspect-square overflow-hidden rounded-control bg-surface-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL ตัวอย่างก่อนส่ง */}
            <img src={src} alt={`รูปที่ ${i + 1}`} className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => removeAt(i)}
              disabled={disabled}
              aria-label={`ลบรูปที่ ${i + 1}`}
              className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ))}

        {images.length < MAX_POST_IMAGES && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={disabled || processing}
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-control border border-dashed border-control text-sm font-medium text-fg-muted transition-colors enabled:hover:border-primary enabled:hover:bg-primary-soft enabled:hover:text-primary-soft-fg disabled:opacity-50"
          >
            {processing ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <ImagePlus className="h-5 w-5" aria-hidden />}
            {processing ? 'กำลังย่อรูป' : 'เพิ่มรูป'}
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED.join(',')}
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      {error ? (
        <p className="mt-1.5 text-xs text-danger-fg" role="alert">{error}</p>
      ) : (
        <p className="mt-1.5 text-xs text-fg-muted">JPG, PNG หรือ WebP · ไฟล์ละไม่เกิน 10MB · ระบบย่อรูปให้อัตโนมัติ</p>
      )}
    </div>
  );
}
