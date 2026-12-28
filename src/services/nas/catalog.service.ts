import { pool } from '@/lib/db';
import { CACHE_KEYS, invalidateCache } from '@/lib/server-cache';
import { isSystemFolderName, synologyApi } from './synology-api.service';

// นามสกุลรูปที่ sharp ย่อเป็น JPEG ได้ (HEIC จากมือถือ sharp ตัวมาตรฐานอ่านไม่ได้ — ยังไม่รองรับ)
const IMAGE_FILE_RE = /\.(jpe?g|png|webp|gif|tiff?|avif)$/i;
const GEN_FOLDER_RE = /^รุ่น\s*(\d+)$/;

/** ชื่อโฟลเดอร์ที่ใช้เมื่อหาโฟลเดอร์จริงบน NAS ไม่เจอ (รุ่น 32 ไม่มีเว้นวรรค) */
function guessGenFolderName(genNumber: number): string {
  return genNumber === 32 ? 'รุ่น32' : `รุ่น ${genNumber}`;
}

/**
 * สกัดรหัสจากชื่อไฟล์: "6504101302.JPG" → 10 หลัก, "301 (1).JPG" → 3 หลักท้าย
 * ต้องเป็นตัวเลขโดดๆ — เดิม "IMG_1234.JPG" ได้รหัส 123 กลายเป็นรูปของนักศึกษาเลขท้าย 123
 */
function parseCodeFromFilename(name: string, year: number): { studentId: string; personCode: string } {
  const full = name.match(/(?:^|\D)(\d{10})(?!\d)/);
  if (full) return { studentId: full[1], personCode: full[1].slice(-3) };
  const short = name.match(/(?:^|\D)(\d{3})(?!\d)/);
  if (short) return { studentId: `${year}04101${short[1]}`, personCode: short[1] };
  // ไม่มีรหัสในชื่อไฟล์ → personCode ว่าง (หน้าเว็บเว้นว่างไว้ ไม่แต่งเลขขึ้นมาเอง)
  return { studentId: name.replace(/\.[^/.]+$/, ''), personCode: '' };
}

export interface ParsedNasPhoto {
  id: string;
  filename: string;          // e.g. "6504101302.JPG"
  rawPath: string;           // e.g. "รุ่น 28/ธรรมเนียบ/6504101302.JPG"
  studentId: string;         // e.g. "6504101302"
  year: number;              // 65
  yearLabel: string;         // "ปี 2565"
  generationNumber: number;  // 28
  generationLabel: string;   // "รุ่น 28"
  personCode: string;        // "302" — เลข 3 หลักท้ายจากชื่อไฟล์, "" = ชื่อไฟล์ไม่มีรหัส
  subfolder: string;         // "ธรรมเนียบ"
  photoUrl: string;          // "/api/nas/image/..."
  /** รูปตัวอย่างตอนต่อ NAS ไม่ได้ (ไม่มีไฟล์จริง) — ห้ามแท็ก */
  isPlaceholder?: boolean;
}

export interface GenerationSummary {
  generationNumber: number;
  generationLabel: string;
  year: number;
  yearLabel: string;
  totalPhotos: number;
  subfolders: string[];
  quiz: string;
  /** หัวหน้ารุ่น/แอดมินตั้งคำถามปลดล็อกแล้วหรือยัง — ไม่มี = ปลดล็อกไม่ได้ (เติมโดย /api/nas/catalog) */
  hasQuestion?: boolean;
  /** id รุ่นใน ms_generations — ใช้ตั้งคำถามปลดล็อก (เติมโดย /api/nas/catalog, null = ไม่มีรุ่นนี้ใน DB) */
  generationId?: number | null;
}

