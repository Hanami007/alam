/**
 * สร้าง public/world-countries.geojson (ขอบประเทศทั่วโลกของแผนที่ศิษย์เก่า 3D/2D)
 *
 * ทำไมต้องมีไฟล์นี้: จังหวัดไทย (public/thailand-provinces.geojson) คือ Natural Earth 10m admin-1
 * เดิมประเทศอื่นโหลด Natural Earth 110m จาก GitHub ซึ่งหยาบกว่า ~100 เท่า พรมแดนเพื่อนบ้านเลยเป็นเส้นตรง
 * ทับเข้ามาในไทย/เว้นช่องว่างได้ถึง ~10 กม. ไฟล์นี้ใช้ Natural Earth 10m admin-0 (ชุดเดียวกับจังหวัด
 * จุดพรมแดนตรงกันเป๊ะ) แล้วย่อขนาดแบบรักษาพรมแดนร่วม:
 *   - ตัดวงขอบแต่ละประเทศเป็น "เส้นร่วม" ตามจุดที่ประเทศเจ้าของเปลี่ยน แล้วย่อแต่ละเส้นครั้งเดียว
 *     (Douglas–Peucker ล็อกปลายเส้น) → สองประเทศที่ติดกันได้เส้นเดียวกันเสมอ ไม่มีรอยเหลื่อม
 *   - เส้นที่ติดกับไทย: เก็บทุกจุด (ให้ตรงกับไฟล์จังหวัด)
 *   - เอเชียตะวันออกเฉียงใต้รอบไทย: ละเอียด · ที่อื่น: หยาบพอดูทั้งโลก
 *   - ไม่ใส่ประเทศไทย (หน้าแผนที่วาดเป็น 77 จังหวัดแทน)
 *
 * ใช้: node scripts/build-world-map.mjs <ne_10m_admin_0_countries.geojson>
 *   ไฟล์ต้นทาง (public domain): https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_10m_admin_0_countries.geojson
 */
import fs from 'fs';
import path from 'path';

const src = process.argv[2];
if (!src) {
  console.error('ใช้: node scripts/build-world-map.mjs <ne_10m_admin_0_countries.geojson>');
  process.exit(1);
}
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'public', 'world-countries.geojson');

/** กรอบภูมิภาครอบไทยที่ซูมดูบ่อย (ลองจิจูด/ละติจูด) */
const FOCUS = { minX: 92, maxX: 110, minY: 0, maxY: 24 };
const TOL_FOCUS = 0.006; // องศา (~650 ม.) — ต่ำกว่า 1 พิกเซลตอนซูมระดับจังหวัด (~1.5 กม./พิกเซล)
const TOL_WORLD = 0.08; // องศา (~9 กม.) — ประเทศไกลจากไทย ดูระดับโลก/ประเทศพอ (เบาลง หมุนลื่นขึ้น)
/** เกาะนอกภูมิภาคที่เล็กกว่านี้ (ตร.องศา ~1,000 ตร.กม.) ตัดทิ้ง — มองไม่เห็นอยู่แล้วตอนดูทั้งโลก */
const MIN_ISLAND_AREA_WORLD = 0.08;
const DECIMALS_FOCUS = 4;
const DECIMALS_WORLD = 3;
const THAILAND = 'THA';

const data = JSON.parse(fs.readFileSync(src, 'utf8'));
const feats = data.features.map((f) => {
  const p = f.properties;
  const iso3 = p.ISO_A3_EH && p.ISO_A3_EH !== '-99' ? p.ISO_A3_EH : p.ISO_A3;
  const iso2 = p.ISO_A2_EH && p.ISO_A2_EH !== '-99' ? p.ISO_A2_EH : p.ISO_A2;
  return {
    adm0: p.ADM0_A3,
    props: { ISO_A2: iso2, ISO_A3: iso3, ADM0_A3: p.ADM0_A3, NAME: p.NAME, NAME_LONG: p.NAME_LONG },
    polygons: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates,
  };
});

const vkey = (c) => `${c[0]},${c[1]}`;
const ekey = (a, b) => {
  const ka = vkey(a);
  const kb = vkey(b);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
};

// 1) ขอบแต่ละช่วง (edge) เป็นของประเทศไหนบ้าง
const edgeOwners = new Map();
feats.forEach((f, fi) => {
  for (const poly of f.polygons)
    for (const ring of poly)
      for (let i = 0; i < ring.length - 1; i++) {
        const k = ekey(ring[i], ring[i + 1]);
        let s = edgeOwners.get(k);
        if (!s) edgeOwners.set(k, (s = new Set()));
        s.add(fi);
      }
});
const ownersOf = (a, b) => [...edgeOwners.get(ekey(a, b))].sort((x, y) => x - y).join(',');

