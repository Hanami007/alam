/**
 * เอฟเฟกต์ตอนโหวตสำเร็จ: หัวใจลอย + คอนเฟตติ (วาดบน canvas เต็มจอที่สร้างครั้งแรกตอนใช้)
 * ผู้ใช้ที่ตั้ง "ลดการเคลื่อนไหว" (prefers-reduced-motion) จะไม่เห็นเอฟเฟกต์
 */

const COLORS = ['#7c3aed', '#ec4899', '#f59e0b', '#10b981', '#6366f1'];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  c: string;
  rot: number;
  vr: number;
  life: number;
}

let canvas: HTMLCanvasElement | null = null;
let particles: Particle[] = [];
let raf = 0;

function reducedMotion() {
  return typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function ensureCanvas(): CanvasRenderingContext2D | null {
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:80';
    document.body.appendChild(canvas);
  }
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== innerWidth * dpr || canvas.height !== innerHeight * dpr) {
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function loop() {
  const ctx = ensureCanvas();
  if (!ctx) return;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  for (const p of particles) {
    p.vy += 0.22;
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.99;
    p.rot += p.vr;
    p.life++;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.globalAlpha = Math.max(0, 1 - p.life / 90);
    ctx.fillStyle = p.c;
    ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
    ctx.restore();
  }
  particles = particles.filter((p) => p.life < 90 && p.y < innerHeight + 20);
  if (particles.length) {
    raf = requestAnimationFrame(loop);
  } else {
    raf = 0;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
  }
}

export function confettiAt(x: number, y: number, count = 70) {
  if (reducedMotion()) return;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 3 + Math.random() * 6;
    particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - 5,
      r: Math.random() * 6 + 4,
      c: COLORS[i % COLORS.length],
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 0.3,
      life: 0,
    });
  }
  if (!raf) loop();
}

export function heartsAt(x: number, y: number) {
  if (reducedMotion()) return;
  for (let i = 0; i < 9; i++) {
    const h = document.createElement('span');
    h.className = 'hof-heart';
    h.textContent = '♥';
    h.setAttribute('aria-hidden', 'true');
    h.style.left = `${x}px`;
    h.style.top = `${y}px`;
    h.style.fontSize = `${14 + Math.random() * 14}px`;
    h.style.setProperty('--dx', `${Math.random() * 120 - 60}px`);
    h.style.setProperty('--dy', `${-60 - Math.random() * 90}px`);
    document.body.appendChild(h);
    setTimeout(() => h.remove(), 950);
  }
}

/** ฉลองที่ปุ่มโหวตของคนนี้ที่มองเห็นอยู่บนจอ (การ์ด/แถวอันดับ/โพเดียม) ถ้าไม่เจอใช้กลางจอ */
export function celebrateVote(candidateId: number) {
  const el = [...document.querySelectorAll<HTMLElement>(`[data-hof-vote="${candidateId}"]`)].find((node) => {
    const b = node.getBoundingClientRect();
    return b.width > 0 && b.top >= 0 && b.bottom <= innerHeight;
  });
  const r = el?.getBoundingClientRect();
  const x = r ? r.left + r.width / 2 : innerWidth / 2;
  const y = r ? r.top + r.height / 2 : innerHeight / 2;
  heartsAt(x, y);
  confettiAt(x, y);
}