export class NasCatalogService {
  /**
   * ดึงรายการรูปภาพจริงทั้งหมดจาก Synology NAS สำหรับรุ่นที่เลือก
   * รองรับทุกรูปแบบชื่อไฟล์ (6504101302.JPG, 6704101301 (1).JPG, 301 (1).JPG, IMG_...)
   *
   * ไม่เลือกโฟลเดอร์ = ทุกรูปของรุ่น (รูปที่วางไว้ชั้นแรกของรุ่น + ทุกโฟลเดอร์ย่อย) ·
   * เลือกโฟลเดอร์ = ทุกรูปในโฟลเดอร์นั้นรวมโฟลเดอร์ที่ซ้อนอยู่ข้างใน
   * เดิมรูปหลุดหลายทาง: ไม่เลือกโฟลเดอร์ได้มาแค่โฟลเดอร์เดียวตามลำดับความสำคัญ, อ่านแค่ชั้นเดียว,
   * และตัดรูปมุมกล้องอื่น "(1)", "(2)" ของคนเดียวกันทิ้ง — ตอนนี้แสดงครบทุกไฟล์
   */
  async getPhotosForGeneration(genNumber: number, selectedSubfolder: string = ''): Promise<ParsedNasPhoto[]> {
    const genFolder = await this.resolveGenFolder(genNumber);
    const year = genNumber + 37;
    const baseFolder = selectedSubfolder ? `${genFolder}/${selectedSubfolder}` : genFolder;

    const files = await synologyApi.listFilesRecursive(baseFolder);
    const parsedList: ParsedNasPhoto[] = files
      .filter((f) => IMAGE_FILE_RE.test(f.name))
      .map((f) => {
        const rawPath = [baseFolder, f.relDir, f.name].filter(Boolean).join('/');
        const { studentId, personCode } = parseCodeFromFilename(f.name, year);
        return {
          id: `nas-${genNumber}-${rawPath}`,
          filename: f.name,
          rawPath,
          studentId,
          year,
          yearLabel: `ปี 25${year}`,
          generationNumber: genNumber,
          generationLabel: `รุ่น ${genNumber}`,
          personCode,
          subfolder: [selectedSubfolder, f.relDir].filter(Boolean).join('/'),
          photoUrl: `/api/nas/image?path=${encodeURIComponent(rawPath)}&v=syno`,
        };
      });

    if (parsedList.length > 0) {
      // เรียงตามรหัสนักศึกษา — รูปหลายมุม/หลายโฟลเดอร์ของคนเดียวกันอยู่ติดกัน
      parsedList.sort((a, b) => a.studentId.localeCompare(b.studentId) || a.rawPath.localeCompare(b.rawPath));
      return parsedList;
    }

    // Fallback: หากรุ่นนั้นยังไม่มีไฟล์ภาพบน NAS เลย
    const fallbackList: ParsedNasPhoto[] = [];
    for (let i = 0; i < 24; i++) {
      const pCode = String(301 + i);
      const sId = `${year}04101${pCode}`;
      fallbackList.push({
        id: `nas-${genNumber}-${sId}`,
        filename: `${sId}.jpg`,
        rawPath: `${genFolder}/${sId}.jpg`,
        studentId: sId,
        year,
        yearLabel: `ปี 25${year}`,
        generationNumber: genNumber,
        generationLabel: `รุ่น ${genNumber}`,
        personCode: pCode,
        subfolder: selectedSubfolder,
        photoUrl: `/api/nas/image/${encodeURIComponent(`รุ่น ${genNumber}`)}/${sId}?v=syno`,
        isPlaceholder: true,
      });
    }

    return fallbackList;
  }

  /** โฟลเดอร์รุ่นจริงบนรากของ NAS (เช่น "รุ่น 20", "รุ่น32") — เลขรุ่นซ้ำใช้โฟลเดอร์แรก */
  private async listGenerationFolders(): Promise<{ genNumber: number; folder: string }[]> {
    const rootItems = await synologyApi.listFiles('');
    const folderByNumber = new Map<number, string>();
    for (const item of rootItems) {
      const match = item.isdir ? item.name.match(GEN_FOLDER_RE) : null;
      if (!match) continue;
      const genNumber = parseInt(match[1], 10);
      if (!folderByNumber.has(genNumber)) folderByNumber.set(genNumber, item.name);
    }
    return [...folderByNumber]
      .map(([genNumber, folder]) => ({ genNumber, folder }))
      .sort((a, b) => a.genNumber - b.genNumber);
  }

