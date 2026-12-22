import { pool } from '@/lib/db';
import { CACHE_KEYS, invalidateCache } from '@/lib/server-cache';
import { synologyApi } from './synology-api.service';

export interface ParsedNasPhoto {
  id: string;
  filename: string;          // e.g. "6504101302.JPG"
  rawPath: string;           // e.g. "รุ่น 28/ธรรมเนียบ/6504101302.JPG"
  studentId: string;         // e.g. "6504101302"
  year: number;              // 65
  yearLabel: string;         // "ปี 2565"
  generationNumber: number;  // 28
  generationLabel: string;   // "รุ่น 28"
  personCode: string;        // "302"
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
   * รองรับทุกโฟลเดอร์ย่อย และทุกรูปแบบชื่อไฟล์ (6504101302.JPG, 6704101301 (1).JPG, 301 (1).JPG, IMG_...)
   */
  async getPhotosForGeneration(genNumber: number, selectedSubfolder: string = ''): Promise<ParsedNasPhoto[]> {
    const genFolder = genNumber === 32 ? 'รุ่น32' : `รุ่น ${genNumber}`;
    const year = genNumber + 37;

    // 1. ดึงโครงสร้างโฟลเดอร์และไฟล์จาก NAS
    const directItems = await synologyApi.listFiles(genFolder);
    const subfolders = directItems.filter((i) => i.isdir).map((i) => i.name);

    let targetFiles: { name: string; subfolder: string; rawRelPath: string }[] = [];

    // ถ้าผู้ใช้เลือกโฟลเดอร์ย่อยเฉพาะ
    if (selectedSubfolder) {
      const subItems = await synologyApi.listFiles(`${genFolder}/${selectedSubfolder}`);
      const imageFiles = subItems.filter((f) => !f.isdir && /\.(jpg|jpeg|png|webp)$/i.test(f.name));
      targetFiles = imageFiles.map((f) => ({
        name: f.name,
        subfolder: selectedSubfolder,
        rawRelPath: `${genFolder}/${selectedSubfolder}/${f.name}`,
      }));
    } else {
      // ดึงไฟล์ในโฟลเดอร์รากของรุ่นนั้นก่อน
      const directImages = directItems.filter((f) => !f.isdir && /\.(jpg|jpeg|png|webp)$/i.test(f.name));
      
      // ถ้ามีไฟล์ที่ตั้งชื่อด้วยรหัสนักศึกษาโดยตรง (เช่น รุ่น 20, รุ่น 30, รุ่น 31)
      const studentDirectImages = directImages.filter((f) => /\d{3}/.test(f.name));
      if (studentDirectImages.length > 0) {
        targetFiles = studentDirectImages.map((f) => ({
          name: f.name,
          subfolder: '',
          rawRelPath: `${genFolder}/${f.name}`,
        }));
      } else {
        // ค้นหาในโฟลเดอร์ย่อยที่สำคัญตามลำดับความสำคัญ
        const prioritySubfolders = [
          `${genNumber}_ชุดครุย`,
          'ชุดครุย',
          'รูปหน้าตรง',
          'รูปนศ',
          'ธรรมเนียบ',
          'รูปบัตร นศ. ' + genNumber,
          'ทางการ',
          'Free',
          'ถ่ายรูปหมู่',
        ];

        let foundSubfolder = '';
        for (const pref of prioritySubfolders) {
          const matchedSub = subfolders.find((s) => s.toLowerCase() === pref.toLowerCase() || s.includes(pref));
          if (matchedSub) {
            const subItems = await synologyApi.listFiles(`${genFolder}/${matchedSub}`);
            const images = subItems.filter((f) => !f.isdir && /\.(jpg|jpeg|png|webp)$/i.test(f.name));
            if (images.length > 0) {
              foundSubfolder = matchedSub;
              targetFiles = images.map((f) => ({
                name: f.name,
                subfolder: matchedSub,
                rawRelPath: `${genFolder}/${matchedSub}/${f.name}`,
              }));
              break;
            }
          }
        }

        // ถ้ายังไม่เจอ ให้ดึงไฟล์จากโฟลเดอร์ย่อยแรกที่มีรูป
        if (targetFiles.length === 0) {
          for (const sub of subfolders) {
            const subItems = await synologyApi.listFiles(`${genFolder}/${sub}`);
            const images = subItems.filter((f) => !f.isdir && /\.(jpg|jpeg|png|webp)$/i.test(f.name));
            if (images.length > 0) {
              targetFiles = images.map((f) => ({
                name: f.name,
                subfolder: sub,
                rawRelPath: `${genFolder}/${sub}/${f.name}`,
              }));
              break;
            }
          }
        }
      }
    }

    // 2. แปลงรายการไฟล์จริงเป็น ParsedNasPhoto
    if (targetFiles.length > 0) {
      const seenCodes = new Set<string>();
      const parsedList: ParsedNasPhoto[] = [];

      for (const item of targetFiles) {
        // สกัดตัวเลขรหัสจากชื่อไฟล์ เช่น "6504101302.JPG", "6704101301 (1).JPG", "301 (1).JPG"
        const digitsMatch = item.name.match(/(\d{10})/); // รหัส 10 หลัก
        const shortMatch = item.name.match(/(\d{3})/);    // รหัส 3 ตัวท้าย

        let studentId = '';
        let personCode = '';

        if (digitsMatch) {
          studentId = digitsMatch[1];
          personCode = studentId.slice(-3);
        } else if (shortMatch) {
          personCode = shortMatch[1];
          studentId = `${year}04101${personCode}`;
        } else {
          studentId = item.name.replace(/\.[^/.]+$/, '');
          personCode = '000';
        }

        // ข้ามไฟล์ซ้ำที่เป็นมุมกล้องอื่น (1), (2), (3) ในการ์ดหลัก
        const dedupeKey = `${personCode}-${item.name.replace(/\s*\(\d+\)/, '')}`;
        if (personCode !== '000' && seenCodes.has(dedupeKey)) {
          continue;
        }
        if (personCode !== '000') {
          seenCodes.add(dedupeKey);
        }

        const photoUrl = `/api/nas/image?path=${encodeURIComponent(item.rawRelPath)}&v=syno`;

        parsedList.push({
          id: `nas-${genNumber}-${item.rawRelPath}`,
          filename: item.name,
          rawPath: item.rawRelPath,
          studentId,
          year,
          yearLabel: `ปี 25${year}`,
          generationNumber: genNumber,
          generationLabel: `รุ่น ${genNumber}`,
          personCode,
          subfolder: item.subfolder,
          photoUrl,
        });
      }

      // เรียงลำดับตามรหัสนักศึกษา
      parsedList.sort((a, b) => a.studentId.localeCompare(b.studentId));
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

  /**
   * ดึงเฉพาะเลขรุ่นที่มีโฟลเดอร์จริงอยู่บน NAS (ไม่ดึงโฟลเดอร์ย่อย/รูปภาพ) สำหรับใช้เป็น
   * ตัวเลือกในดรอปดาวน์ต่างๆ โดยไม่ต้องยิง listFiles ซ้ำต่อรุ่นแบบ getGenerationsSummary
   */
  /**
   * หารูปทำเนียบของนักศึกษาจากไฟล์จริงใน NAS (ชื่อไฟล์ = รหัสนักศึกษา เช่น "6504101302.JPG")
   * ค้นในโฟลเดอร์ทำเนียบก่อน แล้วค่อยโฟลเดอร์อื่นของรุ่น — ต่อ NAS ไม่ได้/ไม่พบ = null (ไม่ใช้รูปตัวอย่าง)
   */
  async findPortraitPath(studentId: string, genNumber: number): Promise<string | null> {
    if (!/^\d{8,10}$/.test(studentId) || !genNumber) return null;
    const genFolder = `รุ่น ${genNumber}`;
    const matches = (name: string) => /\.(jpe?g|png|webp)$/i.test(name) && name.toLowerCase().startsWith(studentId);

    const items = await synologyApi.listFiles(genFolder);
    const direct = items.find((i) => !i.isdir && matches(i.name));
    if (direct) return `${genFolder}/${direct.name}`;

    const folders = items
      .filter((i) => i.isdir)
      .map((i) => i.name)
      .sort((a, b) => Number(/ธรรมเนียบ|ทำเนียบ/.test(b)) - Number(/ธรรมเนียบ|ทำเนียบ/.test(a)));
    for (const folder of folders) {
      const files = await synologyApi.listFiles(`${genFolder}/${folder}`);
      const hit = files.find((f) => !f.isdir && matches(f.name));
      if (hit) return `${genFolder}/${folder}/${hit.name}`;
    }
    return null;
  }

  async getGenerationNumbers(): Promise<number[]> {
    const rootItems = await synologyApi.listFiles('');
    const genNumbers = rootItems
      .filter((i) => i.isdir)
      .map((i) => {
        const match = i.name.match(/^รุ่น\s*(\d+)$/);
        return match ? parseInt(match[1], 10) : null;
      })
      .filter((n): n is number => n !== null)
      .sort((a, b) => a - b);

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
    const rootItems = await synologyApi.listFiles('');
    const genNumbers = rootItems
      .filter((i) => i.isdir)
      .map((i) => {
        const match = i.name.match(/^รุ่น\s*(\d+)$/);
        return match ? parseInt(match[1], 10) : null;
      })
      .filter((n): n is number => n !== null)
      .sort((a, b) => a - b);

    // ซิงค์รุ่นที่เจอจริงเข้า lookup_options ให้ครบ (สร้างเฉพาะรุ่นที่ยังไม่มี ไม่แตะรุ่นเดิม)
    await this.syncGenerationsToDatabase(genNumbers);

    for (const gen of genNumbers) {
      const genName = gen === 32 ? 'รุ่น32' : `รุ่น ${gen}`;
      const year = gen + 37;

      // ดึงโฟลเดอร์ย่อยจริง
      const subItems = await synologyApi.listFiles(genName);
      const subfolderNames = subItems.filter((i) => i.isdir).map((i) => i.name);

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
