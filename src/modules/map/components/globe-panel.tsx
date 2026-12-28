'use client';

import dynamic from 'next/dynamic';
import { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore } from 'react';
import { sizedSrc } from '@/lib/image-src';
import type { PointerEvent as ReactPointerEvent } from 'react';
import * as THREE from 'three';
import {
  Globe,
  Users,
  MapPin,
  Sparkles,
  X,
  GraduationCap,
  Building2,
  Briefcase,
  ZoomIn,
  ZoomOut,
  Map as MapIcon,
  House,
  BookOpen,
  Copy,
  Check,
} from 'lucide-react';
import {
  GLOBE_CLUSTERS,
  type GlobeCountryCluster,
  type GlobeAlumni,
} from '@/lib/globe-data';
import { getProvinceCoords } from '@/lib/thailand-province-coords';
import { ModalPortal } from '@/components/ui/modal-portal';
import { Badge, Button, IconTile, PageHeader, SectionHeader, TILE_TONE, cardClass, cx, type TileTone } from '@/components/ui/primitives';
import { FacebookIcon, LineIcon, socialLinkClass } from '@/components/ui/brand-icons';
import { facebookProfileUrl, lineAddFriendUrl } from '@/lib/contact-fields';

// ─── Dynamic import (ssr: false) สำหรับ react-globe.gl ───────────────────────
const ReactGlobe = dynamic(() => import('react-globe.gl').then((m) => m.default ?? m), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-surface">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-line border-t-primary" aria-hidden />
      <p className="text-sm text-fg-muted">กำลังโหลดแผนที่โลกสมจริง 3D & เขตแดนจังหวัด...</p>
    </div>
  ),
});

export type MapMode = 'hometown' | 'workplace';
type StatusFilter = 'all' | 'alumni' | 'studying';

// คำเรียกคนบนแผนที่ตามตัวกรองสถานะ — "ทั้งหมด" มีศิษย์เก่ากับศิษย์ปัจจุบันปนกัน
// จึงเรียก "สมาชิก" (ตรงกับช่องสถิติหัวหน้า) ไม่เขียนตายตัวว่า "ศิษย์เก่า" ทุกที่
function memberNoun(filter: StatusFilter): string {
  return filter === 'studying' ? 'ศิษย์ปัจจุบัน' : filter === 'alumni' ? 'ศิษย์เก่า' : 'สมาชิก';
}

export type GlobeTheme = 'satellite' | 'night' | 'clean';

export interface MapPoint {
  id: number;
  name: string;
  avatar_url?: string;
  position?: string;
  company?: string;
  generation?: string;
  career_type?: string;
  student_status?: string;
  province_id: number;
  province_name: string;
  region: string;
  metro: boolean;
  is_international?: boolean;
  country_code?: string;
  flag?: string;
  lat?: number;
  lng?: number;
  city?: string;
  facebook_url?: string | null;
  line_id?: string | null;
}

export interface GlobePanelProps {
  hometownData?: MapPoint[];
  workplaceData?: MapPoint[];
}

// ─── Bangkok & Metro Provinces ──────────────────────────────────────────────
const METRO_PROVINCES = ['กรุงเทพมหานคร', 'นนทบุรี', 'ปทุมธานี', 'สมุทรปราการ', 'สมุทรสาคร', 'นครปฐม'];

// ─── 3D Separated/Exploded Bangkok & Perimeter Coordinate Settings ───────────
const METRO_3D_ORIGIN = { lng: 100.45, lat: 13.80 };
const METRO_3D_TARGET = { lng: 93.20, lat: 13.80 };
const METRO_3D_SCALE = 2.8;

function transformCoords(
  coords: any,
  scale = METRO_3D_SCALE,
  origLng = METRO_3D_ORIGIN.lng,
  origLat = METRO_3D_ORIGIN.lat,
  targetLng = METRO_3D_TARGET.lng,
  targetLat = METRO_3D_TARGET.lat
): any {
  if (typeof coords[0] === 'number') {
    const [lng, lat] = coords;
    return [targetLng + (lng - origLng) * scale, targetLat + (lat - origLat) * scale];
  }
  return coords.map((c: any) => transformCoords(c, scale, origLng, origLat, targetLng, targetLat));
}

// ─── สีแผนที่ตามธีม (ใช้ร่วมกันทั้งลูกโลก 3D และแผนที่ 2D) ────────────────────
// WebGL และ SVG fill ใช้ var(--token) ตรงๆ ไม่ได้ → อ่านค่า token จาก <html> ตอนรันจริง แล้วผสมเป็น hex
// อ่านใหม่ทุกครั้งที่ class ของ <html> เปลี่ยน (สลับโหมดสว่าง/มืด) — ดู useMapPalette
// ฐานแผนที่เป็นสีกลาง (ทะเล = --line) สีลิงก์ (--link ม่วงแบรนด์) ใช้แสดงข้อมูลอย่างเดียว:
// ไล่ความเข้ม 3 ระดับตามจำนวนคน · พื้นที่ที่เลือก = --link เต็มสี + เส้นขอบสี --surface
type MapPalette = {
  /** ทะเล / พื้นลูกโลก */
  sea: string;
  /** แผ่นดินที่ยังไม่มีสมาชิก */
  land: string;
  /** เส้นเขตแดนของพื้นที่ที่ยังไม่มีสมาชิก */
  border: string;
  /** ผนังข้างของรูปทรง 3D */
  side: string;
  /** มีสมาชิก 1–2 คน */
  tint1: string;
  /** มีสมาชิก 3–4 คน · ประเทศที่มีสมาชิก */
  tint2: string;
  /** มีสมาชิก 5 คนขึ้นไป · ประเทศที่เลือกอยู่ */
  tint3: string;
  /** --link: พื้นที่ที่เลือก และเส้นขอบพื้นที่ที่มีสมาชิก */
  accent: string;
  /** --surface: เส้นขอบรอบพื้นที่ที่เลือก ให้ตัดกับสีรอบข้าง */
  halo: string;
  /** --fg: ผสมทับ 8% ตอนชี้เมาส์ (state layer) */
  hoverLayer: string;
};

/** ค่าสำรองตอนอ่าน token ไม่ได้ (ฝั่งเซิร์ฟเวอร์) — สำเนาค่า :root ใน globals.css */
const LIGHT_TOKEN_FALLBACK: Record<string, string> = {
  '--surface': '#FFFFFF',
  '--surface-2': '#F2F0FA',
  '--line': '#E7E4F3',
  '--control': '#8A86A8',
  '--fg': '#14122B',
  '--link': '#6D28D9',
};

