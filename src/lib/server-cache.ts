import { LRUCache } from 'lru-cache';

/**
 * แคชในหน่วยความจำ (ฝั่งเซิร์ฟเวอร์) สำหรับข้อมูลที่อ่านบ่อยแต่แทบไม่เปลี่ยน เช่น รายชื่อจังหวัด/รุ่น/หมวดหมู่
 * - ทุกค่ามีเวลาหมดอายุ (ttlMs) และล้างทันทีด้วย invalidateCache(key) ตอนที่โค้ดแก้ข้อมูลนั้น
 * - หลายคำขอที่ขอ key เดียวกันพร้อมกันตอนแคชว่าง → ถามฐานข้อมูลครั้งเดียว
 * - อยู่ใน process เดียว: ถ้ารันแอปหลายเครื่อง/หลาย container การล้างแคชไม่ข้ามเครื่อง
 *   (เครื่องอื่นเห็นค่าใหม่เมื่อหมดอายุ) → ตอนขยายเป็นหลายเครื่องควรย้ายไป Redis
 */
const store = new LRUCache<string, { value: unknown }>({ max: 500 });
const inflight = new Map<string, Promise<unknown>>();

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit) return hit.value as T;
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;
  const p = load()
    .then((value) => {
      store.set(key, { value }, { ttl: ttlMs });
      return value;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function invalidateCache(key: string): void {
  store.delete(key);
}

/** key ที่ใช้หลายไฟล์ — ประกาศไว้ที่เดียวกันพิมพ์ผิด */
export const CACHE_KEYS = {
  generations: 'lookup:generations',
  locations: 'lookup:locations',
  careerTypes: 'lookup:career-types',
  postCategoryOptions: (adminOnly: boolean) => `feed:category-options:${adminOnly ? 'admin' : 'member'}`,
} as const;