// 2) Douglas–Peucker ล็อกปลาย (ระยะในหน่วยองศา ปรับลองจิจูดตามละติจูด)
function dp(pts, tol) {
  if (pts.length <= 2 || tol <= 0) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const cos = Math.cos((((pts[s][1] + pts[e][1]) / 2) * Math.PI) / 180);
    const ax = pts[s][0] * cos, ay = pts[s][1], bx = pts[e][0] * cos, by = pts[e][1];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let best = -1, bi = -1;
    for (let i = s + 1; i < e; i++) {
      const px = pts[i][0] * cos, py = pts[i][1];
      let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) {
      keep[bi] = 1;
      stack.push([s, bi], [bi, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

const inFocusPt = (p) => p[0] >= FOCUS.minX && p[0] <= FOCUS.maxX && p[1] >= FOCUS.minY && p[1] <= FOCUS.maxY;
const inFocus = (pts) => pts.some(inFocusPt);
const thaiIndex = feats.findIndex((f) => f.adm0 === THAILAND);
const round = (c, d) => [Number(c[0].toFixed(d)), Number(c[1].toFixed(d))];

// 3) ย่อเส้นร่วม — แคชตามเส้นในทิศมาตรฐาน ให้ทุกประเทศที่ใช้เส้นเดียวกันได้ผลเหมือนกัน
const chainCache = new Map();
function simplifyChain(chain, owners) {
  const fwd = chain.map(vkey).join(';');
  const rev = [...chain].reverse();
  const back = rev.map(vkey).join(';');
  const canonicalIsFwd = fwd <= back;
  const key = canonicalIsFwd ? fwd : back;
  let out = chainCache.get(key);
  if (!out) {
    const base = canonicalIsFwd ? chain : rev;
    const touchesThai = owners.split(',').map(Number).includes(thaiIndex);
    const focus = inFocus(base);
    const tol = touchesThai ? 0 : focus ? TOL_FOCUS : TOL_WORLD;
    const d = focus || touchesThai ? DECIMALS_FOCUS : DECIMALS_WORLD;
    out = dp(base, tol).map((c) => round(c, d));
    chainCache.set(key, out);
  }
  return canonicalIsFwd ? out : [...out].reverse();
}

function simplifyRing(ring) {
  const pts = ring.slice(0, -1); // ไม่เอาจุดปิดวงซ้ำ
  const n = pts.length;
  const own = pts.map((p, i) => ownersOf(p, pts[(i + 1) % n])); // เจ้าของขอบ i → i+1
  const cuts = [];
  // ตัดเส้นตรงจุดที่เจ้าของเปลี่ยน และจุดที่เข้า/ออกกรอบภูมิภาค (ขึ้นกับพิกัดอย่างเดียว ทุกประเทศตัดตรงกัน)
  for (let i = 0; i < n; i++) {
    const prev = (i - 1 + n) % n;
    if (own[i] !== own[prev] || inFocusPt(pts[i]) !== inFocusPt(pts[prev])) cuts.push(i);
  }
  let chains;
  if (cuts.length === 0) {
    // ทั้งวงเจ้าของชุดเดียว (เกาะ / ดินแดนในล้อม) → หมุนให้เริ่มที่จุดมาตรฐาน แล้วย่อเป็น 2 ครึ่ง
    let start = 0;
    for (let i = 1; i < n; i++) if (vkey(pts[i]) < vkey(pts[start])) start = i;
    const rot = [...pts.slice(start), ...pts.slice(0, start)];
    const half = Math.floor(n / 2);
    chains = [
      [rot.slice(0, half + 1), own[start]],
      [[...rot.slice(half), rot[0]], own[start]],
    ];
  } else {
    chains = cuts.map((c, j) => {
      const next = cuts[(j + 1) % cuts.length];
      const seg = [];
      for (let i = c; ; i = (i + 1) % n) {
        seg.push(pts[i]);
        if (i === next && seg.length > 1) break;
      }
      return [seg, own[c]];
    });
  }
  const out = [];
  for (const [seg, owners] of chains) {
    const s = simplifyChain(seg, owners);
    for (let i = out.length ? 1 : 0; i < s.length; i++) out.push(s[i]);
  }
  // ตัดจุดซ้ำติดกันที่เกิดจากการปัดทศนิยม แล้วปิดวง
  const dedup = out.filter((p, i) => i === 0 || p[0] !== out[i - 1][0] || p[1] !== out[i - 1][1]);
  if (dedup.length && (dedup[0][0] !== dedup.at(-1)[0] || dedup[0][1] !== dedup.at(-1)[1])) dedup.push(dedup[0]);
  return dedup;
}

const ringArea = (r) => {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return Math.abs(a / 2);
};

const outFeatures = [];
let points = 0;
feats.forEach((f, fi) => {
  if (fi === thaiIndex) return;
  const polys = [];
  for (const poly of f.polygons) {
    if (!inFocus(poly[0]) && ringArea(poly[0]) < MIN_ISLAND_AREA_WORLD) continue;
    const outer = simplifyRing(poly[0]);
    if (outer.length < 4) continue; // เกาะเล็กเกินจนเหลือไม่ถึงสามเหลี่ยม
    const holes = poly.slice(1).map(simplifyRing).filter((h) => h.length >= 4);
    polys.push([outer, ...holes]);
  }
  if (polys.length === 0) {
    // ประเทศเล็กมาก (เช่น สิงคโปร์ถ้าย่อจนหาย) ใช้รูปเดิมของชิ้นใหญ่สุด
    const biggest = [...f.polygons].sort((a, b) => ringArea(b[0]) - ringArea(a[0]))[0];
    polys.push(biggest.map((r) => r.map((c) => round(c, DECIMALS_FOCUS))));
  }
  for (const p of polys) for (const r of p) points += r.length;
  outFeatures.push({
    type: 'Feature',
    properties: f.props,
    geometry: polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys },
  });
});

const json = JSON.stringify({ type: 'FeatureCollection', features: outFeatures });
fs.writeFileSync(OUT, json);
console.log(`เขียน ${OUT}: ${outFeatures.length} ประเทศ · ${points.toLocaleString()} จุด · ${(json.length / 1024).toFixed(0)} KB`);