function parseRgb(value: string): [number, number, number] | null {
  const v = value.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(v);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

/** ผสมสี a ทับ b สัดส่วน t (0–1) แบบเดียวกับ color-mix(in srgb, a t%, b) — ได้ hex ที่ three.js อ่านได้ */
function mixColor(a: string, b: string, t: number): string {
  const ca = parseRgb(a);
  const cb = parseRgb(b);
  if (!ca || !cb) return a;
  const channel = (i: number) => Math.round(ca[i] * t + cb[i] * (1 - t)).toString(16).padStart(2, '0');
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

function buildMapPalette(dark: boolean): MapPalette {
  const css = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement);
  // คืนค่าเป็น #rrggbb เสมอ (three.js อ่าน rgb() แบบเว้นวรรคไม่ได้)
  const token = (name: string) => {
    const v = css?.getPropertyValue(name).trim();
    const value = v && parseRgb(v) ? v : LIGHT_TOKEN_FALLBACK[name];
    return mixColor(value, value, 1);
  };
  const surface = token('--surface');
  const line = token('--line');
  const control = token('--control');
  const link = token('--link');
  // สว่าง: แผ่นดินขาวบนทะเลเทาอ่อน · มืด: แผ่นดินเทาบนทะเลที่เข้มกว่า (ทั้งคู่ตัดกับพื้นการ์ด bg-surface)
  const land = dark ? mixColor(control, token('--surface-2'), 0.3) : surface;
  const steps = dark ? [0.28, 0.46, 0.64] : [0.25, 0.45, 0.7];
  return {
    sea: line,
    land,
    border: mixColor(control, land, 0.5),
    side: line,
    tint1: mixColor(link, land, steps[0]),
    tint2: mixColor(link, land, steps[1]),
    tint3: mixColor(link, land, steps[2]),
    accent: link,
    halo: surface,
    hoverLayer: token('--fg'),
  };
}

function subscribeThemeClass(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}
const readDarkTheme = () => document.documentElement.classList.contains('dark');
const readDarkThemeOnServer = () => false;

/** ชุดสีแผนที่ของธีมปัจจุบัน — คำนวณใหม่เมื่อ <html> ถูกสลับ class "dark" */
function useMapPalette(): MapPalette {
  const dark = useSyncExternalStore(subscribeThemeClass, readDarkTheme, readDarkThemeOnServer);
  return useMemo(() => buildMapPalette(dark), [dark]);
}

// ─── 2D World Map (โหมดแผนที่แบนราบทั่วโลก + รายจังหวัดไทย) ──────────────────
// ลูกโลก 3D เรียกฟังก์ชันชุดเดียวกันนี้ (polygonCapColor / polygonStrokeColor) โดยไม่มีสถานะชี้เมาส์
// เพื่อให้หน้าตาแผนที่ 2D กับ 3D เหมือนกันเป๊ะไม่ว่าจะดูมุมมองไหน
function getThaiProvinceFill(palette: MapPalette, count: number, isSelected: boolean, isHovered: boolean) {
  if (isSelected) return palette.accent;
  const base = count >= 5 ? palette.tint3 : count >= 3 ? palette.tint2 : count >= 1 ? palette.tint1 : palette.land;
  return isHovered ? mixColor(palette.hoverLayer, base, 0.08) : base;
}

function getThaiProvinceStroke(palette: MapPalette, count: number, isSelected: boolean) {
  if (isSelected) return palette.halo;
  if (count > 0) return palette.accent;
  return palette.border;
}

function getCountryFill(palette: MapPalette, hasCluster: boolean, isSelected: boolean, isHovered: boolean) {
  if (hasCluster && isSelected) return palette.tint3;
  const base = hasCluster ? palette.tint2 : palette.land;
  return isHovered ? mixColor(palette.hoverLayer, base, 0.08) : base;
}

function getCountryStroke(palette: MapPalette, hasCluster: boolean, isSelected: boolean) {
  if (!hasCluster) return palette.border;
  if (isSelected) return palette.halo;
  return palette.accent;
}

// แปลงพิกัดภูมิศาสตร์ (lng, lat) เป็นตำแหน่ง x, y บนผืนผ้าใบ SVG แบบ Equirectangular
// (เส้นแวง/ลองจิจูด -180..180 → 0..width, เส้นรุ้ง/ละติจูด 90..-90 → 0..height)
const WORLD_MAP_VIEWBOX = { width: 960, height: 480 };

function projectLngLat(lng: number, lat: number): [number, number] {
  const x = (lng + 180) * (WORLD_MAP_VIEWBOX.width / 360);
  const y = (90 - lat) * (WORLD_MAP_VIEWBOX.height / 180);
  return [x, y];
}

// แปลงรูปทรง GeoJSON (Polygon / MultiPolygon) ให้เป็นคำสั่งวาด SVG path โดยฉาย
// พิกัดแต่ละจุดด้วยฟังก์ชัน projectLngLat ด้านบน
function geoJsonToSvgPath(geometry: any): string {
  if (!geometry) return '';
  const ringToPath = (ring: number[][]) =>
    ring
      .map(([lng, lat]: number[], i: number) => {
        const [x, y] = projectLngLat(lng, lat);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(4)},${y.toFixed(4)}`;
      })
      .join(' ') + ' Z';

  if (geometry.type === 'Polygon') {
    return geometry.coordinates.map(ringToPath).join(' ');
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.map((poly: number[][][]) => poly.map(ringToPath).join(' ')).join(' ');
  }
  return '';
}

// หาขอบเขต (bounding box) ของรูปทรง GeoJSON ในหน่วยพิกัด SVG (หลังฉายด้วย projectLngLat)
function getGeometryBBox(geometry: any): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const visitRing = (ring: number[][]) => {
    for (const [lng, lat] of ring) {
      const [x, y] = projectLngLat(lng, lat);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  };
  if (geometry?.type === 'Polygon') {
    geometry.coordinates.forEach(visitRing);
  } else if (geometry?.type === 'MultiPolygon') {
    geometry.coordinates.forEach((poly: number[][][]) => poly.forEach(visitRing));
  } else {
    return null;
  }
  if (!isFinite(minX) || !isFinite(minY)) return null;
  return { minX, minY, maxX, maxY };
}

// หาผืนเขตแดนประเทศจาก ISO code โดยตรง (ไม่พึ่ง COUNTRY_GEO_MAP ที่มีแค่ ~15 ประเทศ)
// ให้ครอบคลุมทุกประเทศที่มีอยู่จริงในข้อมูล GeoJSON เวลาต้องซูมเข้าบนแผนที่ 2D
function findFeatureByCountryCode(polygons: any[], countryCode?: string) {
  if (!countryCode) return undefined;
  return polygons.find((f: any) => {
    const p = f.properties || {};
    if (p.isProvince) return false;
    const iso2 = p.ISO_A2;
    const iso3 = p.ISO_A3 || p.ADM0_A3;
    return (iso2 && iso2 !== '-99' && iso2 === countryCode) || iso3 === countryCode;
  });
}

type ViewBoxBox = { x: number; y: number; width: number; height: number };

// ขยายกรอบขอบเขต (bbox) ที่จะซูมเข้า ให้มีสัดส่วนตรงกับสัดส่วนกรอบแสดงผลจริง (containerAspect)
// พอดีเป๊ะ (เติมด้านที่แคบกว่าให้ยาวขึ้นเท่านั้น ไม่มีทางบีบอัดจนภาพเบี้ยว) เพื่อให้ตอนซูมเข้า
// เนื้อหาเต็มกรอบพอดีไม่มีขอบว่างเหลือ (letterbox)
function fitBBoxToAspect(
  bbox: { minX: number; minY: number; maxX: number; maxY: number },
  containerAspect: number,
  pad: number
): ViewBoxBox {
  const bw = Math.max((bbox.maxX - bbox.minX) * pad, 24);
  const bh = Math.max((bbox.maxY - bbox.minY) * pad, 12);
  const cx = (bbox.minX + bbox.maxX) / 2;
  const cy = (bbox.minY + bbox.maxY) / 2;
  let w = bw;
  let h = bh;
  if (w / h > containerAspect) {
    h = w / containerAspect;
  } else {
    w = h * containerAspect;
  }
  return { x: cx - w / 2, y: cy - h / 2, width: w, height: h };
}

// แอนิเมต viewBox ของ SVG ให้ค่อยๆ เลื่อน/ซูมจากตำแหน่งเดิมไปตำแหน่งใหม่อย่างนุ่มนวลเมื่อ
// target เปลี่ยน (เช่น คลิกเลือกประเทศใหม่) และเปิดทางให้ตั้งค่าตำแหน่งเองได้ทันที (สำหรับ
// การลากเลื่อน/สกอลซูมด้วยเมาส์ ซึ่งไม่ต้องการแอนิเมตหน่วงเวลา)
function useAnimatedViewBox(target: ViewBoxBox): [ViewBoxBox, (next: ViewBoxBox) => void] {
  const [box, setBox] = useState(target);
  const boxRef = useRef(target);
  const lastTargetRef = useRef(target);
  const rafRef = useRef<number | null>(null);

  const setManual = useCallback((next: ViewBoxBox) => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    boxRef.current = next;
    lastTargetRef.current = next;
    setBox(next);
  }, []);

  useEffect(() => {
    const last = lastTargetRef.current;
    const changed =
      last.x !== target.x || last.y !== target.y || last.width !== target.width || last.height !== target.height;
    if (!changed) return;
    lastTargetRef.current = target;

    const from = { ...boxRef.current };
    const to = target;
    const duration = 650;
    const start = performance.now();
    const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const e = easeOutCubic(t);
      const next: ViewBoxBox = {
        x: from.x + (to.x - from.x) * e,
        y: from.y + (to.y - from.y) * e,
        width: from.width + (to.width - from.width) * e,
        height: from.height + (to.height - from.height) * e,
      };
      boxRef.current = next;
      setBox(next);
      if (t < 1) rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.x, target.y, target.width, target.height]);

  return [box, setManual];
}

const FULL_WORLD_BBOX = { minX: 0, minY: 0, maxX: WORLD_MAP_VIEWBOX.width, maxY: WORLD_MAP_VIEWBOX.height };

// จำกัดไม่ให้ลากเลื่อนออกนอกขอบโลกไปไกลเกินจำเป็น (เผื่อระยะไว้ครึ่งหนึ่งของขนาดวิวพอร์ตปัจจุบัน)
function clampPanToWorld(vb: ViewBoxBox): ViewBoxBox {
  const panMargin = Math.max(vb.width, vb.height) * 0.5;
  const loX = FULL_WORLD_BBOX.minX - panMargin;
  const hiX = Math.max(loX, FULL_WORLD_BBOX.maxX + panMargin - vb.width);
  const loY = FULL_WORLD_BBOX.minY - panMargin;
  const hiY = Math.max(loY, FULL_WORLD_BBOX.maxY + panMargin - vb.height);
  return { ...vb, x: Math.min(Math.max(vb.x, loX), hiX), y: Math.min(Math.max(vb.y, loY), hiY) };
}

function World2DMap({
  polygons,
  activeClusters,
  countryLevelClusters,
  selectedCluster,
  selectedArea,
  pins,
  containerAspect,
  onClickThaiProvince,
  onClickCountry,
  noun,
}: {
  polygons: any[];
  activeClusters: GlobeCountryCluster[];
  countryLevelClusters: GlobeCountryCluster[];
  selectedCluster: GlobeCountryCluster | null;
  selectedArea: GlobeCountryCluster | null;
  pins: any[];
  containerAspect: number;
  onClickThaiProvince: (provinceName: string) => void;
  onClickCountry: (cluster: GlobeCountryCluster) => void;
  /** คำเรียกคนตามตัวกรองสถานะ (memberNoun) */
  noun: string;
}) {
  const palette = useMapPalette();
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{ label: string; count: number; flag: string } | null>(null);
  const [mousePos, setMousePos] = useState<{ x: number; y: number; containerWidth: number } | null>(null);
  const aspect = containerAspect > 0 ? containerAspect : WORLD_MAP_VIEWBOX.width / WORLD_MAP_VIEWBOX.height;

  // แปลงเขตแดนทุกผืน (ประเทศทั่วโลก + 77 จังหวัดไทย) เป็น path ล่วงหน้าครั้งเดียว
  const paths = useMemo(
    () => polygons.map((feature: any, idx: number) => ({ key: `wp-${idx}`, feature, d: geoJsonToSvgPath(feature.geometry) })),
    [polygons]
  );

  // ─── หาขอบเขตของประเทศ/จังหวัดที่กำลังเลือกอยู่ เพื่อคำนวณการซูมเข้า ─────────
  const zoomBBox = useMemo(() => {
    if (selectedArea?.country_code === 'TH') {
      const feature = polygons.find((f: any) => f.properties?.isProvince && f.properties?.name_th === selectedArea.city);
      if (feature) return getGeometryBBox(feature.geometry);
    }

    if (selectedCluster) {
      if (selectedCluster.country_code === 'TH') {
        // รวมขอบเขตของทุกจังหวัดไทยเป็นกรอบเดียว (ซูมเข้าทั้งประเทศ)
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        let found = false;
        for (const f of polygons) {
          if (f.properties?.isProvince) {
            const b = getGeometryBBox(f.geometry);
            if (b) {
              found = true;
              minX = Math.min(minX, b.minX);
              minY = Math.min(minY, b.minY);
              maxX = Math.max(maxX, b.maxX);
              maxY = Math.max(maxY, b.maxY);
            }
          }
        }
        return found ? { minX, minY, maxX, maxY } : null;
      }

      const feature =
        findFeatureByCountryCode(polygons, selectedCluster.country_code) ||
        polygons.find((f: any) => getClusterForFeature(f, activeClusters)?.country_code === selectedCluster.country_code);
      if (feature) {
        const bbox = getGeometryBBox(feature.geometry);
        if (bbox) return bbox;
      }

      // ไม่พบเขตแดนประเทศนี้ในข้อมูล (เช่น รหัสประเทศไม่ตรงมาตรฐาน ISO) → ซูมไปที่พิกัดหมุดแทน
      const [cx, cy] = projectLngLat(selectedCluster.lng, selectedCluster.lat);
      const halfW = 45;
      const halfH = 30;
      return { minX: cx - halfW, minY: cy - halfH, maxX: cx + halfW, maxY: cy + halfH };
    }

    return null;
  }, [selectedArea, selectedCluster, polygons, activeClusters]);

  // มุมมองเริ่มต้น (ทั้งโลก) ปรับสัดส่วนให้พอดีกรอบแสดงผลเสมอ ไม่มีขอบว่าง
  const baseWindow = useMemo(() => fitBBoxToAspect(FULL_WORLD_BBOX, aspect, 1), [aspect]);

  // มุมมองเป้าหมาย: ถ้าเลือกประเทศ/จังหวัดอยู่ → ซูมเข้ากรอบนั้นให้เต็มกรอบพอดี (เว้นขอบเล็กน้อย)
  const targetWindow = useMemo(
    () => (zoomBBox ? fitBBoxToAspect(zoomBBox, aspect, 1.2) : baseWindow),
    [zoomBBox, aspect, baseWindow]
  );

  const [viewBox, setViewBoxManual] = useAnimatedViewBox(targetWindow);

  // อัตราส่วนการซูมปัจจุบัน เทียบกับมุมมองทั้งโลก ใช้หดหมุด/เส้นขอบให้มีขนาดคงที่บนจอเสมอ
  const zoomRatio = baseWindow.width / viewBox.width;
  const inverseScale = 1 / zoomRatio;

  // ─── สกอลเมาส์ซูมเข้า/ออก + ลากเลื่อนแผนที่ด้วยเมาส์/นิ้ว ───────────────────
  const svgRef = useRef<SVGSVGElement>(null);
  const latestRef = useRef({ viewBox, aspect, baseWindowWidth: baseWindow.width });
  const suppressClickRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    latestRef.current = { viewBox, aspect, baseWindowWidth: baseWindow.width };
  });

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setSvgSize({ width: rect.width, height: rect.height });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ─── ป้อปอัพค้างแสดงข้อมูลของประเทศ/จังหวัดที่ "เลือกอยู่" (ตอนคลิก ไม่ใช่แค่ hover) ─
  // อ้างอิงตำแหน่งจาก zoomBBox (ขอบเขตจริงของพื้นที่ที่เลือก) แปลงผ่าน viewBox ปัจจุบัน
  // ทำให้ป้อปอัพเกาะติดรูปทรงถูกต้องเสมอ ไม่ว่าจะกำลังเล่นแอนิเมชันซูมอยู่หรือไม่
  const selectedPopup = useMemo(() => {
    const item = selectedArea || selectedCluster;
    if (!item || !zoomBBox || svgSize.width === 0 || svgSize.height === 0) return null;
    const cx = (zoomBBox.minX + zoomBBox.maxX) / 2;
    const topY = zoomBBox.minY;
    const screenX = ((cx - viewBox.x) / viewBox.width) * svgSize.width;
    const screenY = ((topY - viewBox.y) / viewBox.height) * svgSize.height;
    return {
      label: selectedArea ? selectedArea.city : item.country_name,
      count: item.count,
      flag: item.flag,
      x: screenX,
      y: screenY,
    };
  }, [selectedArea, selectedCluster, zoomBBox, viewBox, svgSize]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const { viewBox: cur, aspect: asp, baseWindowWidth } = latestRef.current;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const mouseSvgX = cur.x + px * cur.width;
      const mouseSvgY = cur.y + py * cur.height;

      const factor = Math.exp(-e.deltaY * 0.0015);
      const minWidth = 8;
      const maxWidth = baseWindowWidth;
      const newWidth = Math.min(Math.max(cur.width / factor, minWidth), maxWidth);
      const newHeight = newWidth / asp;
      const scaleChange = newWidth / cur.width;
      const newX = mouseSvgX - (mouseSvgX - cur.x) * scaleChange;
      const newY = mouseSvgY - (mouseSvgY - cur.y) * scaleChange;

      setViewBoxManual(clampPanToWorld({ x: newX, y: newY, width: newWidth, height: newHeight }));
    };
    el.addEventListener('wheel', onWheelNative, { passive: false });
    return () => el.removeEventListener('wheel', onWheelNative);
  }, [setViewBoxManual]);

  // ใช้ window listener แทน setPointerCapture เพื่อไม่ให้เบราว์เซอร์ redirect click ของปุ่ม/เส้น
  // เขตแดนที่กดอยู่ข้างในไปตกที่ <svg> เอง (ทำให้กดหมุด/เขตแดนแล้วไม่มีอะไรเกิดขึ้น)
  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const svgEl = e.currentTarget;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startBox = latestRef.current.viewBox;
    const dragState = { moved: false };
    setIsDragging(true);

    const onMove = (ev: PointerEvent) => {
      const rect = svgEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dxPx = ev.clientX - startClientX;
      const dyPx = ev.clientY - startClientY;
      if (Math.abs(dxPx) > 3 || Math.abs(dyPx) > 3) dragState.moved = true;
      const dxUnits = -(dxPx / rect.width) * startBox.width;
      const dyUnits = -(dyPx / rect.height) * startBox.height;
      setViewBoxManual(
        clampPanToWorld({
          x: startBox.x + dxUnits,
          y: startBox.y + dyUnits,
          width: startBox.width,
          height: startBox.height,
        })
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setIsDragging(false);
      if (dragState.moved) {
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleGuardedClick = (fn: () => void) => () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    fn();
  };

  // ขนาดป้ายหมุดคงที่ตามพิกเซลจอ (ตัวอักษร 12px) ทั้งตอนซูมและทุกความกว้างจอ — เดิมย่อตามการซูมอย่างเดียว
  // ป้ายจึงเล็กจนอ่านไม่ออกบนมือถือ (กรอบแคบ = หน่วย SVG ต่อพิกเซลมาก) · ก่อนวัดขนาดได้ใช้ค่าเดิม
  const pinScale = svgSize.width > 0 ? viewBox.width / svgSize.width : inverseScale;

  return (
    <div className="relative w-full h-full">
      <svg
        ref={svgRef}
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
        className={`w-full h-full touch-none select-none ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={handlePointerDown}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top, containerWidth: rect.width });
        }}
      >
        <rect x={-2000} y={-2000} width={4000} height={4000} fill={palette.sea} />

        {paths.map(({ key, feature, d }) => {
          const p = feature.properties || {};
          const isThaiProvince = !!p.isProvince && !!p.name_th;

          let count = 0;
          let isSelected = false;
          let label = '';
          let flag = '';
          let fill: string;
          let stroke: string;

          if (isThaiProvince) {
            label = p.name_th;
            flag = '🇹🇭';
            count = activeClusters.find((c) => c.country_code === 'TH' && c.city === label)?.count ?? 0;
            isSelected = selectedArea?.country_code === 'TH' && selectedArea?.city === label;
            fill = getThaiProvinceFill(palette, count, isSelected, hoveredLabel === label);
            stroke = getThaiProvinceStroke(palette, count, isSelected);
          } else {
            const c = getClusterForFeature(feature, activeClusters);
            label = c ? c.country_name : p.NAME || p.NAME_LONG || '';
            if (c) {
              flag = c.flag || '';
              count = countryLevelClusters.find((x) => x.country_code === c.country_code)?.count ?? c.count;
              isSelected = !!selectedCluster && !selectedArea && selectedCluster.country_code === c.country_code;
            }
            fill = getCountryFill(palette, !!c, isSelected, hoveredLabel === label);
            stroke = getCountryStroke(palette, !!c, isSelected);
          }

          return (
            <path
              key={key}
              d={d}
              fill={fill}
              stroke={stroke}
              strokeWidth={isSelected ? 1.3 : 0.8}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
              strokeLinecap="round"
              shapeRendering="geometricPrecision"
              onMouseEnter={() => {
                setHoveredLabel(label);
                setHoverInfo({ label, count, flag });
              }}
              onMouseLeave={() => {
                setHoveredLabel(null);
                setHoverInfo(null);
              }}
              onClick={handleGuardedClick(() => {
                if (isThaiProvince) {
                  onClickThaiProvince(label);
                  return;
                }
                const c = getClusterForFeature(feature, activeClusters);
                if (c) {
                  const matched = countryLevelClusters.find((x) => x.country_code === c.country_code) || c;
                  onClickCountry(matched);
                }
              })}
              className="cursor-pointer transition-colors duration-150"
            />
          );
        })}

        {/* หมุดปักตำแหน่งประเทศ/จังหวัด ย่อ/ขยายกลับให้ขนาดคงที่บนจอเสมอไม่ว่าจะซูมแค่ไหน */}
        {pins.map((pin: any) => {
          const [x, y] = projectLngLat(pin.lng, pin.lat);
          const isCountryLevel = !!pin.isCountryLevel;
          const isSelected = isCountryLevel
            ? selectedCluster?.country_code === pin.country_code
            : selectedArea?.city === pin.city && selectedArea?.country_code === pin.country_code;
          const boxW = 160;
          const boxH = 36;

          return (
            <foreignObject
              key={`${pin.country_code}-${pin.city}`}
              x={x - boxW / 2}
              y={y - boxH}
              width={boxW}
              height={boxH}
              style={{ overflow: 'visible', pointerEvents: 'none' }}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  transform: `scale(${pinScale})`,
                  transformOrigin: 'bottom center',
                }}
              >
                {/* หมุดเหมือนบนลูกโลก 3D: แคปซูลพื้น surface ตัวเลขพื้นไล่สีแบรนด์ · หมุดที่เลือก = พื้นไล่สีแบรนด์ ขอบสี surface */}
                <button
                  onClick={handleGuardedClick(() => {
                    if (isCountryLevel) {
                      const matched = countryLevelClusters.find((c) => c.country_code === pin.country_code) || pin;
                      onClickCountry(matched);
                    } else if (pin.country_code === 'TH') {
                      onClickThaiProvince(pin.city);
                    } else {
                      onClickCountry(pin);
                    }
                  })}
                  style={{ pointerEvents: 'auto' }}
                  className={cx(
                    'flex items-center gap-1.5 whitespace-nowrap rounded-full border py-0.5 pl-2 pr-0.5 text-xs font-semibold shadow-card transition-colors',
                    isSelected
                      ? 'border-surface bg-brand text-on-primary shadow-glow-sm'
                      : cx('bg-surface text-fg hover:bg-surface-2', isCountryLevel ? 'border-line' : 'border-link'),
                  )}
                >
                  <span>{pin.flag}</span>
                  <span>{isCountryLevel ? pin.country_name : pin.city}</span>
                  <span
                    className={cx(
                      'rounded-full px-1.5 tabular-nums',
                      isSelected ? 'bg-on-primary text-primary' : 'bg-brand text-on-primary',
                    )}
                  >
                    {pin.count}
                  </span>
                </button>
              </div>
            </foreignObject>
          );
        })}
      </svg>

      {/* ป้อปอัพลอยตามเมาส์ตอน hover เขตแดน/จังหวัด (แทนทูลทิปเบราว์เซอร์ default) */}
      {hoverInfo && mousePos && (
        <div
          className="pointer-events-none absolute z-30 flex max-w-64 items-center gap-2 rounded-control border border-line bg-surface px-3 py-2 text-sm text-fg shadow-pop"
          style={{
            left: mousePos.x + 16,
            top: mousePos.y + 16,
            transform: mousePos.x > mousePos.containerWidth - 160 ? 'translateX(-100%)' : undefined,
          }}
        >
          {hoverInfo.flag ? (
            <span className="text-base leading-none">{hoverInfo.flag}</span>
          ) : (
            <Globe className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
          )}
          <div className="flex min-w-0 flex-col">
            <span className="font-semibold">{hoverInfo.label}</span>
            <span className="inline-flex items-center gap-1 text-xs text-fg-muted">
              {hoverInfo.count > 0 ? (
                <><Users className="h-3.5 w-3.5 shrink-0" aria-hidden />{noun} {hoverInfo.count} คน • คลิกเพื่อดู</>
              ) : `ยังไม่มี${noun}`}
            </span>
          </div>
        </div>
      )}

      {/* ป้อปอัพค้างแสดงหลังคลิกเลือกประเทศ/จังหวัด ลอยเหนือรูปทรงที่เลือกอยู่เสมอ */}
      {selectedPopup && (
        <div
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-[calc(100%+10px)]"
          style={{ left: selectedPopup.x, top: selectedPopup.y }}
        >
          <div className="flex w-max max-w-56 items-center gap-2 rounded-control border border-line bg-surface px-3 py-2 text-sm text-fg shadow-pop">
            <span className="text-base leading-none">{selectedPopup.flag}</span>
            <div className="flex min-w-0 flex-col">
              <span className="font-semibold">{selectedPopup.label}</span>
              <span className="inline-flex items-center gap-1 text-xs text-fg-muted">
                {selectedPopup.count > 0 ? (
                  <><Users className="h-3.5 w-3.5 shrink-0" aria-hidden />{noun} {selectedPopup.count} คน</>
                ) : `ยังไม่มี${noun}`}
              </span>
            </div>
          </div>
          {/* ลูกศรชี้ลงไปที่รูปทรงที่เลือก */}
          <div className="mx-auto h-2.5 w-2.5 -translate-y-1 rotate-45 border-b border-r border-line bg-surface" />
        </div>
      )}
    </div>
  );
}