  /**
   * ชื่อโฟลเดอร์จริงของรุ่นบน NAS — เดิมเดาจากเลขรุ่น ("รุ่น N" ยกเว้น "รุ่น32")
   * ถ้าโฟลเดอร์รุ่นใหม่ตั้งชื่อไม่ตรงแบบที่เดา รูปทั้งรุ่นจะหายไป
   */
  private async resolveGenFolder(genNumber: number): Promise<string> {
    const folders = await this.listGenerationFolders();
    return folders.find((g) => g.genNumber === genNumber)?.folder ?? guessGenFolderName(genNumber);
  }

  /**
   * หารูปทำเนียบของนักศึกษาจากไฟล์จริงใน NAS (ชื่อไฟล์ = รหัสนักศึกษา เช่น "6504101302.JPG")
   * ค้นชั้นแรกของรุ่นก่อน แล้วโฟลเดอร์ทำเนียบ แล้วโฟลเดอร์อื่น (รวมโฟลเดอร์ซ้อน) — ต่อ NAS ไม่ได้/ไม่พบ = null (ไม่ใช้รูปตัวอย่าง)
   */
  async findPortraitPath(studentId: string, genNumber: number): Promise<string | null> {
    if (!/^\d{8,10}$/.test(studentId) || !genNumber) return null;
    const genFolder = await this.resolveGenFolder(genNumber);
    const files = await synologyApi.listFilesRecursive(genFolder);
    const rank = (relDir: string) => (relDir === '' ? 0 : /ธรรมเนียบ|ทำเนียบ/.test(relDir) ? 1 : 2);

    const hit = files
      .filter((f) => IMAGE_FILE_RE.test(f.name) && f.name.toLowerCase().startsWith(studentId))
      .sort((a, b) => rank(a.relDir) - rank(b.relDir))[0];
    return hit ? [genFolder, hit.relDir, hit.name].filter(Boolean).join('/') : null;
  }

  /**
   * ดึงเฉพาะเลขรุ่นที่มีโฟลเดอร์จริงอยู่บน NAS (ไม่ดึงโฟลเดอร์ย่อย/รูปภาพ) สำหรับใช้เป็น
   * ตัวเลือกในดรอปดาวน์ต่างๆ โดยไม่ต้องยิง listFiles ซ้ำต่อรุ่นแบบ getGenerationsSummary
   */
  async getGenerationNumbers(): Promise<number[]> {
    const genNumbers = (await this.listGenerationFolders()).map((g) => g.genNumber);
    await this.syncGenerationsToDatabase(genNumbers);
    return genNumbers;
  }

