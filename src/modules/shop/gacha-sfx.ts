/**
 * เสียงตู้กาชา — สังเคราะห์สดด้วย Web Audio ไม่ต้องมีไฟล์เสียง
 * - เบราว์เซอร์ยอมให้เล่นเสียงหลังผู้ใช้กดปุ่มแล้วเท่านั้น (เริ่มที่ปุ่มหมุน จึงเล่นได้เสมอ)
 * - ปิดเสียงได้ จำไว้ในเครื่อง (localStorage) — ใช้ร่วมกับ useSyncExternalStore
 */
import type { StickerRarity } from './types';

const MUTE_KEY = 'gacha-sound-muted';
const MUTE_EVENT = 'gacha-sound-change';

export function isGachaMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setGachaMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // โหมดส่วนตัว/บล็อกที่เก็บข้อมูล — ปิดเสียงได้แค่รอบนี้
  }
  window.dispatchEvent(new Event(MUTE_EVENT));
  // เปิดเสียงกลับมา: เตรียมระบบเสียงตอนนี้เลย (เป็นจังหวะที่ผู้ใช้กดปุ่มอยู่แล้ว) ไม่ไปสะดุดตอนหมุน
  if (!muted) warmGachaAudio();
}

export function subscribeGachaMuted(onChange: () => void) {
  window.addEventListener(MUTE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(MUTE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

type Out = { ctx: AudioContext; out: AudioNode };
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

function audio(): Out | null {
  if (typeof window === 'undefined' || isGachaMuted()) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      // กันเสียงแตกตอนหลายเสียงซ้อนกัน (แฟนแฟร์ SSR)
      const limiter = ctx.createDynamicsCompressor();
      master.connect(limiter).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return { ctx, out: master! };
  } catch {
    return null;
  }
}

/**
 * สร้างระบบเสียงไว้ล่วงหน้า — การสร้าง AudioContext ครั้งแรกบล็อกหน้าจอ 0.1–0.3 วิ (วัดบน Windows)
 * ถ้าไปสร้างตอนกดหมุน เฟรมแรกของการหมุนจะสะดุด จึงสร้างตอนเครื่องว่างหลังผู้ใช้เคยแตะหน้าเว็บแล้ว
 */
export function warmGachaAudio() {
  audio();
}

function envelope(a: Out, at: number, dur: number, peak: number, attack: number) {
  const g = a.ctx.createGain();
  const t = a.ctx.currentTime + at;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(a.out);
  return { g, t };
}

function tone(
  a: Out,
  freq: number,
  at: number,
  dur: number,
  o: { type?: OscillatorType; gain?: number; to?: number; attack?: number; lowpass?: number } = {}
) {
  const { g, t } = envelope(a, at, dur, o.gain ?? 0.15, o.attack ?? 0.005);
  const osc = a.ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  if (o.lowpass) {
    const f = a.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lowpass;
    osc.connect(f).connect(g);
  } else {
    osc.connect(g);
  }
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noise(
  a: Out,
  at: number,
  dur: number,
  o: { type?: BiquadFilterType; freq?: number; to?: number; q?: number; gain?: number; attack?: number } = {}
) {
  if (!noiseBuffer) {
    noiseBuffer = a.ctx.createBuffer(1, a.ctx.sampleRate, a.ctx.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const { g, t } = envelope(a, at, dur, o.gain ?? 0.15, o.attack ?? 0.003);
  const src = a.ctx.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  const f = a.ctx.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.Q.value = o.q ?? 1;
  f.frequency.setValueAtTime(o.freq ?? 2000, t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  src.connect(f).connect(g);
  src.start(t);
  src.stop(t + dur + 0.05);
}

/** จังหวะที่แคปซูลกระแทกตอนสั่น (สัดส่วนของเวลาสั่นทั้งหมด) — ตรงกับ @keyframes gacha-shake-build ใน globals.css */
export const SHAKE_HITS = [0.08, 0.22, 0.34, 0.45, 0.55, 0.64, 0.72, 0.79, 0.85, 0.9, 0.94, 0.97];

export const gachaSfx = {
  /** หยอดเหรียญ "ติ๊ง" */
  coin() {
    const a = audio();
    if (!a) return;
    tone(a, 1318.5, 0, 0.09, { type: 'square', gain: 0.05, lowpass: 5000 });
    tone(a, 1975.5, 0.075, 0.32, { type: 'square', gain: 0.05, lowpass: 5000 });
  },
  /** คันโยกกริ๊ก — เรียกตามองศาที่คันโยกหมุนจริง หมุนเร็วเสียงก็ถี่ */
  tick() {
    const a = audio();
    if (!a) return;
    noise(a, 0, 0.022, { type: 'highpass', freq: 3800, gain: 0.09 });
    tone(a, 2300, 0, 0.018, { type: 'triangle', gain: 0.03 });
  },
  /** แคปซูลตกกระทบช่อง + เด้ง 2 ที (at = หน่วงกี่วินาที ให้ตรงจังหวะภาพ) */
  land(at = 0) {
    const a = audio();
    if (!a) return;
    tone(a, 210, at, 0.2, { to: 65, gain: 0.32 });
    noise(a, at, 0.07, { type: 'lowpass', freq: 1100, gain: 0.2 });
    tone(a, 260, at + 0.15, 0.1, { to: 110, gain: 0.13 });
    tone(a, 300, at + 0.25, 0.07, { to: 150, gain: 0.06 });
  },
  /** แคปซูลสั่นกุกกัก — ถี่และดังขึ้นเรื่อยๆ ตามจังหวะภาพ + เสียงลุ้นไต่ระดับสำหรับ SR/SSR */
  shake(durationMs: number, rarity: StickerRarity) {
    const a = audio();
    if (!a) return;
    const s = durationMs / 1000;
    SHAKE_HITS.forEach((p, i) => {
      const gain = 0.05 + (i / SHAKE_HITS.length) * 0.09;
      noise(a, p * s, 0.035, { type: 'bandpass', freq: 2400 + i * 60, q: 5, gain });
      tone(a, 820 + i * 25, p * s, 0.03, { type: 'triangle', gain: gain * 0.35 });
    });
    if (rarity !== 'common') {
      const top = rarity === 'legendary' ? 6000 : 3500;
      noise(a, 0, s, { type: 'bandpass', freq: 300, to: top, q: 2.5, gain: rarity === 'legendary' ? 0.16 : 0.1, attack: s * 0.85 });
      tone(a, 220, 0, s, { type: 'sawtooth', to: rarity === 'legendary' ? 880 : 520, gain: 0.025, attack: s * 0.85, lowpass: 1800 });
    }
  },
  /** แคปซูลเปิด "ป๊อป" */
  pop() {
    const a = audio();
    if (!a) return;
    noise(a, 0, 0.09, { type: 'highpass', freq: 1400, gain: 0.25 });
    tone(a, 480, 0, 0.14, { to: 1500, gain: 0.16 });
  },
  /** เผยผลตามระดับ: R กระดิ่ง 2 โน้ต · SR อาร์เปจโจ · SSR แฟนแฟร์เต็มวง + ประกายเสียง */
  reveal(rarity: StickerRarity) {
    const a = audio();
    if (!a) return;
    if (rarity === 'common') {
      tone(a, 1318.5, 0, 0.4, { type: 'triangle', gain: 0.12 });
      tone(a, 1975.5, 0.09, 0.55, { type: 'triangle', gain: 0.1 });
      return;
    }
    if (rarity === 'rare') {
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone(a, f, i * 0.075, 0.5, { type: 'triangle', gain: 0.11 }));
      [2637, 3136].forEach((f, i) => tone(a, f, 0.32 + i * 0.06, 0.6, { gain: 0.05 }));
      return;
    }
    // SSR: ตะ-ต๊าาา (คอร์ด C เมเจอร์ 2 จังหวะ) + เบส + ประกายไล่ขึ้น + ฉ่าแสงทอง
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f) => tone(a, f, 0, 0.14, { type: 'sawtooth', gain: 0.045, lowpass: 3200 }));
    chord.forEach((f) => tone(a, f, 0.17, 1.4, { type: 'sawtooth', gain: 0.05, lowpass: 3200, attack: 0.02 }));
    tone(a, 130.8, 0.17, 1.4, { type: 'triangle', gain: 0.18 });
    [1568, 2093, 2637, 3136, 4186].forEach((f, i) => tone(a, f, 0.32 + i * 0.065, 0.7, { gain: 0.06 }));
    noise(a, 0.2, 1.3, { type: 'highpass', freq: 6500, gain: 0.05, attack: 0.05 });
  },
};