// ─── ลูกโลก 3D: พื้นโปร่งใส ไม่มีดาว/แสงเรืองรอบโลก ─────────────────────────────
// ผืนผ้าใบโปร่งใส (backgroundColor) ให้เห็นพื้นการ์ด bg-surface ตามธีม · ทะเล/แผ่นดินมาจาก useMapPalette

/**
 * ป้ายชื่อตอนชี้เขตแดน = tooltip ของ globe.gl (div.float-tooltip-kap) ซึ่งไลบรารีตั้งพื้นดำโปร่ง ตัวอักษร 12px ไว้เอง
 * ทับให้เป็นแผงลอยตามธีม (พื้น --surface ตัวอักษร --fg) — ความกว้างสูงสุดครึ่งกรอบตามไลบรารี ข้อความยาวขึ้นบรรทัดใหม่
 */
const GLOBE_TOOLTIP_CSS =
  '.globe-canvas .float-tooltip-kap{padding:8px 12px;border:1px solid var(--line);border-radius:12px;' +
  'background:var(--surface);color:var(--fg);font:inherit;font-size:14px;line-height:1.5;' +
  'box-shadow:0 12px 32px rgb(var(--shadow-color) / 0.16);}';

/** เนื้อหาป้ายชื่อเขตแดน: บรรทัดชื่อ (--fg) + บรรทัดรายละเอียด (--fg-muted) */
function globeLabelHtml(title: string, meta: string): string {
  return (
    `<div style="font-weight:600;color:var(--fg);">${title}</div>` +
    `<div style="margin-top:2px;font-size:12px;color:var(--fg-muted);">${meta}</div>`
  );
}

// ─── ป้ายหมุดบนลูกโลก 3D ─────────────────────────────────────────────────────
// ป้ายเป็น DOM ซ้อนบนผืนผ้าใบ จึงใช้ var(--token) ได้ตรงๆ — สลับโหมดมืดแล้วสีเปลี่ยนเอง
// ปกติ: แคปซูลพื้น --surface ตัวอักษร --fg ตัวเลขจำนวนคนพื้นไล่สีแบรนด์ (--grad-brand) · ที่เลือก: พื้นไล่สีแบรนด์ ขอบสี --surface
// (ตัวหนังสือขาวบน --grad-brand ผ่าน ≥5.1:1 ทุกจุดของไล่สี)
type PinTone = 'default' | 'inset' | 'selected' | 'header';

const PIN_TONES: Record<PinTone, { bg: string; fg: string; border: string; borderWidth: number; countBg: string; countFg: string }> = {
  default: { bg: 'var(--surface)', fg: 'var(--fg)', border: 'var(--line)', borderWidth: 1, countBg: 'var(--grad-brand)', countFg: 'var(--on-primary)' },
  /** หมุดบนโซน 3D แยกขยาย กทม. และปริมณฑล — ขอบสีลิงก์ให้รู้ว่าเป็นส่วนขยาย */
  inset: { bg: 'var(--surface)', fg: 'var(--fg)', border: 'var(--link)', borderWidth: 1, countBg: 'var(--grad-brand)', countFg: 'var(--on-primary)' },
  selected: { bg: 'var(--grad-brand)', fg: 'var(--on-primary)', border: 'var(--surface)', borderWidth: 2, countBg: 'var(--on-primary)', countFg: 'var(--primary)' },
  /** ป้ายหัวข้อโซน 3D แยกขยาย */
  header: { bg: 'var(--primary-soft)', fg: 'var(--primary-soft-fg)', border: 'var(--line)', borderWidth: 1, countBg: 'var(--grad-brand)', countFg: 'var(--on-primary)' },
};

/** กล่องจัดกรอบกับลูกศรให้อยู่กึ่งกลางกัน */
function wrapPin(inner: string): string {
  return `<div style="display:flex;flex-direction:column;align-items:center;">${inner}</div>`;
}

/**
 * ลูกศรใต้ป้าย = สี่เหลี่ยมหมุน 45° สีพื้นเดียวกับกรอบ มีเส้นขอบแค่ 2 ด้านล่าง
 * ครึ่งบนซ้อนทับขอบล่างของกรอบ → เส้นขอบไหลต่อเป็นรูปลูกศรเหมือนกรอบคำพูดชิ้นเดียว
 */
function pinArrowHtml(bg: string, border: string, borderWidth: number, size: number): string {
  const total = size + borderWidth;
  return `<div style="
    width:${size}px;height:${size}px;
    margin-top:-${(total / 2).toFixed(1)}px;
    background:${bg};
    border-right:${borderWidth}px solid ${border};
    border-bottom:${borderWidth}px solid ${border};
    border-bottom-right-radius:2px;
    transform:rotate(45deg);
  "></div>`;
}

/**
 * ป้ายหมุด: [ธง/จุด] ชื่อ [จำนวน] + ลูกศรชี้ตำแหน่ง (ไม่ใส่ลูกศรสำหรับป้ายหัวข้อ)
 * กว้างไม่เกิน 16rem (ป้ายหัวข้อ กทม. ยาวสุดยังพอดีบรรทัดเดียว) — ชื่อที่ยาวกว่านั้นขึ้นบรรทัดใหม่ ไม่ล้นจอมือถือ
 */
function pinHtml(tone: PinTone, label: string, count: string, lead: string, arrowSize: number | null): string {
  const t = PIN_TONES[tone];
  const box = `<div style="
    display:flex;align-items:center;gap:6px;max-width:16rem;
    padding:4px 4px 4px 10px;border-radius:999px;
    background:${t.bg};color:${t.fg};border:${t.borderWidth}px solid ${t.border};
    box-shadow:0 2px 6px rgb(var(--shadow-color) / 0.22);
    font-family:inherit;font-size:13px;line-height:1.4;white-space:nowrap;
  ">${lead}<span style="min-width:0;font-weight:600;">${label}</span><span style="
    flex-shrink:0;padding:0 7px;border-radius:999px;
    background:${t.countBg};color:${t.countFg};font-weight:600;
  ">${count}</span></div>`;
  return wrapPin(arrowSize ? box + pinArrowHtml(t.bg, t.border, t.borderWidth, arrowSize) : box);
}

// ─── Natural Earth Country Name / ISO Mapping ────────────────────────────────
const COUNTRY_GEO_MAP: Record<string, string[]> = {
  TH: ['TH', 'THA', 'Thailand'],
  JP: ['JP', 'JPN', 'Japan'],
  SG: ['SG', 'SGP', 'Singapore'],
  US: ['US', 'USA', 'United States of America', 'United States'],
  AU: ['AU', 'AUS', 'Australia'],
  DE: ['DE', 'DEU', 'Germany'],
  GB: ['GB', 'GBR', 'United Kingdom'],
  CA: ['CA', 'CAN', 'Canada'],
  KR: ['KR', 'KOR', 'South Korea', 'Korea, Republic of'],
  NL: ['NL', 'NLD', 'Netherlands'],
  FR: ['FR', 'FRA', 'France'],
  CH: ['CH', 'CHE', 'Switzerland'],
  AE: ['AE', 'ARE', 'United Arab Emirates'],
  CN: ['CN', 'CHN', 'China'],
  TW: ['TW', 'TWN', 'Taiwan'],
};

