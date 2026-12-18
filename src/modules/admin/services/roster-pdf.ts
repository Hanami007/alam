import { getDocumentProxy } from 'unpdf';

/**
 * ดึงข้อความจาก PDF แล้วประกอบกลับเป็น "บรรทัด" ตามตำแหน่งจริงบนหน้ากระดาษ (ไม่ใช่ลำดับในไฟล์)
 *
 * ทำไม: PDF ที่ผู้ใช้กดพิมพ์จากเบราว์เซอร์มีหัว/ท้ายกระดาษ (วันที่ เวลา ลิงก์ที่มีเลข programid 8 หลัก เลขหน้า)
 * ถ้าอ่านเป็นข้อความยาวก้อนเดียว ข้อความพวกนี้ไปปนกับแถวรายชื่อ → ได้ "นักศึกษา" ปลอมจากลิงก์ และเวลา "10:30"
 * กลายเป็นรหัสสถานะ 10 · ประกอบเป็นบรรทัดก่อน แล้วรับเฉพาะบรรทัดที่หน้าตาเป็นแถวรายชื่อ (roster.service)
 */
export async function extractPdfLines(bytes: Uint8Array): Promise<string[]> {
  const pdf = await getDocumentProxy(bytes);
  const lines: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    type Item = { str: string; x: number; y: number; w: number; h: number };
    const items: Item[] = [];
    for (const it of content.items as { str?: string; transform?: number[]; width?: number; height?: number }[]) {
      if (!it.str || !it.str.trim() || !it.transform) continue;
      items.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width ?? 0, h: Math.abs(it.height ?? it.transform[3] ?? 10) });
    }
    // จัดกลุ่มเป็นบรรทัดตามแนวตั้ง (สระ/วรรณยุกต์ไทยบางตัวลอยต่างระดับเล็กน้อย → ยอมคลาดครึ่งความสูงตัวอักษร)
    const rows: { y: number; tol: number; parts: Item[] }[] = [];
    for (const it of items.sort((a, b) => b.y - a.y)) {
      const row = rows.find((r) => Math.abs(r.y - it.y) <= Math.max(r.tol, it.h * 0.5, 2));
      if (row) row.parts.push(it);
      else rows.push({ y: it.y, tol: Math.max(it.h * 0.5, 2), parts: [it] });
    }
    rows.sort((a, b) => b.y - a.y); // บนลงล่าง (แกน y ของ PDF ชี้ขึ้น)
    for (const r of rows) {
      const parts = r.parts.sort((a, b) => a.x - b.x);
      let line = '';
      let end = -Infinity;
      for (const p of parts) {
        // ชิ้นที่ติดกัน (ช่องว่างน้อยกว่า ~ครึ่งตัวอักษร) = คำเดียวกัน ไม่ต้องเว้นวรรค
        line += line && p.x - end > Math.max(1.5, p.h * 0.25) ? ` ${p.str}` : p.str;
        end = p.x + p.w;
      }
      lines.push(line.replace(/\s+/g, ' ').trim());
    }
  }
  return lines;
}
