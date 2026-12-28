import http from 'node:http';

/**
 * log เวลาของทุกคำขอ: "[req] GET /api/feed 200 48ms" — ไว้หาว่าหน้า/API ไหนช้าจาก log ของ container (docker logs alam-app)
 *
 * - เปิดเองใน production · dev ปิดไว้ (next dev log ให้อยู่แล้ว) — บังคับด้วย LOG_REQUESTS=1 (เปิด) / 0 (ปิด)
 * - ไม่ log query string (อาจมีคำค้น/ข้อมูลส่วนตัว) และข้ามไฟล์นิ่ง /_next/*
 * - คำขอที่ช้ากว่า SLOW_REQUEST_MS (ค่าเริ่มต้น 1000) ติดป้าย SLOW ให้ grep หาง่าย
 */
const enabled =
  process.env.LOG_REQUESTS === '1' || (process.env.LOG_REQUESTS !== '0' && process.env.NODE_ENV === 'production');
const SLOW_REQUEST_MS = Number(process.env.SLOW_REQUEST_MS) || 1000;
const SKIP = /^\/(_next\/|favicon\.ico)/;
const PATCHED = Symbol.for('alam.requestTiming');

type Emit = typeof http.Server.prototype.emit;
const proto = http.Server.prototype as typeof http.Server.prototype & { [PATCHED]?: boolean };

if (enabled && !proto[PATCHED]) {
  proto[PATCHED] = true;
  const originalEmit: Emit = proto.emit;
  proto.emit = function (this: http.Server, event: string | symbol, ...args: unknown[]) {
    if (event === 'request') {
      const req = args[0] as http.IncomingMessage;
      const res = args[1] as http.ServerResponse;
      const path = (req.url || '').split('?')[0];
      if (!SKIP.test(path)) {
        const start = performance.now();
        res.once('finish', () => {
          const ms = Math.round(performance.now() - start);
          const tag = ms >= SLOW_REQUEST_MS ? '[req SLOW]' : '[req]';
          console.log(`${tag} ${req.method} ${path} ${res.statusCode} ${ms}ms`);
        });
      }
    }
    return originalEmit.apply(this, [event, ...args] as Parameters<Emit>);
  } as Emit;
}