  /**
   * ดึงโครงสร้างโฟลเดอร์รุ่นและโฟลเดอร์ย่อยทั้งหมดแบบ Real-time จาก Synology NAS
   * ค้นหาโฟลเดอร์รุ่นจริงที่มีอยู่บน NAS เอง (ไม่ hardcode ช่วงรุ่นตายตัวแล้ว) — ถ้า NAS
   * มีการสร้างโฟลเดอร์รุ่นใหม่เพิ่มเข้ามา ระบบจะเจอและซิงค์เข้า lookup_options ให้อัตโนมัติ
   */
  async getGenerationsSummary(): Promise<GenerationSummary[]> {
    const summaries: GenerationSummary[] = [];

    const quizzes: Record<number, string> = {
      20: 'อาจารย์ประจำสาขาของรุ่น 20 คือใคร?',
      21: 'สถานที่จัดค่ายรับน้องของรุ่น 21 คือที่ไหน?',
      22: 'ชื่อประธานรุ่นหรืออาจารย์ที่ปรึกษารุ่น 22 คือใคร?',
      23: 'อาจารย์ที่ปรึกษาของรุ่น 23 ชื่ออะไร?',
      24: 'อาจารย์ที่ปรึกษาหรือสโลแกนรุ่น 24 คืออะไร?',
      25: 'อาจารย์ที่ปรึกษาของรุ่น 25 ชื่ออะไร?',
      26: 'สถานที่จัดสัมมนารุ่น 26 คือที่ใด?',
      27: 'อาจารย์ที่ปรึกษาของรุ่น 27 ชื่ออะไร?',
      28: 'อาจารย์ที่ปรึกษาของรุ่น 28 ชื่ออะไร?',
      29: 'อาจารย์ที่ปรึกษาของรุ่น 29 ชื่ออะไร?',
      30: 'อาจารย์ที่ปรึกษาของรุ่น 30 ชื่ออะไร?',
      31: 'อาจารย์ที่ปรึกษาของรุ่น 31 ชื่ออะไร?',
      32: 'อาจารย์ที่ปรึกษาของรุ่น 32 คือใคร?',
    };

    // ค้นหาโฟลเดอร์รุ่นจริงทั้งหมดที่มีอยู่บนรากของ NAS (เช่น "รุ่น 20", "รุ่น32")
    const genFolders = await this.listGenerationFolders();

    // ซิงค์รุ่นที่เจอจริงเข้า lookup_options ให้ครบ (สร้างเฉพาะรุ่นที่ยังไม่มี ไม่แตะรุ่นเดิม)
    await this.syncGenerationsToDatabase(genFolders.map((g) => g.genNumber));

    for (const { genNumber: gen, folder } of genFolders) {
      const year = gen + 37;

      // ดึงโฟลเดอร์ย่อยจริง
      const subItems = await synologyApi.listFiles(folder);
      const subfolderNames = subItems.filter((i) => i.isdir && !isSystemFolderName(i.name)).map((i) => i.name);

      summaries.push({
        generationNumber: gen,
        generationLabel: `รุ่น ${gen}`,
        year,
        yearLabel: `ปี 25${year}`,
        totalPhotos: 24,
        subfolders: subfolderNames,
        quiz: quizzes[gen] || `อาจารย์ที่ปรึกษาของรุ่น ${gen} ชื่ออะไร?`,
      });
    }

    return summaries;
  }

  /**
   * สร้างรายการรุ่นใน ms_generations ให้ครบตามโฟลเดอร์จริงบน NAS
   * (WHERE NOT EXISTS เทียบ label กันซ้ำกับรุ่นที่สร้างจากหน้าสมัครด้วยรหัสอื่น)
   */
  private async syncGenerationsToDatabase(genNumbers: number[]): Promise<void> {
    if (genNumbers.length === 0) return;
    // คำสั่งเดียวทุกรุ่น (เดิม INSERT ทีละรุ่นในลูป ทุกครั้งที่โหลดแคตตาล็อก)
    try {
      const { rowCount } = await pool.query(
        `INSERT INTO ms_generations (code, label, gen_number)
         SELECT 'gen-' || g, 'รุ่น ' || g, g
         FROM (SELECT DISTINCT unnest($1::int[]) AS g) gens
         WHERE NOT EXISTS (
           SELECT 1 FROM ms_generations m WHERE m.label = 'รุ่น ' || g OR m.code = 'gen-' || g OR m.gen_number = g
         )`,
        [genNumbers]
      );
      if (rowCount) invalidateCache(CACHE_KEYS.generations); // มีรุ่นใหม่จาก NAS → ตัวเลือกรุ่นต้องเห็นทันที
    } catch (err) {
      console.error('[NasCatalogService] syncGenerationsToDatabase error:', err);
    }
  }
}

export const nasCatalogService = new NasCatalogService();
