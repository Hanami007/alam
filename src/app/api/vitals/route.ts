import { NextResponse } from 'next/server';

const NAMES = new Set(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']);
const RATINGS = new Set(['good', 'needs-improvement', 'poor']);

/**
 * POST /api/vitals — รับค่าความเร็วจากเบราว์เซอร์ผู้ใช้ (src/components/web-vitals.tsx) แล้วเขียนลง log
 * ดูภายหลังด้วย: docker logs alam-app 2>&1 | grep "\[vitals\]"
 * เก็บแค่ log (ไม่ลงฐานข้อมูล) และไม่ผูกกับผู้ใช้ — ต้องล็อกอินก่อน (middleware) กันคนนอกยิงขยะใส่ log
 */
export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  const name = String(data?.name ?? '');
  const value = Number(data?.value);
  const rating = RATINGS.has(data?.rating) ? data.rating : '-';
  const path = String(data?.path ?? '').slice(0, 80).replace(/[^\w\-/:]/g, '');
  if (!NAMES.has(name) || !Number.isFinite(value) || value < 0 || value > 600_000) {
    return NextResponse.json({ error: 'ข้อมูลไม่ถูกต้อง' }, { status: 400 });
  }
  console.log(`[vitals] ${name} ${value}${name === 'CLS' ? '' : 'ms'} ${rating} ${path || '/'}`);
  return new NextResponse(null, { status: 204 });
}
