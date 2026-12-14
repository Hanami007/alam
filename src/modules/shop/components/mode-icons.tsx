/**
 * ไอคอนประจำโหมดของหน้าละลายแต้ม — ภาพวาด SVG สไตล์น่ารัก (มีหน้า แก้มแดง) ไม่ใช้อิโมจิ
 * ใช้บนปุ่มเลือกโหมด: การ์ดของฉัน / ตั้งฉายา / ตู้กาชา
 */

type IconProps = { className?: string };

/** หน้ายิ้ม: ตาจุด + ปากยิ้ม + แก้มแดง (ใช้ร่วมกันทุกไอคอน) */
function Face({ cx, cy, s = 1 }: { cx: number; cy: number; s?: number }) {
  return (
    <g>
      <circle cx={cx - 3.6 * s} cy={cy} r={1.25 * s} fill="#3B2A1A" />
      <circle cx={cx + 3.6 * s} cy={cy} r={1.25 * s} fill="#3B2A1A" />
      <path
        d={`M ${cx - 1.6 * s} ${cy + 1.8 * s} Q ${cx} ${cy + 3.4 * s} ${cx + 1.6 * s} ${cy + 1.8 * s}`}
        stroke="#3B2A1A"
        strokeWidth={1.1 * s}
        strokeLinecap="round"
        fill="none"
      />
      <ellipse cx={cx - 6 * s} cy={cy + 2.2 * s} rx={1.7 * s} ry={1.05 * s} fill="#FB7185" opacity={0.55} />
      <ellipse cx={cx + 6 * s} cy={cy + 2.2 * s} rx={1.7 * s} ry={1.05 * s} fill="#FB7185" opacity={0.55} />
    </g>
  );
}

/** การ์ดของฉัน: บัตรนักเรียนหน้ายิ้ม มีรูปโปรไฟล์และดาวเล็ก */
export function MyCardIcon({ className = '' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <rect x="5" y="10" width="38" height="29" rx="7" fill="#FFF7E0" stroke="#B45309" strokeWidth="2" />
      <rect x="5" y="10" width="38" height="8" rx="4" fill="#FBBF24" />
      <rect x="5" y="14" width="38" height="4" fill="#FBBF24" />
      {/* รูปโปรไฟล์ */}
      <circle cx="16" cy="28" r="6.5" fill="#FDE68A" stroke="#B45309" strokeWidth="1.6" />
      <circle cx="13.9" cy="27.4" r="0.95" fill="#3B2A1A" />
      <circle cx="18.1" cy="27.4" r="0.95" fill="#3B2A1A" />
      <path d="M 14.8 29.6 Q 16 30.6 17.2 29.6" stroke="#3B2A1A" strokeWidth="0.9" strokeLinecap="round" fill="none" />
      {/* บรรทัดข้อความ */}
      <rect x="26" y="24" width="12" height="2.6" rx="1.3" fill="#F59E0B" />
      <rect x="26" y="29.5" width="8" height="2.6" rx="1.3" fill="#FCD34D" />
      {/* ดาวมุมการ์ด */}
      <path
        d="M38 4.5 l1.6 3.3 3.6.5 -2.6 2.5 .6 3.6 -3.2-1.7 -3.2 1.7 .6-3.6 -2.6-2.5 3.6-.5z"
        fill="#FDE047"
        stroke="#B45309"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** ตั้งฉายา: ป้ายแขวนหน้ายิ้ม ห้อยเชือก */
export function TitleTagIcon({ className = '' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      {/* เชือก */}
      <path d="M24 3 C 20 6, 28 8, 24 12" stroke="#7C3AED" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      {/* ตัวป้าย */}
      <path
        d="M24 10 L37 19 Q39 20.5 39 23 V40 Q39 44 35 44 H13 Q9 44 9 40 V23 Q9 20.5 11 19 Z"
        fill="#EDE9FE"
        stroke="#6D28D9"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="18" r="2.4" fill="#fff" stroke="#6D28D9" strokeWidth="1.6" />
      <Face cx={24} cy={30} s={1.05} />
      {/* ประกาย */}
      <path d="M41 8 l.9 2.1 2.1.9 -2.1.9 -.9 2.1 -.9-2.1 -2.1-.9 2.1-.9z" fill="#F472B6" />
      <path d="M6 11 l.7 1.6 1.6.7 -1.6.7 -.7 1.6 -.7-1.6 -1.6-.7 1.6-.7z" fill="#A78BFA" />
    </svg>
  );
}

/** ตู้กาชา: ตู้กลมหน้ายิ้ม ในโหลมีลูกบอลสี */
export function GachaIcon({ className = '' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      {/* โหลแก้ว */}
      <circle cx="24" cy="18" r="13" fill="#F0F9FF" stroke="#BE185D" strokeWidth="2" />
      <circle cx="18" cy="17" r="4" fill="#F9A8D4" />
      <circle cx="27" cy="13" r="3.6" fill="#A5B4FC" />
      <circle cx="29.5" cy="21.5" r="3.8" fill="#FDE68A" />
      <circle cx="21.5" cy="24.5" r="3.4" fill="#86EFAC" />
      <path d="M15 11 Q 17 8 20 7" stroke="#fff" strokeWidth="2" strokeLinecap="round" fill="none" />
      {/* ฐานตู้ */}
      <path d="M11 28 H37 V40 Q37 44 33 44 H15 Q11 44 11 40 Z" fill="#F472B6" stroke="#BE185D" strokeWidth="2" strokeLinejoin="round" />
      <Face cx={24} cy={33.5} s={0.9} />
      {/* ช่องรับแคปซูล */}
      <rect x="20" y="39" width="8" height="3" rx="1.5" fill="#9D174D" />
    </svg>
  );
}