function getClusterForFeature(feature: any, clusters: GlobeCountryCluster[]): GlobeCountryCluster | undefined {
  const p = feature.properties || {};
  if (p.isProvince && p.name_th) {
    return clusters.find((c) => c.country_code === 'TH' && c.city === p.name_th);
  }

  const iso2 = p.ISO_A2;
  const iso3 = p.ISO_A3 || p.ADM0_A3;
  const name = p.NAME || p.NAME_LONG;

  for (const [code, aliases] of Object.entries(COUNTRY_GEO_MAP)) {
    if (
      (iso2 && iso2 !== '-99' && aliases.includes(iso2)) ||
      (iso3 && aliases.includes(iso3)) ||
      (name && aliases.includes(name))
    ) {
      return clusters.find((c) => c.country_code === code);
    }
  }
  return undefined;
}

// ─── ลดงานวาดของลูกโลก 3D ─────────────────────────────────────────────────────
// เดิมทุกประเทศ (~250) เป็นรูปทรง 3D แยกชิ้น = draw call ราว 750 ครั้งต่อเฟรม + ยิงเมาส์ตรวจทุกชิ้น → หมุนแล้วกระตุก
// ตอนนี้: ประเทศที่กดได้ (อยู่ใน COUNTRY_GEO_MAP) + เพื่อนบ้านรอบไทย + 77 จังหวัด เป็นรูปทรง 3D
// ประเทศที่เหลือวาดรวมลงภาพพื้นผิวลูกโลกภาพเดียว (สีเดียวกับเดิมจาก mapPalette) — กดไม่ได้อยู่แล้วตั้งแต่เดิม
const NEIGHBOR_BBOX = { minLng: 88, maxLng: 112, minLat: -6, maxLat: 30 };

function featureRings(feature: any): number[][][][] {
  const g = feature?.geometry;
  if (!g) return [];
  if (g.type === 'Polygon') return [g.coordinates];
  if (g.type === 'MultiPolygon') return g.coordinates;
  return [];
}

function isForegroundFeature(feature: any): boolean {
  const p = feature.properties || {};
  if (p.isProvince) return true;
  const iso2 = p.ISO_A2;
  const iso3 = p.ISO_A3 || p.ADM0_A3;
  const name = p.NAME || p.NAME_LONG;
  for (const aliases of Object.values(COUNTRY_GEO_MAP)) {
    if ((iso2 && iso2 !== '-99' && aliases.includes(iso2)) || (iso3 && aliases.includes(iso3)) || (name && aliases.includes(name))) {
      return true;
    }
  }
  // เพื่อนบ้านรอบไทย: ซูมเข้าไทยแล้วต้องคม (ภาพพื้นผิวความละเอียดจำกัด ซูมใกล้จะเบลอ)
  for (const poly of featureRings(feature)) {
    for (const [lng, lat] of poly[0] ?? []) {
      if (lng >= NEIGHBOR_BBOX.minLng && lng <= NEIGHBOR_BBOX.maxLng && lat >= NEIGHBOR_BBOX.minLat && lat <= NEIGHBOR_BBOX.maxLat) return true;
    }
  }
  return false;
}

function ringAreaDeg2(ring: number[][]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  return Math.abs(a / 2);
}

/**
 * ประเทศที่เป็นรูปทรง 3D: ตัดเกาะเล็ก (< 0.5 ตร.องศา) ออก เหลือผืนหลัก — ลูกโลกสร้าง 1 ชิ้นต่อเกาะ
 * (แคนาดา/อินโดนีเซีย/ญี่ปุ่นมีหลายร้อยเกาะ) เกาะเล็กยังเห็นบนภาพพื้นผิว · จังหวัดไทยเก็บครบทุกเกาะ (กดได้)
 */
function simplifyForGlobe(feature: any): any {
  if (feature.properties?.isProvince || feature.geometry?.type !== 'MultiPolygon') return feature;
  const parts: number[][][][] = feature.geometry.coordinates;
  const areas = parts.map((poly) => ringAreaDeg2(poly[0] ?? []));
  const largest = Math.max(...areas);
  const kept = parts.filter((_, i) => areas[i] >= 0.5 || areas[i] === largest);
  if (kept.length === parts.length) return feature;
  return { ...feature, geometry: { type: 'MultiPolygon', coordinates: kept } };
}

