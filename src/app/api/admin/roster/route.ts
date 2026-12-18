import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import {
  classifyRosterStatus,
  parseRosterLines,
  rosterService,
  ROSTER_NOTE_CODES,
  sanitizeRosterRows,
} from '@/modules/admin/services/roster.service';
import { extractPdfLines } from '@/modules/admin/services/roster-pdf';

/**
 * นำเข้ารายชื่อนักศึกษาทางการ (PDF จาก edu.mju.ac.th) — แอดมินเท่านั้น
 * GET  → สรุปรายชื่อที่นำเข้าแล้วรายปีเข้า
 * POST (multipart, ไฟล์ละครั้ง — nginx จำกัด body 1MB) → อ่าน PDF แล้วคืนตัวอย่าง ยังไม่บันทึก
 * PUT  { rows, sources } → บันทึกรายชื่อ + แก้สถานะสมาชิกที่รหัสตรงกัน
 */

const MAX_PDF_BYTES = 900 * 1024;

async function requireAdmin() {
  const user = await getCurrentUser();
  return user && user.role === 'admin' ? user : null;
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    return NextResponse.json({ success: true, years: await rosterService.summary() });
  } catch (err) {
    console.error('[API /api/admin/roster GET]', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'โหลดรายชื่อไม่สำเร็จ') }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) return NextResponse.json({ error: 'กรุณาเลือกไฟล์ PDF' }, { status: 400 });
    if (file.size > MAX_PDF_BYTES) return NextResponse.json({ error: 'ไฟล์ใหญ่เกิน 900KB — อัปโหลดทีละปี' }, { status: 400 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) {
      return NextResponse.json({ error: 'ไฟล์นี้ไม่ใช่ PDF' }, { status: 400 });
    }
    let lines: string[];
    try {
      lines = await extractPdfLines(bytes);
    } catch {
      return NextResponse.json({ error: 'อ่านไฟล์ PDF ไม่ได้' }, { status: 400 });
    }
    const parsed = parseRosterLines(lines);
    const { matched, changes } = await rosterService.previewChanges(parsed.rows);
    const studying = parsed.rows.filter((r) => classifyRosterStatus(r.statusCode) === 'studying').length;
    const notes = parsed.rows
      .filter((r) => r.statusCode !== null && ROSTER_NOTE_CODES[r.statusCode])
      .map((r) => ({ studentId: r.studentId, note: ROSTER_NOTE_CODES[r.statusCode as number] }));
    return NextResponse.json({
      success: true,
      fileName: file.name,
      entryYearBE: parsed.entryYearBE,
      program: parsed.program,
      warnings: parsed.warnings,
      total: parsed.rows.length,
      studying,
      alumni: parsed.rows.length - studying,
      matched,
      changes,
      notes,
      rows: parsed.rows,
    });
  } catch (err) {
    console.error('[API /api/admin/roster POST]', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'อ่านรายชื่อไม่สำเร็จ') }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const body = await req.json();
    const rows = sanitizeRosterRows(body?.rows);
    if (rows.length === 0) return NextResponse.json({ error: 'ไม่มีรายชื่อให้บันทึก' }, { status: 400 });
    const sources: Record<number, string | null> = {};
    if (body?.sources && typeof body.sources === 'object') {
      for (const [y, label] of Object.entries(body.sources)) {
        if (/^\d{4}$/.test(y)) sources[Number(y)] = typeof label === 'string' ? label.slice(0, 160) : null;
      }
    }
    const result = await rosterService.apply(rows, admin.id, sources);
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error('[API /api/admin/roster PUT]', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'บันทึกรายชื่อไม่สำเร็จ') }, { status: 500 });
  }
}
