import { Pool, type PoolClient } from 'pg';

// ต้องติดตั้งก่อนใช้งาน: npm install pg && npm install -D @types/pg
// แล้วตั้งค่า DATABASE_URL ใน .env.local ให้ตรงกับ docker-compose.yml (ดู .env.example)
//
// ฟังก์ชัน query ของแต่ละโดเมนถูกย้ายไปอยู่ใน service ของแต่ละ module แล้ว
// (เช่น src/modules/feed/services/feed.service.ts, src/modules/gallery/services/gallery.service.ts ฯลฯ)
// ไฟล์นี้เหลือหน้าที่เดียวคือ export `pool` ให้ service/route ต่างๆ ใช้ร่วมกัน

declare global {
  // กัน Next.js dev-mode สร้าง pool ใหม่ทุกครั้งที่ hot-reload
  // eslint-disable-next-line no-var
  var _alumniPool: Pool | undefined;
}

// คำสั่ง SQL ที่ช้ากว่านี้ (ms) จะถูก log ไว้หาจุดช้า — ปรับได้ด้วย SLOW_QUERY_MS
const SLOW_QUERY_MS = Number(process.env.SLOW_QUERY_MS) || 200;

/**
 * จับเวลาทุกคำสั่งที่วิ่งผ่าน connection นี้ (pool.query ก็เรียก client.query ข้างใน จึงครอบที่ client จุดเดียว)
 * log เฉพาะข้อความ SQL (ตัดเหลือ 160 ตัวอักษร) ไม่ log ค่าพารามิเตอร์ — อาจมีข้อมูลส่วนตัว/รหัสผ่าน
 */
function timeQueries(client: PoolClient) {
  const c = client as PoolClient & { __timed?: boolean };
  if (c.__timed) return;
  c.__timed = true;
  const original = c.query.bind(c) as (...args: unknown[]) => unknown;
  (c as unknown as { query: (...args: unknown[]) => unknown }).query = (...args: unknown[]) => {
    const start = performance.now();
    const done = () => {
      const ms = performance.now() - start;
      if (ms >= SLOW_QUERY_MS) {
        const first = args[0] as string | { text?: string } | undefined;
        const text = (typeof first === 'string' ? first : first?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
        console.warn(`[db SLOW] ${Math.round(ms)}ms ${text}`);
      }
    };
    // pool.query เรียก client.query แบบ callback (ไม่คืน promise) — ครอบ callback ตัวสุดท้ายด้วย
    const last = args[args.length - 1];
    if (typeof last === 'function') {
      args[args.length - 1] = (...cbArgs: unknown[]) => {
        done();
        return (last as (...a: unknown[]) => unknown)(...cbArgs);
      };
      return original(...args);
    }
    const result = original(...args);
    if (result && typeof (result as Promise<unknown>).then === 'function') {
      (result as Promise<unknown>).then(done, done);
    }
    return result;
  };
}

function createPool() {
  const p = new Pool({
    connectionString:
      process.env.DATABASE_URL ||
      'postgresql://alumni:alumni_dev_password@localhost:5435/alumni_db',
    // ใช้ connection ซ้ำทั้งแอป (pool เดียว): สูงสุด 10 เส้นพร้อมกัน (ปรับด้วย DB_POOL_MAX — ค่า default ของ Postgres รับได้ 100)
    max: Number(process.env.DB_POOL_MAX) || 10,
    // เส้นที่ว่างเกิน 30 วิ ปิดคืน Postgres
    idleTimeoutMillis: 30_000,
    // รอเส้นว่างนานสุด 10 วิ (ช่วงคนเข้าเยอะ) แล้วตอบ error แทนที่จะค้างไม่มีกำหนด
    connectionTimeoutMillis: 10_000,
  });
  p.on('connect', timeQueries);
  return p;
}

export const pool = global._alumniPool ?? createPool();

if (process.env.NODE_ENV !== 'production') {
  global._alumniPool = pool;
}