/** วาดแผ่นดินทุกประเทศ (ยกเว้นจังหวัดไทยที่เป็นรูปทรง 3D) ลงภาพ equirectangular ใช้เป็นพื้นผิวลูกโลก */
function buildLandTexture(features: any[], palette: MapPalette, width: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined' || features.length === 0) return null;
  const height = width / 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const sx = width / 360;
  const sy = height / 180;
  ctx.fillStyle = palette.sea;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = palette.land;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = Math.max(1, width / 3072);
  ctx.lineJoin = 'round';

  for (const f of features) {
    if (f.properties?.isProvince) continue;
    for (const poly of featureRings(f)) {
      // ต่อเส้นแวงให้ต่อเนื่อง (รูปทรงที่ข้ามเส้น 180°) แล้ววาดซ้ำฝั่งตรงข้ามเมื่อหลุดขอบ
      let minLng = Infinity;
      let maxLng = -Infinity;
      const unwrapped = poly.map((ring) => {
        let prev: number | null = null;
        return ring.map(([lng, lat]) => {
          let x = lng;
          if (prev !== null) {
            while (x - prev > 180) x -= 360;
            while (x - prev < -180) x += 360;
          }
          prev = x;
          if (x < minLng) minLng = x;
          if (x > maxLng) maxLng = x;
          return [x, lat] as [number, number];
        });
      });
      const offsets = [0];
      if (minLng < -180) offsets.push(360);
      if (maxLng > 180) offsets.push(-360);
      for (const off of offsets) {
        ctx.beginPath();
        for (const ring of unwrapped) {
          ring.forEach(([lng, lat], i) => {
            const x = (lng + off + 180) * sx;
            const y = (90 - lat) * sy;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.closePath();
        }
        ctx.fill('evenodd');
        ctx.stroke();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// ─── สีประจำตัวคน (คงที่ตาม id) — ใช้กับวงไล่สีรอบรูป/ตัวอักษรย่อ ให้รายชื่อมีสีสันแต่ไม่สุ่มทุกครั้ง ─────
// สีเดียว (ผู้ใช้ไม่ชอบหลายสี "สีมันเละเทะ" 28 ธ.ค. 2569) — เก็บฟังก์ชันไว้ ถ้าจะกลับไปหลายสีแก้ที่นี่ที่เดียว
const PERSON_TONES: TileTone[] = ['brand'];
function personTone(id: GlobeAlumni['id']): TileTone {
  const key = String(id);
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return PERSON_TONES[hash % PERSON_TONES.length];
}

// ─── แถวรายชื่อศิษย์เก่า (อยู่ในการ์ดรายละเอียด จึงไม่มีกรอบ/เงาของตัวเอง) — เป็น <button> กดด้วยคีย์บอร์ดได้ ───
function AlumniCard({ alumni, onClick }: { alumni: GlobeAlumni; onClick?: () => void }) {
  const isStudent = alumni.student_status === 'student';
  const StatusIcon = isStudent ? BookOpen : GraduationCap;
  const tone = personTone(alumni.id);
  return (
    <button
      type="button"
      data-alumni-row
      onClick={onClick}
      className="flex w-full items-start gap-3 rounded-control p-3 text-left transition-colors hover:bg-surface-2"
    >
      <span className="relative shrink-0">
        {/* วงไล่สีรอบรูป (โทนเดียวกับกล่องไอคอน) */}
        <span className={cx('block rounded-full bg-linear-to-br p-[2px]', TILE_TONE[tone])}>
          {alumni.avatar_url ? (
            <img
              src={sizedSrc(alumni.avatar_url, 44)}
              width={44}
              height={44}
              loading="lazy"
              decoding="async"
              alt={alumni.name}
              className="h-11 w-11 rounded-full bg-surface object-cover ring-2 ring-surface"
            />
          ) : (
            <span className="flex h-11 w-11 items-center justify-center rounded-full text-base font-bold text-white">
              {alumni.name.charAt(0)}
            </span>
          )}
        </span>
        <span
          title={isStudent ? 'ศิษย์ปัจจุบัน' : 'ศิษย์เก่า'}
          className={cx(
            'absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-surface',
            isStudent ? 'bg-primary' : 'bg-success',
          )}
        >
          <StatusIcon className="h-3 w-3 text-white" aria-hidden />
          <span className="sr-only">{isStudent ? 'ศิษย์ปัจจุบัน' : 'ศิษย์เก่า'}</span>
        </span>
      </span>
      <span className="block min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 break-words text-sm font-semibold text-fg">
            {alumni.name}
          </span>
          {alumni.generation && (
            <Badge tone="accent" className="shrink-0 font-semibold">
              {alumni.generation}
              {alumni.student_status === 'student' && ' · ศิษย์ปัจจุบัน'}
            </Badge>
          )}
        </span>
        <span className="mt-0.5 block break-words text-sm text-fg-muted">
          {alumni.position || (isStudent ? 'ศิษย์ปัจจุบัน CSMJU' : 'ศิษย์เก่า CSMJU')}
        </span>
        {alumni.company && (
          <span className="mt-1 flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5 shrink-0 text-fg-muted" aria-hidden />
            <span className="min-w-0 break-words text-sm text-fg-muted">{alumni.company}</span>
          </span>
        )}
        <span className="mt-1 flex items-center gap-1.5 text-xs text-fg-muted">
          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{alumni.city}</span>
        </span>
      </span>
    </button>
  );
}

// ─── Modal แสดงโปรไฟล์ศิษย์เก่าฉบับเต็ม ─────────────────────────────────────────
function AlumniProfileModal({
  alumni,
  onClose,
}: {
  alumni: GlobeAlumni;
  onClose: () => void;
}) {
  const [lineCopied, setLineCopied] = useState(false);

  async function copyLineId(lineId: string) {
    try {
      await navigator.clipboard.writeText(lineId);
      setLineCopied(true);
      setTimeout(() => setLineCopied(false), 1800);
    } catch {
      // บางเบราว์เซอร์ไม่อนุญาตให้คัดลอก — ผู้ใช้ยังเห็น ID บนปุ่มและคัดลอกเองได้
    }
  }

  return (
    <ModalPortal onClose={onClose}>
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 animate-fade-in"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="alumni-profile-name"
          onClick={(e) => e.stopPropagation()}
          className="relative isolate max-h-[90dvh] w-full max-w-md space-y-4 overflow-y-auto overflow-x-hidden rounded-2xl border border-line bg-surface p-5 shadow-pop sm:p-6"
        >
          {/* แสงฟุ้งด้านบน (ตกแต่ง) — โทนเดียวกับวงรอบรูป */}
          <span
            className={cx(
              'pointer-events-none absolute -top-20 left-1/2 -z-10 h-48 w-72 -translate-x-1/2 rounded-full bg-linear-to-br opacity-20 blur-3xl',
              TILE_TONE[personTone(alumni.id)],
            )}
            aria-hidden
          />
          <button
            onClick={onClose}
            aria-label="ปิด"
            className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>

          {/* Profile Header */}
          <div className="text-center space-y-3">
            <div className="relative inline-block">
              {/* วงไล่สีรอบรูปโปรไฟล์ */}
              <span className={cx('mx-auto block rounded-full bg-linear-to-br p-1 shadow-card', TILE_TONE[personTone(alumni.id)])}>
                {alumni.avatar_url ? (
                  <img
                    src={sizedSrc(alumni.avatar_url, 112)}
                    width={112}
                    height={112}
                    alt={alumni.name}
                    className="h-28 w-28 rounded-full bg-surface object-cover ring-4 ring-surface"
                  />
                ) : (
                  <span className="flex h-28 w-28 items-center justify-center rounded-full bg-surface ring-4 ring-surface">
                    <span className="text-gradient text-4xl font-bold">{alumni.name.charAt(0)}</span>
                  </span>
                )}
              </span>
              {alumni.student_status === 'student' ? (
                <span className="absolute -bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border-2 border-surface bg-brand px-2.5 py-0.5 text-xs font-semibold text-on-primary">
                  <BookOpen className="h-3.5 w-3.5" aria-hidden /> ศิษย์ปัจจุบัน CSMJU
                </span>
              ) : (
                <span className="absolute -bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border-2 border-surface bg-success px-2.5 py-0.5 text-xs font-semibold text-white">
                  <GraduationCap className="h-3.5 w-3.5" aria-hidden /> ศิษย์เก่า CSMJU
                </span>
              )}
            </div>

            <div className="pt-1">
              <div className="mb-1.5 flex flex-wrap items-center justify-center gap-1.5">
                {alumni.generation && (
                  <Badge tone="accent" className="font-semibold">
                    {alumni.generation}
                  </Badge>
                )}
                <Badge>
                  {alumni.student_status === 'student' ? 'ศิษย์ปัจจุบัน' : 'ศิษย์เก่า'}
                </Badge>
                <Badge>
                  {alumni.country_name}
                </Badge>
              </div>
              <h2 id="alumni-profile-name" className="break-words text-xl font-bold text-fg">{alumni.name}</h2>
              <p className="mt-0.5 flex items-center justify-center gap-1 text-sm text-fg-muted">
                <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                <span>{alumni.city} • {alumni.country_name}</span>
              </p>
            </div>
          </div>

          {/* Job & Location Details — ไม่มีข้อมูลงานเลย (เช่น ศิษย์ปัจจุบันที่ยังไม่ทำงาน) ไม่ต้องโชว์กล่องว่าง
              พื้นรองไม่มีกรอบ (อยู่ในการ์ดป๊อปอัปแล้ว ไม่ซ้อนกรอบ) */}
          {(alumni.position || alumni.company || alumni.career_type) && (
          <div className="space-y-3 rounded-control bg-surface-2 p-4 text-left">
            {alumni.position && (
              <div className="flex items-start gap-3">
                <IconTile icon={Briefcase} tone="blue" size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-fg-muted">ตำแหน่งงาน</p>
                  <p className="break-words text-sm font-semibold text-fg">{alumni.position}</p>
                </div>
              </div>
            )}

            {alumni.company && (
              <div className="flex items-start gap-3">
                <IconTile icon={Building2} tone="cyan" size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-fg-muted">บริษัท / หน่วยงาน</p>
                  <p className="break-words text-sm font-semibold text-fg">{alumni.company}</p>
                </div>
              </div>
            )}

            {alumni.career_type && (
              <div className="flex items-start gap-3">
                <IconTile icon={Sparkles} tone="pink" size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-fg-muted">กลุ่มสายอาชีพ</p>
                  <p className="break-words text-sm font-semibold text-fg">{alumni.career_type}</p>
                </div>
              </div>
            )}
          </div>
          )}

          {/* ช่องทางติดต่อ — server ส่งมาเฉพาะค่าที่เจ้าตัวเปิดให้เห็น และผ่านกฎรูปแบบแล้ว (map.service) */}
          {(alumni.facebook_url || alumni.line_id) && (
            <div className="flex flex-col gap-2">
              {alumni.facebook_url && (
                <a
                  href={facebookProfileUrl(alumni.facebook_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={socialLinkClass('facebook', 'w-full min-w-0')}
                >
                  <FacebookIcon className="h-5 w-5" />
                  <span className="truncate">เปิด Facebook</span>
                </a>
              )}
              {alumni.line_id && (
                <div className="flex gap-2">
                  <a
                    href={lineAddFriendUrl(alumni.line_id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={socialLinkClass('line', 'min-w-0 flex-1')}
                  >
                    <LineIcon className="h-5 w-5" />
                    <span className="truncate">LINE: {alumni.line_id}</span>
                  </a>
                  <Button
                    variant="secondary"
                    onClick={() => copyLineId(alumni.line_id!)}
                    aria-label={lineCopied ? 'คัดลอก LINE ID แล้ว' : 'คัดลอก LINE ID'}
                    className="shrink-0"
                  >
                    {lineCopied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                    {lineCopied ? 'คัดลอกแล้ว' : 'คัดลอก'}
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end">
            <Button variant="secondary" onClick={onClose}>
              ปิดหน้าต่าง
            </Button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

// ─── ตัวเลือกแบบแบ่งช่อง: รางแคปซูล · ช่องที่เลือก = แคปซูลไล่สีแบรนด์ + เรืองแสง (กติกาสถานะเลือกของระบบดีไซน์) ──
const SEGMENT_TRACK = 'inline-flex flex-wrap items-center gap-1 rounded-full bg-surface-2 p-1';

function segmentClass(active: boolean) {
  // px-2.5 บนมือถือ: ตัวกรอง 3 ช่องยังอยู่แถวเดียวในจอกว้าง 360px
  return cx(
    'inline-flex min-h-9 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold transition-[background-color,box-shadow,color] sm:px-3.5',
    active ? 'bg-brand text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface hover:text-fg',
  );
}

/** ชิปเลือกพื้นที่ในการ์ดรายละเอียด: ที่เลือก = แคปซูลไล่สี + เรืองแสง · ไม่เลือก = ขอบบาง ตัวหนังสือรอง */
function chipClass(active: boolean) {
  return cx(
    'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-[background-color,box-shadow,color]',
    active ? 'bg-brand text-on-primary shadow-glow-sm' : 'border border-line text-fg-muted hover:bg-surface-2 hover:text-fg',
  );
}

function chipCountClass(active: boolean) {
  return cx('rounded-full px-1.5 text-xs tabular-nums', active ? 'bg-on-primary/20 text-on-primary' : 'bg-surface-2 text-fg-muted');
}

export function GlobePanel({
  hometownData = [],
  workplaceData = [],
}: GlobePanelProps) {
  const globeRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 720, height: 620 });
  const [mode, setMode] = useState<MapMode>('hometown');
  // กรองตาม users.student_status — แยกศิษย์เก่ากับศิษย์ปัจจุบันบนแผนที่
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [mapView, setMapView] = useState<'3d' | '2d'>('3d');
  const [globeTheme] = useState<GlobeTheme>('clean');
  const [selectedCluster, setSelectedCluster] = useState<GlobeCountryCluster | null>(null);
  const [selectedArea, setSelectedArea] = useState<GlobeCountryCluster | null>(null);
  const [selectedAlumnus, setSelectedAlumnus] = useState<GlobeAlumni | null>(null);
  const [isZoomedIn, setIsZoomedIn] = useState(false);
  // ยังไม่ได้ต่อเข้ากับ controls ของลูกโลก (ลูกโลกไม่หมุนเอง) — เอาป้าย "กำลังหมุนโลก" ออกแล้ว เก็บ state ไว้เผื่อทำหมุนอัตโนมัติจริง
  const [, setAutoRotate] = useState(true);
  const [globeReady, setGlobeReady] = useState(false);
  const [allPolygons, setAllPolygons] = useState<any[]>([]);
  const noun = memberNoun(statusFilter);
  const mapPalette = useMapPalette();

  // ─── Fetch GeoJSON: World Countries + Thailand 77 Provinces ─────────────────
  useEffect(() => {
    Promise.all([
      // ขอบประเทศ Natural Earth 10m ชุดเดียวกับไฟล์จังหวัด — พรมแดนไทยกับเพื่อนบ้านตรงกันเป๊ะ
      // (เดิมโหลด 110m จาก GitHub เส้นหยาบทับเข้ามาในไทย) สร้างใหม่ได้ด้วย scripts/build-world-map.mjs
      fetch('/world-countries.geojson')
        .then((r) => r.json())
        .catch(() => ({ features: [] })),
      fetch('/thailand-provinces.geojson')
        .then((r) => r.json())
        .catch(() => ({ features: [] })),
    ]).then(([worldData, thaiData]) => {
      // Filter out Thailand from world polygon so Thailand is divided into all 77 real province territories!
      const otherCountries = (worldData.features || []).filter((f: any) => {
        const p = f.properties || {};
        const iso = p.ISO_A2 || p.ISO_A3;
        const name = p.NAME || p.NAME_LONG;
        return iso !== 'TH' && iso !== 'THA' && name !== 'Thailand';
      });

      // Mark Thai features with isProvince = true and ensure name_th is present
      const thaiProvinces = (thaiData.features || []).map((f: any) => ({
        ...f,
        properties: {
          ...f.properties,
          isProvince: true,
          country_code: 'TH',
        },
      }));

      // สร้างรูปทรง 3D แยกขยายสำหรับ กทม. และ 5 จังหวัดปริมณฑล ในน่านน้ำทะเลอันดามัน
      const metro3DProvinces = (thaiData.features || [])
        .filter((f: any) => METRO_PROVINCES.includes(f.properties?.name_th))
        .map((f: any) => ({
          type: 'Feature',
          properties: {
            ...f.properties,
            isProvince: true,
            isMetro3D: true,
            country_code: 'TH',
            name_th: f.properties?.name_th,
            name: `${f.properties?.name_th} (3D ขยาย)`,
          },
          geometry: {
            type: f.geometry.type,
            coordinates: transformCoords(f.geometry.coordinates),
          },
        }));

      setAllPolygons([...otherCountries, ...thaiProvinces, ...metro3DProvinces]);
    });
  }, []);

  // Responsive container measurement
  useEffect(() => {
    if (!containerRef.current) return;
    const update = () => {
      if (containerRef.current) {
        const w = containerRef.current.clientWidth;
        // ลูกโลกเต็มความกว้างแล้ว — สูงตามจอ (เผื่อหัวหน้า ~140px) ไม่ต่ำกว่า 560 ไม่เกิน 900
        setDimensions({
          width: w,
          height: Math.max(560, Math.min(Math.round(w * 0.85), window.innerHeight - 140, 900)),
        });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(containerRef.current);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  // ─── Dynamically Build Clusters from Thailand DB + International DB ─────────
  const activeClusters = useMemo(() => {
    const rawIntlClusters = GLOBE_CLUSTERS.filter((c) => c.country_code !== 'TH');
    const rawSource = mode === 'hometown' ? hometownData : workplaceData;

    if (!rawSource || rawSource.length === 0) {
      return GLOBE_CLUSTERS;
    }

    const source =
      statusFilter === 'all'
        ? rawSource
        : rawSource.filter((p) => (p.student_status === 'studying' ? 'studying' : 'alumni') === statusFilter);

    const thaiPoints: MapPoint[] = [];
    const intlPoints: MapPoint[] = [];

    for (const p of source) {
      const isIntl =
        p.is_international ||
        p.region === 'ต่างประเทศ' ||
        (p.country_code && p.country_code !== 'TH') ||
        p.province_name?.includes('ต่างประเทศ') ||
        p.province_name?.includes('Japan') ||
        p.province_name?.includes('Singapore') ||
        p.province_name?.includes('USA') ||
        p.province_name?.includes('Australia') ||
        p.province_name?.includes('Germany') ||
        p.province_name?.includes('UK');

      if (isIntl) {
        intlPoints.push(p);
      } else {
        thaiPoints.push(p);
      }
    }

    // Group Thai database alumni by province
    const provMap = new Map<string, MapPoint[]>();
    for (const p of thaiPoints) {
      const pName = p.province_name || (p as any).provinceName;
      if (!pName) continue;
      const list = provMap.get(pName) ?? [];
      list.push(p);
      provMap.set(pName, list);
    }

    const thaiClusters: GlobeCountryCluster[] = Array.from(provMap.entries()).map(
      ([provName, people]) => {
        const coords = getProvinceCoords(provName);
        return {
          country_code: 'TH',
          country_name: 'ประเทศไทย',
          city: provName,
          lat: coords.lat,
          lng: coords.lng,
          count: people.length,
          flag: '🇹🇭',
          alumni: people.map((a) => ({
            id: a.id,
            name: a.name,
            avatar_url: a.avatar_url,
            position: a.position,
            company: a.company,
            generation: a.generation,
            career_type: a.career_type,
            facebook_url: a.facebook_url,
            line_id: a.line_id,
            country_code: 'TH',
            country_name: 'ประเทศไทย',
            city: provName,
            lat: coords.lat,
            lng: coords.lng,
            student_status: (a.student_status === 'studying' ? 'student' : 'alumni') as any,
          })),
          region: 'thailand',
        };
      }
    );

    // Deep clone intl clusters so we can augment them with real registered alumni
    const intlClusters: GlobeCountryCluster[] = rawIntlClusters.map((c) => ({
      ...c,
      alumni: [...c.alumni],
    }));

    for (const p of intlPoints) {
      const cluster = intlClusters.find(
        (c) =>
          (p.country_code && c.country_code === p.country_code) ||
          (p.province_name && (p.province_name.includes(c.country_name) || c.country_name.includes(p.province_name)))
      );

      // ไม่มีพิกัด (ทั้งของเมืองและของกลุ่มประเทศ) = ไม่ปักหมุด — เดิมปักไว้ที่โตเกียวเป็นค่าตั้งต้น
      const pLat = p.lat ?? cluster?.lat;
      const pLng = p.lng ?? cluster?.lng;
      if (pLat == null || pLng == null) continue;
      const pCountryName = cluster?.country_name || p.province_name || 'ต่างประเทศ';
      const pCity = p.city || cluster?.city || pCountryName;

      const alumnusObj: GlobeAlumni = {
        id: p.id,
        name: p.name,
        avatar_url: p.avatar_url,
        position: p.position || undefined,
        company: p.company || undefined,
        generation: p.generation,
        career_type: p.career_type,
        facebook_url: p.facebook_url,
        line_id: p.line_id,
        country_code: p.country_code || cluster?.country_code || 'INTL',
        country_name: pCountryName,
        city: pCity,
        lat: pLat,
        lng: pLng,
        student_status: (p.student_status === 'studying' ? 'student' : 'alumni') as any,
      };

      if (cluster) {
        // Prepend so real registered alumnus shows at top
        cluster.alumni = [alumnusObj, ...cluster.alumni];
        cluster.count += 1;
      } else {
        const newCluster: GlobeCountryCluster = {
          country_code: p.country_code || 'INTL',
          country_name: pCountryName,
          city: pCity,
          lat: pLat,
          lng: pLng,
          count: 1,
          flag: p.flag || '', // ไม่มีธงจริง → ช่องธงแสดงไอคอนลูกโลก (ไม่ใช้อีโมจิแทน)
          alumni: [alumnusObj],
          region: 'asia',
        };
        intlClusters.push(newCluster);
      }
    }

    thaiClusters.sort((a, b) => b.count - a.count);
    return [...thaiClusters, ...intlClusters];
  }, [mode, statusFilter, hometownData, workplaceData]);

  // Clean material (ทะเล) — สีตามธีมจาก token สร้างใหม่เมื่อสลับโหมดสว่าง/มืด
  // พื้นผิวลูกโลก = ทะเล + แผ่นดินทุกประเทศวาดลงภาพเดียว (ประเทศ/จังหวัดที่กดได้เป็นรูปทรง 3D ทับด้านบน)
  // จอเล็กใช้ภาพ 2048 พอ (หน่วยความจำ GPU น้อยกว่า 4 เท่า)
  const landTexture = useMemo(
    () => buildLandTexture(allPolygons, mapPalette, typeof window !== 'undefined' && window.innerWidth < 768 ? 2048 : 4096),
    [allPolygons, mapPalette]
  );
  useEffect(() => () => landTexture?.dispose(), [landTexture]);
  const globeMaterial = useMemo(() => {
    // ทะเลไม่รับแสง (MeshBasic) — แบบมีแสงสีจะไล่จากขาวไปเทาม่วงหม่นตามมุม ให้สีเรียบเท่ากับแผนที่ 2D
    return landTexture
      ? new THREE.MeshBasicMaterial({ map: landTexture })
      : new THREE.MeshBasicMaterial({ color: mapPalette.sea });
  }, [landTexture, mapPalette.sea]);
  useEffect(() => () => globeMaterial.dispose(), [globeMaterial]);

  // Globe ready callback
  const handleGlobeReady = useCallback(() => {
    setGlobeReady(true);
    // จอความละเอียดสูง (มือถือ/โน้ตบุ๊ก DPR 2–3) วาดเกิน 1.5 เท่าแทบไม่ต่างตาแต่หนักขึ้นหลายเท่า
    globeRef.current?.renderer?.()?.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    if (globeRef.current) {
      globeRef.current.pointOfView({ lat: 14, lng: 101, altitude: 2.0 }, 0);
    }
  }, []);

  // ─── ซูมเข้าไปยังประเทศ (Country Level) ──────────────────────────────────────
  const handleZoomCountry = useCallback((cluster: GlobeCountryCluster) => {
    setSelectedCluster(cluster);
    setSelectedArea(null);
    setIsZoomedIn(true);
    setAutoRotate(false);
    if (globeRef.current) {
      globeRef.current.pointOfView(
        { lat: cluster.lat, lng: cluster.lng, altitude: 0.32 },
        1400
      );
    }
  }, []);

  // ─── ซูมเจาะจงลึกเข้าไปยังพื้นที่ / จังหวัดนั้นๆ (Area Level) ─────────────────
  const handleSelectArea = useCallback((area: GlobeCountryCluster) => {
    setSelectedCluster(area);
    setSelectedArea(area);
    setIsZoomedIn(true);
    setAutoRotate(false);
    if (globeRef.current) {
      globeRef.current.pointOfView(
        { lat: area.lat, lng: area.lng, altitude: 0.16 },
        1200
      );
    }
  }, []);

  // ซูมออกกลับมุมมองประเทศ
  const handleResetToCountry = useCallback(() => {
    if (!selectedCluster) return;
    setSelectedArea(null);
    if (globeRef.current) {
      globeRef.current.pointOfView(
        { lat: selectedCluster.lat, lng: selectedCluster.lng, altitude: 0.32 },
        1200
      );
    }
  }, [selectedCluster]);

  // ซูมออกกลับภาพรวมโลก
  const handleResetZoom = useCallback(() => {
    setSelectedCluster(null);
    setSelectedArea(null);
    setIsZoomedIn(false);
    setAutoRotate(true);
    if (globeRef.current) {
      globeRef.current.pointOfView(
        { lat: 14, lng: 101, altitude: 2.1 },
        1400
      );
    }
  }, []);

  // รายชื่อพื้นที่ในประเทศที่เลือก
  const countryAreas = useMemo(() => {
    if (!selectedCluster) return [];
    return activeClusters.filter((c) => c.country_code === selectedCluster.country_code);
  }, [selectedCluster, activeClusters]);

  // รายชื่อศิษย์เก่าที่จะแสดง
  const displayedAlumni = useMemo(() => {
    if (!selectedCluster) return [];
    if (selectedArea) {
      const match = activeClusters.find(
        (c) => c.country_code === selectedArea.country_code && c.city === selectedArea.city
      );
      return match ? match.alumni : [];
    }
    return countryAreas.flatMap((c) => c.alumni);
  }, [selectedCluster, selectedArea, countryAreas, activeClusters]);

  const selectedCountryTotalCount = countryAreas.reduce((sum, c) => sum + c.count, 0);

  // ─── รวบรวมข้อมูลระดับประเทศ (Country Level) สำหรับมุมมองตอนซูมออก ───────────
  const countryLevelClusters = useMemo(() => {
    const map = new Map<string, GlobeCountryCluster & { isCountryLevel?: boolean }>();
    for (const c of activeClusters) {
      const existing = map.get(c.country_code);
      if (!existing) {
        let cLat = c.lat;
        let cLng = c.lng;
        // พิกัดศูนย์กลางประเทศไทย
        if (c.country_code === 'TH') {
          cLat = 14.8;
          cLng = 100.8;
        }
        map.set(c.country_code, {
          country_code: c.country_code,
          country_name: c.country_name,
          city: c.country_name,
          lat: cLat,
          lng: cLng,
          count: c.count,
          flag: c.flag,
          alumni: [...c.alumni],
          region: c.region,
          isCountryLevel: true,
        });
      } else {
        existing.count += c.count;
        existing.alumni.push(...c.alumni);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [activeClusters]);

  // ─── คลิกจังหวัดไทย (ใช้ร่วมกันทั้งเขตแดนบนลูกโลก 3D และแผนที่ 2D) ───────────
  const handleClickThaiProvince = useCallback(
    (provName: string) => {
      if (!isZoomedIn || selectedCluster?.country_code !== 'TH') {
        const thaiCountry = countryLevelClusters.find((c) => c.country_code === 'TH') || {
          country_code: 'TH',
          country_name: 'ประเทศไทย',
          city: 'ประเทศไทย',
          lat: 14.8,
          lng: 100.8,
          count: 0,
          flag: '🇹🇭',
          alumni: [],
          region: 'thailand' as const,
        };
        handleZoomCountry(thaiCountry);
        return;
      }

      const clusterMatch = activeClusters.find((c) => c.country_code === 'TH' && c.city === provName);
      if (clusterMatch) {
        handleSelectArea(clusterMatch);
      } else {
        const coords = getProvinceCoords(provName);
        handleSelectArea({
          country_code: 'TH',
          country_name: 'ประเทศไทย',
          city: provName,
          lat: coords.lat,
          lng: coords.lng,
          count: 0,
          flag: '🇹🇭',
          alumni: [],
          region: 'thailand',
        });
      }
    },
    [isZoomedIn, selectedCluster, countryLevelClusters, activeClusters, handleZoomCountry, handleSelectArea]
  );

  // ─── สลับมุมมองแผนที่ 2D/3D (คงตำแหน่งประเทศ/พื้นที่ที่เลือกไว้เดิม) ──────────
  const handleSetMapView = useCallback((view: '3d' | '2d') => {
    setMapView(view);
  }, []);

  // ─── ข้อมูลศิษย์เก่าในเขต กทม. และปริมณฑล สำหรับ Inset แยกขยาย ───────────────
  const metroClusters = useMemo(() => {
    return METRO_PROVINCES.map((pName) => {
      const match = activeClusters.find((c) => c.country_code === 'TH' && c.city === pName);
      if (match) return match;
      const coords = getProvinceCoords(pName);
      return {
        country_code: 'TH',
        country_name: 'ประเทศไทย',
        city: pName,
        lat: coords.lat,
        lng: coords.lng,
        count: 0,
        flag: '🇹🇭',
        alumni: [],
        region: 'thailand' as const,
      };
    });
  }, [activeClusters]);

  const totalMetroAlumni = metroClusters.reduce((sum, c) => sum + c.count, 0);

  // ─── Polygons ที่จะแสดงบนลูกโลก 3D (รวมรูปทรง 3D แยกขยายเมื่อซูมเข้าดูประเทศไทย) ─
  const foregroundPolygons = useMemo(() => allPolygons.filter(isForegroundFeature).map(simplifyForGlobe), [allPolygons]);
  const activePolygons = useMemo(() => {
    if (isZoomedIn && selectedCluster?.country_code === 'TH') {
      return foregroundPolygons;
    }
    return foregroundPolygons.filter((p: any) => !p.properties?.isMetro3D);
  }, [foregroundPolygons, isZoomedIn, selectedCluster]);


  // ─── หมุดที่จะแสดงผลบนลูกโลก (รวมหมุด 3D Inset เมื่อซูมเข้าประเทศไทย) ─────────
  const displayedPins = useMemo(() => {
    // ถ้ายังไม่ได้ซูมเจาะจงประเทศใด -> แสดงเฉพาะหมุดระดับประเทศเท่านั้น!
    if (!isZoomedIn || !selectedCluster) {
      return countryLevelClusters;
    }

    // เมื่อกดเข้าประเทศใดแล้ว -> โชว์หมุดรายจังหวัด/พื้นที่ในประเทศนั้นๆ
    const currentCountryAreas = activeClusters.filter(
      (c) => c.country_code === selectedCluster.country_code
    );

    // รวมหมุดประเทศอื่นๆ ไว้เป็นจุดสังเกต
    const otherCountries = countryLevelClusters.filter(
      (c) => c.country_code !== selectedCluster.country_code
    );

    // ถ้ากำลังดูประเทศไทย ให้สร้างหมุด 3 มิติบนโซนแยกขยายด้วย
    if (selectedCluster.country_code === 'TH') {
      const metro3DPins = METRO_PROVINCES.map((pName) => {
        const orig = getProvinceCoords(pName);
        const transformed = transformCoords([orig.lng, orig.lat]);
        const match = activeClusters.find((c) => c.country_code === 'TH' && c.city === pName);
        return {
          country_code: 'TH',
          country_name: 'ประเทศไทย',
          city: pName,
          lat: transformed[1],
          lng: transformed[0],
          count: match?.count ?? 0,
          flag: '🇹🇭', // โซน 3D แยกขยาย กทม. = จังหวัดในไทย (เดิมอีโมจิตึก ตกแต่งล้วน)
          alumni: match?.alumni ?? [],
          region: 'thailand' as const,
          isMetro3D: true,
        };
      });

      const headerPin = {
        country_code: 'TH',
        country_name: 'ประเทศไทย',
        city: 'กทม. และปริมณฑล (3D)',
        lat: METRO_3D_TARGET.lat + 2.1,
        lng: METRO_3D_TARGET.lng,
        count: totalMetroAlumni,
        flag: '🇹🇭', // โซน 3D แยกขยาย กทม. = จังหวัดในไทย (เดิมอีโมจิตึก ตกแต่งล้วน)
        alumni: [],
        region: 'thailand' as const,
        isMetro3DHeader: true,
      };

      // หมุดจังหวัดในโซนขยายที่ไม่มีคน (0) ซ้อนกันแน่นจนกดยาก — แสดงเฉพาะจังหวัดที่มีคน (ป้ายหัวโซนบอกยอดรวมอยู่แล้ว)
      return [...currentCountryAreas, ...metro3DPins.filter((pin) => pin.count > 0), headerPin, ...otherCountries];
    }

    return [...currentCountryAreas, ...otherCountries];
  }, [isZoomedIn, selectedCluster, countryLevelClusters, activeClusters, totalMetroAlumni]);

  // ─── หมุดบนลูกโลก 3D (HTML) ─────────────────────────────────────────────
  // useCallback: ลูกโลกสร้างหมุดใหม่ทั้งหมดทุกครั้งที่ฟังก์ชันนี้เปลี่ยน — เดิมเป็นฟังก์ชันใหม่ทุกเรนเดอร์ หมุดถูกแทนที่ระหว่างกด (กดพลาด)
  // ชั้นหมุดของลูกโลกตั้ง pointer-events: none (สืบทอดถึงหมุด) → เดิมคลิกทะลุไปโดนแผนที่ใต้หมุด ต้องเปิด auto ที่กล่องกดเอง
  // CSS2DRenderer วางกึ่งกลาง el ที่พิกัด → เลื่อนกล่องข้างในขึ้นครึ่งความสูงตัวเอง ให้ปลายลูกศรชี้จุดจริงพอดี
  const pinElement = useCallback(
    (d: any) => {
      const el = document.createElement('div');
      const isCountryLevel = !!d.isCountryLevel;
      const isMetro3DHeader = !!d.isMetro3DHeader;
      const isMetro3D = !!d.isMetro3D;
      const isAreaSel =
        !isCountryLevel &&
        !isMetro3DHeader &&
        selectedArea &&
        selectedArea.city === d.city &&
        selectedArea.country_code === d.country_code;
      const isCountrySel = isCountryLevel && selectedCluster && selectedCluster.country_code === d.country_code;

      // ไม่ตั้ง transform / z-index ที่ el — CSS2DRenderer เขียนทับทุกเฟรม · will-change ให้เบราว์เซอร์ย้ายด้วย GPU ไม่วาดใหม่ทุกเฟรม
      el.style.cssText = 'user-select: none; will-change: transform;';
      const hit = document.createElement('div');
      // padding = ขยายพื้นที่กด (≥ 40px สูง) โดยไม่ขยายตัวป้าย · ไม่มี padding ล่าง ปลายลูกศรจะได้อยู่ที่พิกัด
      hit.style.cssText = `pointer-events: auto; cursor: pointer; padding: 8px 8px 0; ${isMetro3DHeader ? '' : 'transform: translateY(-50%);'}`;
      el.appendChild(hit);

      if (isMetro3DHeader) {
        // ป้ายหัวข้อ 3D Header สำหรับโซนแยกขยาย (ไม่มีลูกศร — กึ่งกลางที่พิกัด)
        hit.style.padding = '0';
        hit.style.pointerEvents = 'none';
        hit.innerHTML = pinHtml('header', 'กทม. และปริมณฑล (3D แยกขยาย)', `${d.count} คน`, '', null);
        return el;
      }

      if (isCountryLevel) {
        // หมุดระดับประเทศ (ตอนซูมออก)
        const flag = d.flag ? `<span style="font-size:14px;line-height:1;">${d.flag}</span>` : '';
        hit.innerHTML = pinHtml(isCountrySel ? 'selected' : 'default', d.country_name, `${d.count}`, flag, 9);
      } else {
        // หมุดระดับจังหวัด/พื้นที่ (ตอนซูมเข้า และบนโซน 3D Inset) — จุดสีลิงก์นำหน้าชื่อ
        const dot = `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;flex-shrink:0;background:${
          isAreaSel ? 'var(--on-primary)' : 'var(--link)'
        };"></span>`;
        hit.innerHTML = pinHtml(isAreaSel ? 'selected' : isMetro3D ? 'inset' : 'default', d.city, `${d.count}`, dot, 8);
      }
      hit.setAttribute('role', 'button');
      hit.setAttribute('aria-label', `${isCountryLevel ? d.country_name : d.city} ${d.count} คน`);

      // ลูกโลกฟัง pointerdown/pointerup ที่กล่องครอบ แล้วยิง "คลิกโดนเขตแดนใต้เมาส์" ในเฟรมถัดไป — ไม่กันไว้
      // กดหมุดประเทศไทยแล้วจังหวัดใต้หมุดถูกเลือกตามไปด้วย (เจอตอนทดสอบ: กดหมุดไทยแล้วได้น่าน)
      hit.addEventListener('pointerdown', (e) => e.stopPropagation());
      hit.onclick = (e) => {
        e.stopPropagation();
        if (isCountryLevel) {
          const matched = countryLevelClusters.find((c) => c.country_code === d.country_code) || d;
          handleZoomCountry(matched);
        } else {
          handleSelectArea(d);
        }
      };

      return el;
    },
    [selectedArea, selectedCluster, countryLevelClusters, handleZoomCountry, handleSelectArea]
  );

  // ─── เขตแดนสำหรับแผนที่ 2D ทั่วโลก (ตัดรูปทรง 3D แยกขยายที่ใช้เฉพาะโหมดลูกโลกออก) ─
  const flatPolygons = useMemo(
    () => allPolygons.filter((p: any) => !p.properties?.isMetro3D),
    [allPolygons]
  );

  // ─── หมุดสำหรับแผนที่ 2D ทั่วโลก (ตัดหมุด 3D Inset ที่ใช้เฉพาะโหมดลูกโลกออก) ──
  const flatPins = useMemo(
    () => displayedPins.filter((p: any) => !p.isMetro3D && !p.isMetro3DHeader),
    [displayedPins]
  );

  const uniqueCountriesWithAlumni = countryLevelClusters;
  const totalCountryCount = uniqueCountriesWithAlumni.length;
  const totalPinsCount = activeClusters.length;
  const totalAlumniInMode = activeClusters.reduce((sum, c) => sum + c.count, 0);

  const isDarkCanvas = mapView === '3d' && (globeTheme === 'satellite' || globeTheme === 'night');

  return (
    <div className="flex flex-col gap-6">
      {/* ชื่อหน้าสำหรับโปรแกรมอ่านจอ (PageHeader ไม่แสดงบนจอแล้ว) — สถิติย่อย้ายไปอยู่ในแถบตัวเลือกด้านล่าง */}
      <PageHeader title="แผนที่ศิษย์เก่า" />

      {/* ─── Control Bar: ตัวเลือกแบบแบ่งช่อง (ช่องที่เลือก = แคปซูลไล่สีในราง surface-2) + สถิติย่อชิดขวา ── */}
      <div className={cx(cardClass, 'flex flex-wrap items-center gap-3 p-3 sm:p-4')}>
        {/* Mode Tabs */}
        <div className={SEGMENT_TRACK}>
          {([
            { key: 'hometown', label: 'ภูมิลำเนา', Icon: House },
            { key: 'workplace', label: 'สถานที่ทำงาน', Icon: Briefcase },
          ] as const).map(({ key, label, Icon }) => (
            <button
              key={key}
              aria-pressed={mode === key}
              onClick={() => {
                setMode(key);
                setSelectedArea(null);
              }}
              className={segmentClass(mode === key)}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>

        {/* Student Status Filter */}
        <div className={SEGMENT_TRACK}>
          {([
            { key: 'all', label: 'ทั้งหมด', Icon: null },
            { key: 'alumni', label: 'ศิษย์เก่า', Icon: GraduationCap },
            { key: 'studying', label: 'ศิษย์ปัจจุบัน', Icon: BookOpen },
          ] as const).map(({ key, label, Icon }) => (
            <button
              key={key}
              aria-pressed={statusFilter === key}
              onClick={() => {
                setStatusFilter(key);
                setSelectedArea(null);
              }}
              className={segmentClass(statusFilter === key)}
            >
              {Icon && <Icon className="h-4 w-4" aria-hidden />}
              {label}
            </button>
          ))}
        </div>

        {/* 3D / 2D Map View Toggle */}
        <div className={SEGMENT_TRACK}>
          <button
            aria-pressed={mapView === '3d'}
            onClick={() => handleSetMapView('3d')}
            className={segmentClass(mapView === '3d')}
          >
            <Globe className="h-4 w-4" aria-hidden />
            <span>โลก 3D</span>
          </button>
          <button
            aria-pressed={mapView === '2d'}
            onClick={() => handleSetMapView('2d')}
            className={segmentClass(mapView === '2d')}
          >
            <MapIcon className="h-4 w-4" aria-hidden />
            <span>แผนที่ 2D</span>
          </button>
        </div>

        {/* สถิติย่อของโหมดที่เลือก — อยู่ในบริบทของตัวกรอง (ไม่ใช่แถวหัวหน้า) · ในการ์ดใช้พื้นรอง ไม่ซ้อนกรอบ */}
        <dl className="grid w-full grid-cols-3 gap-2 xl:ml-auto xl:w-auto">
          {([
            { key: 'countries', label: 'ประเทศ', value: totalCountryCount, Icon: Globe, tone: 'cyan' },
            { key: 'pins', label: 'พิกัดเมือง', value: totalPinsCount, Icon: MapPin, tone: 'emerald' },
            { key: 'members', label: noun, value: totalAlumniInMode, Icon: Users, tone: 'blue' },
          ] as const).map(({ key, label, value, Icon, tone }) => (
            // <div> ใน <dl> มีได้แค่ dt/dd → กล่องไอคอนอยู่ใน dt แล้ววางตำแหน่งแบบ absolute ชิดซ้ายของช่อง
            <div key={key} className="relative min-w-0 rounded-control bg-surface-2 py-1.5 pl-11 pr-3">
              <dt className="text-xs leading-tight text-fg-muted">
                <IconTile
                  icon={Icon}
                  tone={tone}
                  size="sm"
                  className="absolute left-2 top-1/2 h-7! w-7! -translate-y-1/2"
                />
                {label}
              </dt>
              <dd className="text-gradient text-lg font-bold leading-tight tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* ─── Globe + Side Panel ──────────────────────────────────────────────── */}
      <div className="flex flex-col gap-6">

        {/* Globe Canvas Container — พื้นการ์ดตามธีม (เดิมเป็นพื้นอวกาศไล่สี + ดาว) */}
        <div
          ref={containerRef}
          className={cx(cardClass, 'globe-canvas relative w-full overflow-hidden')}
          style={{ height: dimensions.height }}
        >
          {/* Active Zoom Spotlight Banner */}
          {selectedCluster && isZoomedIn && (
            <div className="glass absolute inset-x-3 top-3 z-20 flex items-center gap-3 rounded-2xl border border-line p-3 shadow-pop animate-popover-down sm:right-auto sm:max-w-md">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-2xl leading-none" aria-hidden>
                {selectedCluster.flag || <Globe className="h-5 w-5 text-fg-muted" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="break-words text-xs text-fg-muted">
                  {selectedArea ? `กำลังดูเขตพื้นที่: ${selectedArea.city}` : `กำลังดู: ${selectedCluster.country_name}`}
                </p>
                <p className="break-words text-sm font-bold text-fg">
                  {selectedArea ? `${selectedArea.city} (${selectedArea.count} คน)` : selectedCluster.country_name}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {selectedArea && (
                  <Button
                    variant="secondary"
                    onClick={handleResetToCountry}
                    title="ดูทั้งประเทศ"
                  >
                    ทั้งประเทศ
                  </Button>
                )}
                <Button onClick={handleResetZoom} aria-label="ซูมออก">
                  <ZoomOut className="h-4 w-4" aria-hidden />
                  <span className="hidden sm:inline">ซูมออก</span>
                </Button>
              </div>
            </div>
          )}

          {/* Map Canvas Render (3D Globe or 2D World Map) */}
          <div className="w-full h-full flex items-center justify-center">
            {mapView === '2d' ? (
              <World2DMap
                polygons={flatPolygons}
                activeClusters={activeClusters}
                countryLevelClusters={countryLevelClusters}
                selectedCluster={selectedCluster}
                selectedArea={selectedArea}
                pins={flatPins}
                containerAspect={dimensions.width / dimensions.height}
                onClickThaiProvince={handleClickThaiProvince}
                onClickCountry={handleZoomCountry}
                noun={noun}
              />
            ) : (
            <>
            <style>{GLOBE_TOOLTIP_CSS}</style>
            <ReactGlobe
              ref={globeRef}
              onGlobeReady={handleGlobeReady}
              width={dimensions.width}
              height={dimensions.height}
              // ผืนผ้าใบโปร่งใสเสมอ ให้เห็นพื้นการ์ด bg-surface ตามธีม
              backgroundColor="rgba(0,0,0,0)"
              globeImageUrl={
                globeTheme === 'satellite'
                  ? '/textures/earth-blue-marble.jpg'
                  : globeTheme === 'night'
                  ? '/textures/earth-night.jpg'
                  : undefined
              }
              bumpImageUrl={
                isDarkCanvas ? '/textures/earth-topology.png' : undefined
              }
              showGlobe={true}
              globeMaterial={globeTheme === 'clean' ? globeMaterial : undefined}
              showGraticules={globeTheme === 'clean'}
              // ไม่มีแสงเรืองสีรอบลูกโลก (ตัดแสง/เงาสีออกทั้งหน้า)
              showAtmosphere={false}

              // ─── Polygons (แสดงเขตแดนทุกประเทศ + ไล่ความเข้มตามจำนวนคน + รูปทรง 3D แยกขยาย กทม. และปริมณฑล) ───────
              // สีทั้งหมดมาจาก mapPalette (token ของธีม) ชุดเดียวกับแผนที่ 2D
              polygonsData={activePolygons}
              polygonGeoJsonGeometry={(d: any) => d.geometry}
              polygonCapColor={(d: any) => {
                const p = d.properties || {};
                const isThaiProv = p.isProvince;
                const provName = p.name_th;

                // ถ้าเป็นจังหวัดของไทย (ทั้งบนแผ่นดินใหญ่และรูปทรง 3D แยกขยาย)
                if (isThaiProv) {
                  const isAreaSel = selectedArea?.city === provName;
                  const clusterMatch = activeClusters.find((c) => c.country_code === 'TH' && c.city === provName);
                  const count = clusterMatch?.count ?? 0;
                  return getThaiProvinceFill(mapPalette, count, isAreaSel, false);
                }

                // ประเทศอื่นๆ ในโลก
                const c = getClusterForFeature(d, activeClusters);
                return getCountryFill(mapPalette, !!c, !!c && selectedCluster?.country_code === c.country_code, false);
              }}
              polygonSideColor={(d: any) => {
                const p = d.properties || {};
                if (p.isMetro3D) {
                  const isAreaSel = selectedArea?.city === p.name_th;
                  return isAreaSel ? mapPalette.accent : mapPalette.tint2;
                }
                if (p.isProvince) {
                  const isAreaSel = selectedArea?.city === p.name_th;
                  return isAreaSel ? mapPalette.accent : mapPalette.side;
                }
                return mapPalette.side;
              }}
              polygonStrokeColor={(d: any) => {
                const p = d.properties || {};
                const isThaiProv = p.isProvince;
                const provName = p.name_th;
                const isMetro3D = !!p.isMetro3D;

                if (isMetro3D) {
                  const isAreaSel = selectedArea?.city === provName;
                  return isAreaSel ? mapPalette.halo : mapPalette.accent;
                }

                // เส้นแบ่งเขตแดนแต่ละจังหวัดในไทย
                if (isThaiProv) {
                  const isAreaSel = selectedArea?.city === provName;
                  const clusterMatch = activeClusters.find((c) => c.country_code === 'TH' && c.city === provName);
                  return getThaiProvinceStroke(mapPalette, clusterMatch?.count ?? 0, isAreaSel);
                }

                // เส้นขอบเขตประเทศ
                const c = getClusterForFeature(d, activeClusters);
                return getCountryStroke(mapPalette, !!c, !!c && selectedCluster?.country_code === c.country_code);
              }}
              // ความสูงระนาบ 3D: ให้เขต 3D ขยาย ลอยตัวสูงขึ้นอย่างสวยงาม
              polygonAltitude={(d: any) => {
                const p = d.properties || {};
                if (p.isMetro3D) {
                  // ยกสูงกว่าจังหวัดปกติ (0.005) นิดเดียวพอให้รู้ว่าเป็นส่วนขยาย — เดิม 0.014 ดูพุ่งเกินจังหวัดอื่น
                  return selectedArea?.city === p.name_th ? 0.011 : 0.007;
                }
                return selectedArea?.city === p.name_th ? 0.008 : 0.005;
              }}
              // ป้ายชื่อตอนชี้: กรอบ/พื้นมาจาก GLOBE_TOOLTIP_CSS ข้อความจาก globeLabelHtml (สีตามธีม)
              polygonLabel={(d: any) => {
                const p = d.properties || {};
                if (p.isProvince && p.name_th) {
                  const isMetro3D = !!p.isMetro3D;
                  const clusterMatch = activeClusters.find((c) => c.country_code === 'TH' && c.city === p.name_th);
                  const count = clusterMatch?.count ?? 0;

                  if (isMetro3D) {
                    return globeLabelHtml(
                      `${p.name_th} (3D แยกขยาย)`,
                      count > 0 ? `${noun} ${count} ท่าน • แตะเพื่อดูรายชื่อ` : 'เขตแดน 3D ขยาย'
                    );
                  }

                  // ถ้ากำลังซูมดูประเทศไทยอยู่
                  if (isZoomedIn && selectedCluster?.country_code === 'TH') {
                    return globeLabelHtml(
                      `🇹🇭 เขตจังหวัด${p.name_th}`,
                      count > 0 ? `${noun} ${count} ท่าน • แตะเพื่อดูรายชื่อ` : 'เขตแดนจังหวัด'
                    );
                  }
                  // ถ้ายังไม่ได้ซูมเข้าประเทศไทย โชว์ข้อมูลภาพรวมประเทศไทย
                  const thaiTotal = countryLevelClusters.find((c) => c.country_code === 'TH')?.count ?? 0;
                  return globeLabelHtml(
                    '🇹🇭 ประเทศไทย (Thailand)',
                    `${noun}รวม ${thaiTotal} ท่าน • คลิกเพื่อซูมดูรายจังหวัด`
                  );
                }
                const c = getClusterForFeature(d, activeClusters);
                const name = p.NAME || p.NAME_LONG || (c ? c.country_name : 'ดินแดน');
                const count = c ? countryLevelClusters.find((x) => x.country_code === c.country_code)?.count ?? c.count : 0;
                return globeLabelHtml(
                  `${c ? c.flag + ' ' : ''}${c ? c.country_name : name}`,
                  count > 0 ? `${noun} ${count} ท่าน • แตะเพื่อดู` : 'คลิกเพื่อซูม'
                );
              }}
              // 0 = เปลี่ยนสี/ความสูงขอบเขตทันที — ค่าเดิม 300ms ไล่แอนิเมชันกว่า 300 ชิ้นพร้อมกันทุกครั้งที่เลือก/ซูม (กระตุก)
              polygonsTransitionDuration={0}
              onPolygonClick={(d: any) => {
                const p = d.properties || {};
                if (p.isProvince && p.name_th) {
                  handleClickThaiProvince(p.name_th);
                  return;
                }

                const c = getClusterForFeature(d, activeClusters);
                if (c) {
                  const matched = countryLevelClusters.find((x) => x.country_code === c.country_code) || c;
                  handleZoomCountry(matched);
                }
              }}

              // ─── Sleek Interactive Area Pins (ซูมออกโชว์แค่ประเทศ / ซูมเข้าโชว์จังหวัด) ───
              htmlElementsData={displayedPins}
              htmlLat="lat"
              htmlLng="lng"
              // ชิดผิวลูกโลก (เขตจังหวัดสูง 0.005–0.011) — ลอยสูงไป มุมเอียงแล้วปลายหมุดเหลื่อมจากจุดจริง
              htmlAltitude={0.012}
              htmlElement={pinElement}

              enablePointerInteraction={true}
            />
            </>
            )}
          </div>


          {/* แถบล่างของแผนที่: คำแนะนำ + สถานะหมุนโลก — ห่อบรรทัดได้บนจอแคบ ไม่ทับกันและไม่ทับแบนเนอร์ด้านบน */}
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex flex-wrap items-end justify-between gap-2">
            {/* Hint */}
            {(mapView === '3d' ? globeReady : true) && (
              <p className="glass pointer-events-auto inline-flex max-w-full items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs text-fg-muted shadow-card">
                <MapIcon className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                <span className="min-w-0">
                  {mapView === '3d'
                    ? `แตะที่เขตแดนหรือหมุดจังหวัดเพื่อดู${noun}`
                    : `แตะประเทศ/จังหวัดบนแผนที่ทั่วโลกเพื่อดู${noun}`}
                </span>
              </p>
            )}

          </div>
        </div>

        {/* ─── Below Globe: Country Detail / Specific Area Alumni List ────────────── */}
        <div className="space-y-4">

          {/* Active Zoomed Country / Area Details — การ์ดชั้นเดียว แบ่งส่วนด้วยเส้นคั่น ไม่มีกล่องซ้อน */}
          {selectedCluster && (
            <div className={cx(cardClass, 'p-4 sm:p-5 animate-fade-in')}>
              {/* Header with Country Flag & Name */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-surface-2 text-3xl leading-none sm:h-14 sm:w-14 sm:text-4xl"
                    aria-hidden
                  >
                    {selectedCluster.flag || <Globe className="h-6 w-6 text-fg-muted" />}
                  </span>
                  <div className="min-w-0">
                    <h3 className="break-words text-lg font-bold text-fg">
                      {selectedCluster.country_name}
                    </h3>
                    <p className="text-sm text-fg-muted">
                      มีทั้งหมด {countryAreas.length} พื้นที่/เมือง • รวม {selectedCountryTotalCount} คน
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleResetZoom}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
                  title="ปิด / ซูมออกมุมมองโลก"
                  aria-label="ปิด / ซูมออกมุมมองโลก"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </div>

              {/* ─── Area Selector Chips ────────────────────────────────────── */}
              {countryAreas.length > 1 && (
                <div className="mt-4 border-t border-line pt-4">
                  <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-fg-muted">
                    <Sparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden />
                    <span>เลือกเจาะจงพื้นที่ ({countryAreas.length} จุด):</span>
                  </p>
                  {/* pt-1/pb-2: เว้นขอบให้แสงเรืองของชิปที่เลือกไม่โดนตัดในแถบเลื่อน */}
                  <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2 pt-1 scrollbar-hide">
                    <button
                      aria-pressed={!selectedArea}
                      onClick={handleResetToCountry}
                      className={chipClass(!selectedArea)}
                    >
                      <Globe className="h-4 w-4" aria-hidden />
                      <span>ทุกพื้นที่</span>
                      <span className={chipCountClass(!selectedArea)}>
                        {selectedCountryTotalCount}
                      </span>
                    </button>

                    {countryAreas.map((area) => {
                      const isThisArea = selectedArea?.city === area.city;
                      return (
                        <button
                          key={`area-chip-${area.city}`}
                          aria-pressed={isThisArea}
                          onClick={() => handleSelectArea(area)}
                          className={chipClass(isThisArea)}
                        >
                          <MapPin className="h-4 w-4" aria-hidden />
                          <span>{area.city}</span>
                          <span className={chipCountClass(isThisArea)}>
                            {area.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Selected Status Bar */}
              <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
                <div className="flex min-w-0 items-center gap-2">
                  <IconTile icon={Users} tone="blue" size="sm" />
                  <span className="min-w-0 break-words text-sm font-medium text-fg">
                    {selectedArea ? (
                      <>{noun}ในเขต <span className="font-semibold">{selectedArea.city}</span> ({displayedAlumni.length} คน)</>
                    ) : (
                      <>{noun}ใน {selectedCluster.country_name} ({displayedAlumni.length} คน)</>
                    )}
                  </span>
                </div>
                {selectedArea && (
                  <button
                    onClick={handleResetToCountry}
                    className="min-h-9 shrink-0 rounded-full px-3 text-sm font-semibold text-link transition-colors hover:bg-surface-2"
                  >
                    ดูทุกพื้นที่
                  </button>
                )}
              </div>

              {/* Alumni List — แถวไม่มีกรอบ (อยู่ในการ์ดนี้แล้ว) เลื่อนดูได้ */}
              <div className="-mx-3 mt-2 max-h-80 space-y-1 overflow-y-auto scrollbar-thin">
                {displayedAlumni.length === 0 && (
                  <div className="p-6 text-center text-sm text-fg-muted">
                    <MapPin className="mx-auto mb-2 h-6 w-6" aria-hidden />
                    ยังไม่มี{noun}ปักหมุดในพื้นที่นี้
                  </div>
                )}
                {displayedAlumni.map((a) => (
                  <AlumniCard
                    key={a.id}
                    alumni={a}
                    onClick={() => setSelectedAlumnus(a)}
                  />
                ))}
              </div>

              {/* Switch map view button */}
              <div className="mt-4 border-t border-line pt-4">
                <Button
                  variant="secondary"
                  onClick={() => handleSetMapView(mapView === '3d' ? '2d' : '3d')}
                  className="w-full"
                >
                  {mapView === '3d' ? (
                    <>
                      <MapIcon className="h-4 w-4 shrink-0" aria-hidden />
                      <span>สลับไปดูแผนที่ 2D {selectedArea?.city ? `(เน้น ${selectedArea.city})` : ''}</span>
                    </>
                  ) : (
                    <>
                      <Globe className="h-4 w-4 shrink-0" aria-hidden />
                      <span>สลับไปดูลูกโลก 3D</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {/* Country & Area Pins Directory */}
          <div className={cx(cardClass, 'overflow-hidden')}>
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
              {/* หัวการ์ดแบบ SectionHeader แต่ให้ชื่อขึ้นบรรทัดใหม่ได้ (คำว่า "ศิษย์ปัจจุบัน" ยาว ไม่ตัดเป็น …) */}
              <h2 className="flex min-w-0 items-center gap-2.5 text-base font-semibold text-fg">
                <IconTile icon={MapPin} tone="cyan" size="sm" />
                <span className="min-w-0">พื้นที่และจังหวัดที่มี{noun}</span>
              </h2>
              <Badge tone="accent" className="shrink-0 whitespace-nowrap font-semibold tabular-nums">
                {totalPinsCount} พื้นที่
              </Badge>
            </div>

            <div className="max-h-[440px] divide-y divide-line overflow-y-auto scrollbar-hide">
              {activeClusters.map((cluster) => {
                const isSelected = selectedArea?.city === cluster.city && selectedArea?.country_code === cluster.country_code;

                return (
                  <button
                    key={`${cluster.country_code}-${cluster.city}`}
                    onClick={() => handleSelectArea(cluster)}
                    aria-pressed={isSelected}
                    className={cx(
                      'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors sm:px-5',
                      isSelected ? 'bg-primary-soft' : 'hover:bg-surface-2',
                    )}
                  >
                    <span
                      className={cx(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xl leading-none',
                        isSelected ? 'bg-surface' : 'bg-surface-2',
                      )}
                      aria-hidden
                    >
                      {cluster.flag || <Globe className="h-5 w-5 text-fg-muted" />}
                    </span>
                    <span className="block min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-fg">
                        <span className="min-w-0 break-words">{cluster.city}</span>
                        {isSelected && (
                          <Badge tone="brand" className="font-semibold">
                            Active
                          </Badge>
                        )}
                      </span>
                      <span className="block break-words text-xs text-fg-muted">{cluster.country_name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <Badge tone={isSelected ? 'primary' : 'neutral'} className="font-semibold tabular-nums">
                        {cluster.count} คน
                      </Badge>
                      <ZoomIn className={cx('h-4 w-4', isSelected ? 'text-primary-soft-fg' : 'text-fg-muted')} aria-hidden />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Legend — สีตัวอย่างมาจาก mapPalette ชุดเดียวกับแผนที่ */}
          <div className={cx(cardClass, 'p-4')}>
            <SectionHeader as="h2" icon={MapIcon} tone="cyan" title="คำอธิบายสัญลักษณ์" className="mb-3" />
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm text-fg">
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-4 shrink-0 rounded-full border"
                  style={{ backgroundColor: mapPalette.land, borderColor: mapPalette.border }}
                  aria-hidden
                />
                <span>เส้นแบ่ง 77 จังหวัด</span>
              </div>
              <div className="flex items-center gap-2">
                {/* 3 ระดับความเข้มตามจำนวนคน (1–2 / 3–4 / 5+) ชุดเดียวกับบนแผนที่ */}
                <span className="flex h-2 w-6 shrink-0 overflow-hidden rounded-full" aria-hidden>
                  <span className="flex-1" style={{ backgroundColor: mapPalette.tint1 }} />
                  <span className="flex-1" style={{ backgroundColor: mapPalette.tint2 }} />
                  <span className="flex-1" style={{ backgroundColor: mapPalette.tint3 }} />
                </span>
                <span>จังหวัดที่มี{noun}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: mapPalette.accent }} aria-hidden />
                <span>พื้นที่ที่กำลังดู</span>
              </div>
            </div>
          </div>
          </div>

        </div>
      </div>

      {/* ─── Profile Modal ─────────────────────────────────────────────────── */}
      {selectedAlumnus && (
        <AlumniProfileModal
          alumni={selectedAlumnus}
          onClose={() => setSelectedAlumnus(null)}
        />
      )}
    </div>
  );
}
