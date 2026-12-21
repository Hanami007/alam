/**
 * Next.js เรียก register() ครั้งเดียวตอนเซิร์ฟเวอร์เริ่ม (ดู node_modules/next/dist/docs/01-app/02-guides/instrumentation.md)
 * ใช้ติดตั้งตัวจับเวลาทุกคำขอ — เฉพาะ Node.js runtime (โค้ดใช้ node:http)
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./lib/request-timing.node');
  }
}
