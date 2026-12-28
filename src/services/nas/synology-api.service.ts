/**
 * Synology DSM WebAPI Client สำหรับเชื่อมต่อกับ nas.csmju.com
 */
import sharp from 'sharp';
import { LRUCache } from 'lru-cache';

const NAS_HOST = process.env.NAS_BASE_URL || 'https://nas.csmju.com';
// ไฟล์ต้นฉบับบน NAS เป็นรูปถ่ายจริงความละเอียดสูง (พบว่าบางไฟล์ ~6000x4000px, ~5MB)
// ย่อขนาดก่อนส่งให้เว็บเสมอ (ทั้ง grid และ lightbox) ลดเวลาโหลดได้มาก โดยยังคมชัดพอสำหรับจอทั่วไป
const DISPLAY_MAX_WIDTH = 1200;
const DISPLAY_JPEG_QUALITY = 80;
let cachedSid = process.env.NAS_SYNOLOGY_SID || '';
let sidExpiresAt = 0;
let loginPromise: Promise<string | null> | null = null;

// LRU Cache สำหรับเก็บรูปที่ดาวน์โหลดมาแล้ว — มีขีดจำกัดไม่ให้ memory บวมและ crash
// max: 200 รูป, maxSize: 500MB รวม, TTL: 2 ชั่วโมง (ตรงกับอายุ SID)
const imageBufferCache = new LRUCache<string, { buffer: ArrayBuffer; contentType: string }>({
  max: 200,
  maxSize: 500 * 1024 * 1024,                    // 500 MB
  sizeCalculation: (v) => v.buffer.byteLength,
  ttl: 1000 * 60 * 60 * 2,                       // 2 ชั่วโมง
});

export type NasListItem = { name: string; path: string; isdir: boolean };
/** ไฟล์จาก listFilesRecursive — relDir = โฟลเดอร์ย่อยนับจากโฟลเดอร์ที่สั่งไล่ ('' = อยู่ชั้นแรก) */
export type NasTreeFile = NasListItem & { relDir: string };
type NasImage = { buffer: ArrayBuffer; contentType: string };
type SynoListResponse = {
  success?: boolean;
  data?: { files?: { name: string; path: string; isdir?: boolean }[]; total?: number };
  error?: { code?: number };
};

const NAS_ROOT = '/studio/ธรรมเนียบรุ่น 20 - ปัจจุบัน';

// แคชรายการไฟล์ในโฟลเดอร์ NAS — หน้าคลังภาพไล่ list หลายโฟลเดอร์ต่อคำขอ (เดิม /api/nas/catalog ~1.4 วิ)
// โฟลเดอร์รูปรุ่นแทบไม่เปลี่ยน: เก็บ 10 นาที (เพิ่มรูปบน NAS แล้วจะเห็นในเว็บภายใน 10 นาที) · เก็บเฉพาะผลที่สำเร็จ
// แคชอยู่ในหน่วยความจำของ process นี้ — ถ้ารันหลายเครื่องแต่ละเครื่องมีแคชของตัวเอง (ไม่ผิด แค่ได้ประโยชน์น้อยลง)
const NAS_LIST_TTL_MS = 10 * 60 * 1000;
// ต่อ NAS ปกติตอบใน ~0.2 วิ (วัด 21 ธ.ค. 2569) — รอนานสุด 5 วิ แล้วถือว่าต่อไม่ได้ หน้าเว็บจะได้ไม่ค้าง
const NAS_LIST_TIMEOUT_MS = 5000;
// FileStation.List ตอบทีละหน้า — ขอหน้าละ 1000 แล้วไล่ offset จนครบ total (เดิมยิงครั้งเดียว ไม่ดู total)
const NAS_LIST_PAGE_SIZE = 1000;
const NAS_LIST_MAX_PAGES = 50;
// ไล่โฟลเดอร์ซ้อนลึกสุดกี่ชั้น และ list พร้อมกันกี่โฟลเดอร์ (ไม่ยิง NAS ทีเดียวเป็นสิบคำขอ)
const NAS_TREE_MAX_DEPTH = 4;
const NAS_TREE_CONCURRENCY = 4;
// ไฟล์ต้นฉบับ ~5MB ขึ้นไป และหน้า grid ขอทีละ 20 รูปพร้อมกัน — 15 วิเดิมไม่พอ รูปที่โหลดไม่ทันกลายเป็นรูปสำรอง
const NAS_DOWNLOAD_TIMEOUT_MS = 30_000;
// error code ของ Synology ที่แปลว่า session ใช้ไม่ได้แล้ว (106 หมดเวลา, 107 ถูก login ซ้อน, 119 ไม่พบ SID)
// เดิมแอปถือ SID ไว้ 2 ชม. ตายตัว ถ้า NAS ตัด session ก่อน ทุกโฟลเดอร์ list ได้ [] และทุกรูปโหลดไม่ขึ้นจนครบ 2 ชม.
const NAS_SESSION_ERROR_CODES = new Set([106, 107, 119]);
const NAS_NOT_FOUND_CODE = 408;
const listCache = new LRUCache<string, NasListItem[]>({ max: 500, ttl: NAS_LIST_TTL_MS });
const listInflight = new Map<string, Promise<NasListItem[]>>();
const downloadInflight = new Map<string, Promise<NasImage | null>>();

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  avif: 'image/avif',
};

function imageMimeFromPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return IMAGE_MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

function joinNasPath(...parts: string[]): string {
  return parts.filter(Boolean).join('/');
}

/** โฟลเดอร์ระบบของ Synology (@eaDir, #recycle) และโฟลเดอร์ซ่อน — ไม่ใช่อัลบั้มรูป */
export function isSystemFolderName(name: string): boolean {
  return /^[@#.]/.test(name);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * path ที่ client ส่งมา (?path=, ?sub=, album) ต้องอยู่ใต้โฟลเดอร์ธรรมเนียบรุ่นเท่านั้น —
 * ปฏิเสธ segment ".." / "." / backslash / control char ที่ใช้ไต่ออกไปโฟลเดอร์อื่นบน NAS
 * (บัญชี NAS ของแอปเห็นทั้ง share /studio ไม่ใช่แค่โฟลเดอร์ธรรมเนียบ)
 */
export function isSafeNasRelativePath(relativePath: string): boolean {
  if (/[\\\u0000-\u001f]/.test(relativePath)) return false;
  return relativePath.split('/').every((seg) => seg !== '..' && seg !== '.');
}

export class SynologyApiService {
  /**
   * เข้าสู่ระบบ Synology DSM WebAPI เพื่อรับ _sid (Single-flight mutex)
   */
  async getSessionId(): Promise<string | null> {
    const now = Date.now();
    if (cachedSid && now < sidExpiresAt) {
      return cachedSid;
    }

    if (loginPromise) {
      return loginPromise;
    }

    const username = process.env.NAS_USERNAME;
    const password = process.env.NAS_PASSWORD;

    if (!username || !password) {
      return null;
    }

    loginPromise = (async () => {
      try {
        const loginUrl = `${NAS_HOST}/webapi/entry.cgi?api=SYNO.API.Auth&version=7&method=login&account=${encodeURIComponent(
          username
        )}&passwd=${encodeURIComponent(password)}&session=FileStation&format=sid`;

        const res = await fetch(loginUrl, { signal: AbortSignal.timeout(NAS_LIST_TIMEOUT_MS) });
        const data = await res.json();

        if (data.success && data.data?.sid) {
          cachedSid = data.data.sid;
          sidExpiresAt = Date.now() + 1000 * 60 * 60 * 2; // แคชไว้ 2 ชั่วโมง
          return cachedSid;
        }
      } catch {
        // ไม่ log err.message ตรงๆ เพราะข้อความ error บางกรณี (เช่น URL parse ผิด) จะมี
        // NAS_PASSWORD ฝังอยู่ใน loginUrl ทำให้รหัสผ่านหลุดไปอยู่ใน log แบบ plaintext
        console.warn('[SynologyApiService] Login failed (network or auth error)');
      } finally {
        loginPromise = null;
      }
      return null;
    })();

    return loginPromise;
  }

  /** NAS ตัด session ก่อนครบเวลาที่แคชไว้ — ล้าง SID นี้ทิ้ง รอบถัดไปจะ login ใหม่ (single-flight เดิม) */
  private invalidateSession(sid: string): void {
    if (cachedSid === sid) {
      cachedSid = '';
      sidExpiresAt = 0;
    }
  }

  /**
   * ดึงไฟล์รูปภาพจริงจาก FileStation: /studio/ธรรมเนียบรุ่น 20 - ปัจจุบัน/...
   * มี In-Memory Caching และ Retry
   */
  async downloadFile(relativePath: string): Promise<NasImage | null> {
    const cleanRelPath = relativePath.replace(/^\/+/, '');
    if (!isSafeNasRelativePath(cleanRelPath)) return null;

    const cached = imageBufferCache.get(cleanRelPath);
    if (cached) return cached;

    // grid กับ lightbox (หรือหลายคน) ขอรูปเดียวกันพร้อมกัน → ดาวน์โหลดจาก NAS ครั้งเดียว
    const pending = downloadInflight.get(cleanRelPath);
    if (pending) return pending;
    const p = this.downloadFromNas(cleanRelPath).finally(() => downloadInflight.delete(cleanRelPath));
    downloadInflight.set(cleanRelPath, p);
    return p;
  }

  private async downloadFromNas(cleanRelPath: string): Promise<NasImage | null> {
    const fullSynoPath = `${NAS_ROOT}/${cleanRelPath}`;

    for (let attempt = 0; attempt < 2; attempt++) {
      const sid = await this.getSessionId();
      let downloadUrl = `${NAS_HOST}/webapi/entry.cgi?api=SYNO.FileStation.Download&version=2&method=download&path=${encodeURIComponent(
        fullSynoPath
      )}&mode=open`;
      if (sid) {
        downloadUrl += `&_sid=${sid}`;
      }

      try {
        const res = await fetch(downloadUrl, {
          method: 'GET',
          headers: {
            'User-Agent': 'CSMJU-Alumni-App/1.0',
          },
          signal: AbortSignal.timeout(NAS_DOWNLOAD_TIMEOUT_MS),
        });

        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        // Synology ตอบ error เป็น JSON (บางรุ่นส่ง content-type เป็น text/plain) — นอกนั้นคือตัวไฟล์
        const isErrorBody = contentType.includes('json') || contentType.startsWith('text/');

        if (res.ok && !isErrorBody) {
          const originalBuffer = await res.arrayBuffer();
          if (originalBuffer.byteLength > 0) {
            // บางไฟล์ NAS ส่ง content-type เป็น application/octet-stream — เดิมถูกทิ้งเพราะไม่ขึ้นต้นด้วย image/
            const sourceType = contentType.startsWith('image/') ? contentType : imageMimeFromPath(cleanRelPath);
            const result = await this.toDisplaySize(originalBuffer, sourceType);
            imageBufferCache.set(cleanRelPath, result);
            return result;
          }
        } else if (isErrorBody) {
          const body = (await res.json().catch(() => null)) as SynoListResponse | null;
          const errorCode = body?.error?.code;
          if (errorCode === NAS_NOT_FOUND_CODE) return null; // ไม่มีไฟล์นี้จริง ลองซ้ำก็ไม่เจอ
          if (sid && errorCode !== undefined && NAS_SESSION_ERROR_CODES.has(errorCode)) {
            this.invalidateSession(sid);
            continue; // login ใหม่แล้วลองอีกรอบทันที
          }
        }
      } catch {
        // timeout / network — รอสักครู่แล้วลองอีกครั้ง
      }

      if (attempt === 0) {
        await sleep(400);
      }
    }

    return null;
  }

  /**
   * ย่อขนาดรูปให้เหมาะกับการแสดงบนเว็บ (ไฟล์ต้นฉบับบน NAS มักเป็นรูปความละเอียดสูง
   * ระดับกล้อง DSLR เช่น 6000x4000px ~5MB ต่อไฟล์ ซึ่งใหญ่เกินไปมากสำหรับ grid/lightbox)
   * ถ้า resize พลาดด้วยเหตุใดก็ตาม ส่งต้นฉบับกลับไปแทน ไม่ทำให้รูปหายไปเลย
   */
  private async toDisplaySize(
    originalBuffer: ArrayBuffer,
    contentType: string
  ): Promise<{ buffer: ArrayBuffer; contentType: string }> {
    try {
      const resized = await sharp(Buffer.from(originalBuffer))
        .rotate() // หมุนตาม EXIF orientation ก่อน resize
        .resize({ width: DISPLAY_MAX_WIDTH, withoutEnlargement: true })
        .jpeg({ quality: DISPLAY_JPEG_QUALITY })
        .toBuffer();
      // Buffer ของ Node อาจใช้ shared memory pool ภายใน ทำให้ resized.buffer เป็น
      // SharedArrayBuffer ซึ่ง NextResponse ส่งเป็น body ไม่ได้ถูกต้อง (จะได้ "[object SharedArrayBuffer]"
      // เป็น body แทนรูปจริง) — Uint8Array.from() คัดลอกไปยัง ArrayBuffer ใหม่ที่ไม่ใช่ shared pool เสมอ
      const freshArrayBuffer = Uint8Array.from(resized).buffer;
      return { buffer: freshArrayBuffer, contentType: 'image/jpeg' };
    } catch (err) {
      console.warn('[SynologyApiService] resize failed, serving original:', (err as Error).message);
      return { buffer: originalBuffer, contentType };
    }
  }

  /**
   * สแกนอ่านรายการไฟล์จริงจากโฟลเดอร์บน NAS
   */
  async listFiles(subfolder: string = ''): Promise<NasListItem[]> {
    if (!isSafeNasRelativePath(subfolder)) return [];
    const cached = listCache.get(subfolder);
    if (cached) return cached;
    // หลายคำขอถามโฟลเดอร์เดียวกันพร้อมกัน → ยิง NAS ครั้งเดียว
    const pending = listInflight.get(subfolder);
    if (pending) return pending;
    const p = this.listFilesFromNas(subfolder).finally(() => listInflight.delete(subfolder));
    listInflight.set(subfolder, p);
    return p;
  }

  /**
   * ไล่ไฟล์ทุกชั้นใต้โฟลเดอร์ (รวมโฟลเดอร์ซ้อน เช่น ธรรมเนียบ/ชาย) — เดิมอ่านแค่ชั้นเดียว
   * รูปที่อยู่ในโฟลเดอร์ซ้อนจึงไม่ถูกดึงมาแสดง · ข้ามโฟลเดอร์ระบบของ Synology
   */
  async listFilesRecursive(folder: string): Promise<NasTreeFile[]> {
    const files: NasTreeFile[] = [];
    let level = [''];

    for (let depth = 0; depth <= NAS_TREE_MAX_DEPTH && level.length > 0; depth++) {
      const next: string[] = [];
      for (let i = 0; i < level.length; i += NAS_TREE_CONCURRENCY) {
        const chunk = level.slice(i, i + NAS_TREE_CONCURRENCY);
        const listings = await Promise.all(chunk.map((relDir) => this.listFiles(joinNasPath(folder, relDir))));
        listings.forEach((items, idx) => {
          const relDir = chunk[idx];
          for (const item of items) {
            if (!item.isdir) files.push({ ...item, relDir });
            else if (!isSystemFolderName(item.name)) next.push(joinNasPath(relDir, item.name));
          }
        });
      }
      level = next;
    }

    return files;
  }

  private async listFilesFromNas(subfolder: string): Promise<NasListItem[]> {
    const folderPath = subfolder ? `${NAS_ROOT}/${subfolder.replace(/^\/+/, '')}` : NAS_ROOT;

    for (let attempt = 0; attempt < 2; attempt++) {
      const sid = await this.getSessionId();
      if (!sid) return [];

      const result = await this.listAllPages(folderPath, sid);
      if (result.items) {
        listCache.set(subfolder, result.items);
        return result.items;
      }
      if (result.errorCode === NAS_NOT_FOUND_CODE) return []; // ไม่มีโฟลเดอร์นี้จริง
      if (result.errorCode !== undefined && NAS_SESSION_ERROR_CODES.has(result.errorCode)) {
        this.invalidateSession(sid); // login ใหม่แล้วลองอีกรอบ
      } else if (attempt === 0) {
        await sleep(400); // timeout / network — ลองอีกครั้ง แทนที่จะให้ทั้งโฟลเดอร์หายไปจากหน้าเว็บ
      }
    }

    return [];
  }

  /** ไล่ทุกหน้าของ FileStation.List — ครบทุกหน้าได้ items, พลาดได้ errorCode (undefined = network/timeout) */
  private async listAllPages(folderPath: string, sid: string): Promise<{ items?: NasListItem[]; errorCode?: number }> {
    const items: NasListItem[] = [];

    for (let page = 0; page < NAS_LIST_MAX_PAGES; page++) {
      const listUrl = `${NAS_HOST}/webapi/entry.cgi?api=SYNO.FileStation.List&version=2&method=list&folder_path=${encodeURIComponent(
        folderPath
      )}&offset=${items.length}&limit=${NAS_LIST_PAGE_SIZE}&_sid=${sid}`;

      let data: SynoListResponse;
      try {
        const res = await fetch(listUrl, { signal: AbortSignal.timeout(NAS_LIST_TIMEOUT_MS) });
        data = (await res.json()) as SynoListResponse;
      } catch {
        return {};
      }

      const files = data.data?.files;
      if (!data.success || !Array.isArray(files)) return { errorCode: data.error?.code };

      for (const f of files) {
        items.push({ name: f.name, path: f.path, isdir: !!f.isdir });
      }

      const total = Number(data.data?.total);
      if (files.length === 0 || !Number.isFinite(total) || items.length >= total) break;
    }

    return { items };
  }
}

export const synologyApi = new SynologyApiService();
