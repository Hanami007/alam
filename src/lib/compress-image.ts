/**
 * ย่อรูปในเบราว์เซอร์ก่อนส่งขึ้น server → data URL แบบ JPEG
 * ลดด้านยาวเหลือ maxSide แล้วลดคุณภาพทีละขั้นจนขนาดไม่เกิน maxBytes ถ้ายังไม่พอ ลองย่อด้านยาวลงอีกขั้น
 * (ลูปเดียวกับ compressImage ใน post-image-picker.tsx — คนละค่าขนาด)
 *
 * error.message: 'too-large' = ย่อสุดแล้วยังใหญ่เกิน · อื่น ๆ = เปิดไฟล์รูปไม่ได้
 */
export async function compressImageToDataUrl(
  file: File,
  opts: { maxSide: number; maxBytes: number }
): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    // ขั้นสำรองเล็กลง 20% เท่ากับ 1600 → 1280 ของรูปแนบโพสต์
    for (const side of [opts.maxSide, Math.round(opts.maxSide * 0.8)]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      try {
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
          if ((dataUrl.length * 3) / 4 <= opts.maxBytes) return dataUrl;
        }
      } finally {
        // คืนหน่วยความจำ canvas ทันทีหลังได้ data URL (รวมขนาดที่ลองแล้วไม่ผ่าน) ไม่รอ GC —
        // iOS Safari จำกัดหน่วยความจำ canvas รวมทั้งหน้า ชุด 10 รูปจะล้มกลางทางถ้าค้างไว้
        canvas.width = 0;
        canvas.height = 0;
      }
    }
    throw new Error('too-large');
  } finally {
    bitmap.close();
  }
}
