import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import {
  Accessibility,
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  CircleDot,
  Droplet,
  Flame,
  Gift,
  Heading,
  Heart,
  ImageIcon,
  Info,
  Layers,
  LayoutGrid,
  MessageCircle,
  Moon,
  MousePointerClick,
  Palette,
  PartyPopper,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shapes,
  Share2,
  Sparkles,
  Sun,
  Tag,
  TextCursorInput,
  Trash2,
  Trophy,
  Type,
  Users,
  Wand2,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import {
  Badge,
  Button,
  IconTile,
  Input,
  PageHeader,
  SectionHeader,
  TILE_TONE,
  buttonClass,
  cardClass,
  cardInteractiveClass,
  cx,
  inputClass,
  type BadgeTone,
  type TileTone,
} from '@/components/ui/primitives';
import { FacebookIcon, LineIcon, SOCIAL_BRAND, socialLinkClass } from '@/components/ui/brand-icons';
import { ThemeToggle } from '@/components/ui/theme-toggle';

// หน้าตัวอย่างระบบดีไซน์ v2 "Aurora" — ใช้ตรวจก่อน/หลังย้ายหน้า เปิดได้เฉพาะตอน dev (production = 404)
// ค่าสีทั้งหมดคัดลอกจาก src/app/globals.css (:root = สว่าง, .dark = มืด) — แก้ที่นั่นแล้วต้องอัปเดตตารางนี้ด้วย
// คอนทราสต์ = WCAG 2.2 เทียบพื้น surface (#FFFFFF / #0E0E1C)

type Swatch = { name: string; cls?: string; light: string; dark?: string; use: string; layered?: boolean };

const COLOR_GROUPS: { title: string; items: Swatch[] }[] = [
  {
    title: 'พื้นผิว',
    items: [
      { name: 'canvas', cls: 'bg-canvas', light: '#F6F5FC', dark: '#07070F', use: 'พื้นหลังหน้า (แสงออโรร่าของ body ส่องผ่าน)' },
      { name: 'surface', cls: 'bg-surface', light: '#FFFFFF', dark: '#0E0E1C', use: 'การ์ด แผง เมนู หน้าต่างลอย' },
      { name: 'surface-2', cls: 'bg-surface-2', light: '#F2F0FA', dark: '#16162D', use: 'hover แถบ ช่องอ่านอย่างเดียว' },
      { name: 'field', cls: 'bg-field', light: '#FFFFFF', dark: '#0A0A16', use: 'พื้นช่องกรอก' },
      { name: 'glass', cls: 'glass', light: 'rgb(255 255 255 / .78)', dark: 'rgb(14 14 28 / .72)', use: 'กระจกฝ้า (คลาส glass = พื้น + blur) แถบเมนู แถบบน', layered: true },
      { name: 'overlay', cls: 'bg-overlay', light: 'rgb(20 18 43 / .5)', dark: 'rgb(3 3 10 / .72)', use: 'ฉากหลังหน้าต่างลอย', layered: true },
    ],
  },
  {
    title: 'เส้น',
    items: [
      { name: 'line', cls: 'bg-line', light: '#E7E4F3', dark: '#1F1F3D', use: 'เส้นแบ่ง ขอบการ์ด (ตกแต่ง)' },
      { name: 'control', cls: 'bg-control', light: '#8A86A8', dark: '#5F5F8C', use: 'ขอบช่องกรอกและ checkbox (≥3:1)' },
    ],
  },
  {
    title: 'แบรนด์',
    items: [
      { name: 'primary', cls: 'bg-primary', light: '#7C3AED', dark: '#7C3AED', use: 'ม่วงทึบ (แท่งกราฟ จุดเล็ก) — ปุ่มใช้ bg-brand' },
      { name: 'primary-hover', cls: 'bg-primary-hover', light: '#6D28D9', dark: '#6D28D9', use: 'ม่วงเข้มตอนชี้' },
      { name: 'primary-soft', cls: 'bg-primary-soft', light: '#EFE9FE', dark: '#221A45', use: 'สถานะเลือกแบบเบา ป้าย (คู่ text-primary-soft-fg)' },
      { name: 'accent-soft', cls: 'bg-accent-soft', light: '#E3F6FA', dark: '#0B2530', use: 'พื้นป้ายฟ้า (คู่ text-accent)' },
      { name: 'ring', cls: 'bg-ring', light: '#7C3AED', dark: '#A78BFA', use: 'เส้นโฟกัสคีย์บอร์ด (ตั้งให้ทุกองค์ประกอบแล้ว)' },
    ],
  },
  {
    title: 'สถานะ',
    items: [
      { name: 'danger', cls: 'bg-danger', light: '#DC2626', dark: '#DC2626', use: 'ปุ่มลบ แบน ปฏิเสธ — ตัวหนังสือขาว 4.8:1' },
      { name: 'danger-soft', cls: 'bg-danger-soft', light: '#FEF2F2', dark: '#3B0A0F', use: 'พื้นข้อความผิดพลาด' },
      { name: 'success', cls: 'bg-success', light: '#15803D', dark: '#15803D', use: 'สำเร็จ อนุมัติ — ตัวหนังสือขาว 5.0:1' },
      { name: 'success-soft', cls: 'bg-success-soft', light: '#F0FDF4', dark: '#062A17', use: 'พื้นข้อความสำเร็จ' },
      { name: 'warning', cls: 'bg-warning', light: '#F59E0B', dark: '#F59E0B', use: 'คำเตือน — ตัวหนังสือ text-on-warning (#0F172A) เท่านั้น' },
      { name: 'warning-soft', cls: 'bg-warning-soft', light: '#FFFBEB', dark: '#3A1D05', use: 'พื้นข้อความเตือน' },
    ],
  },
  {
    title: 'สีที่ได้รับยกเว้น (ไม่ใช่โทเคน ใช้ได้เฉพาะงานนี้)',
    items: [
      { name: SOCIAL_BRAND.facebook.label, light: SOCIAL_BRAND.facebook.color, use: 'ผ่าน FacebookIcon / socialLinkClass เท่านั้น' },
      { name: SOCIAL_BRAND.line.label, light: SOCIAL_BRAND.line.color, use: 'ผ่าน LineIcon / socialLinkClass เท่านั้น' },
      { name: 'เหรียญทอง', light: '#F59E0B', use: 'วงอันดับ 1 · ตัวเลข #0F172A' },
      { name: 'เหรียญเงิน', light: '#CBD5E1', use: 'วงอันดับ 2 · ตัวเลข #0F172A' },
      { name: 'เหรียญทองแดง', light: '#C2410C', use: 'วงอันดับ 3 · ตัวเลขขาว' },
    ],
  },
];

const TEXT_TOKENS: { name: string; cls: string; light: string; dark: string; ratio: string; use: string }[] = [
  { name: 'fg', cls: 'text-fg', light: '#14122B', dark: '#F0F0FC', ratio: '18.2 / 16.9', use: 'ข้อความหลัก หัวข้อ' },
  { name: 'fg-muted', cls: 'text-fg-muted', light: '#4E4A6B', dark: '#A0A0C0', ratio: '8.3 / 7.5', use: 'ข้อความรอง เวลา ชื่อรุ่น' },
  { name: 'fg-subtle', cls: 'text-fg-subtle', light: '#6A6788', dark: '#8282A8', ratio: '5.4 / 5.2', use: 'placeholder ข้อความเมตา (≥12px)' },
  { name: 'link', cls: 'text-link', light: '#6D28D9', dark: '#A78BFA', ratio: '7.1 / 7.0', use: 'ลิงก์ ข้อความเน้น' },
  { name: 'accent', cls: 'text-accent', light: '#0E7490', dark: '#22D3EE', ratio: '5.4 / 10.6', use: 'ฟ้าเน้น' },
  { name: 'primary-soft-fg', cls: 'text-primary-soft-fg', light: '#5B21B6', dark: '#C4B5FD', ratio: '7.6 / 8.7 บน primary-soft', use: 'ข้อความบนพื้น primary-soft' },
  { name: 'danger-fg', cls: 'text-danger-fg', light: '#B91C1C', dark: '#F87171', ratio: '6.5 / 6.9', use: 'ข้อความผิดพลาด' },
  { name: 'success-fg', cls: 'text-success-fg', light: '#15803D', dark: '#4ADE80', ratio: '5.0 / 11.0', use: 'ข้อความสำเร็จ' },
  { name: 'warning-fg', cls: 'text-warning-fg', light: '#B45309', dark: '#FBBF24', ratio: '5.0 / 11.5', use: 'ข้อความเตือน' },
];

const SHADOWS: { cls: string; use: string; glow?: boolean }[] = [
  { cls: 'shadow-card', use: 'การ์ดทุกใบ' },
  { cls: 'shadow-card-hover', use: 'การ์ดที่กดได้ ตอนชี้' },
  { cls: 'shadow-pop', use: 'เมนู ป๊อปอัป หน้าต่างลอย การ์ดเด่น' },
  { cls: 'shadow-glow-sm', use: 'ปุ่มหลัก เมนู/แท็บ/ชิปที่เลือก', glow: true },
  { cls: 'shadow-glow', use: 'ปุ่มหลักตอนชี้ ของเด่น 1 ชิ้นต่อจอ', glow: true },
];

const RADII: { cls: string; px: string; use: string }[] = [
  { cls: 'rounded-control', px: '12px', use: 'ช่องกรอก แถวในรายการ' },
  { cls: 'rounded-card', px: '16px', use: 'การ์ด' },
  { cls: 'rounded-2xl', px: '16px (1rem)', use: 'หน้าต่างลอย ป๊อปอัป' },
  { cls: 'rounded-full', px: 'แคปซูล', use: 'ปุ่ม ชิป ป้าย รูปโปรไฟล์' },
];

const TYPE_SCALE: { cls: string; px: number; weight: number; use: string }[] = [
  { cls: 'text-2xl font-bold', px: 24, weight: 700, use: 'ชื่อหน้า (จอกว้าง) ตัวเลขเด่น' },
  { cls: 'text-xl font-bold', px: 20, weight: 700, use: 'ชื่อหน้าบนมือถือ หัวข้อส่วน' },
  { cls: 'text-lg font-bold', px: 18, weight: 700, use: 'หัวการ์ดเด่น หัวหน้าต่าง' },
  { cls: 'text-base font-semibold', px: 16, weight: 600, use: 'หัวการ์ด/วิดเจ็ต (SectionHeader)' },
  { cls: 'text-base', px: 16, weight: 400, use: 'เนื้อหา ข้อความในช่องกรอก' },
  { cls: 'text-sm font-medium', px: 14, weight: 500, use: 'ปุ่ม เมนู ป้ายชื่อช่องกรอก' },
  { cls: 'text-sm', px: 14, weight: 400, use: 'ข้อความรอง คำอธิบาย' },
  { cls: 'text-xs font-medium', px: 12, weight: 500, use: 'ป้าย เวลา — เล็กสุด ห้ามต่ำกว่านี้' },
];

const BADGES: { tone: BadgeTone; label: string; icon?: ReactNode }[] = [
  { tone: 'neutral', label: 'ทั่วไป' },
  { tone: 'primary', label: 'ประชาสัมพันธ์' },
  { tone: 'accent', label: 'ข่าวสาร' },
  { tone: 'success', label: 'อนุมัติแล้ว', icon: <CheckCircle2 className="h-3 w-3" aria-hidden /> },
  { tone: 'warning', label: 'รอตรวจสอบ', icon: <AlertTriangle className="h-3 w-3" aria-hidden /> },
  { tone: 'danger', label: 'ถูกปฏิเสธ', icon: <XCircle className="h-3 w-3" aria-hidden /> },
  { tone: 'brand', label: 'ใหม่', icon: <Sparkles className="h-3 w-3" aria-hidden /> },
];

const TILE_TONES: { tone: TileTone; icon: LucideIcon; use: string }[] = [
  { tone: 'brand', icon: Sparkles, use: 'ค่าเริ่มต้น' },
  { tone: 'blue', icon: Users, use: 'คน ชุมชน รุ่น' },
  { tone: 'cyan', icon: ImageIcon, use: 'รูปภาพ แผนที่ ข้อมูล' },
  { tone: 'pink', icon: PartyPopper, use: 'ฉลอง ความรัก ความทรงจำ' },
  { tone: 'amber', icon: Trophy, use: 'รางวัล เหรียญทอง แต้ม' },
  { tone: 'emerald', icon: CheckCircle2, use: 'สำเร็จ ปลดล็อก เงิน' },
  { tone: 'rose', icon: Flame, use: 'มาแรง กำลังฮิต · งานตรวจเนื้อหา' },
];

const TILE_SIZE_PX = { sm: 32, md: 40, lg: 48 } as const;

const CHIPS = ['ทั้งหมด', 'มาแรง', 'วันเกิด', 'ดีเด่น'];

// อันดับ 1–3 = วงกลมมีตัวเลขสีเหรียญ (ข้อยกเว้นของระบบสี) · ตัวเลขผ่าน 4.5:1 ทุกวง
const MEDAL_DISCS: { rank: number; name: string; cls: string; spec: string }[] = [
  { rank: 1, name: 'ทอง', cls: 'bg-[#F59E0B] text-[#0F172A]', spec: '#F59E0B · ตัวเลข #0F172A' },
  { rank: 2, name: 'เงิน', cls: 'bg-[#CBD5E1] text-[#0F172A]', spec: '#CBD5E1 · ตัวเลข #0F172A' },
  { rank: 3, name: 'ทองแดง', cls: 'bg-[#C2410C] text-white', spec: '#C2410C · ตัวเลขขาว' },
];

const RULES: { icon: LucideIcon; text: string }[] = [
  { icon: Heading, text: 'ไม่มีแถบชื่อหน้าบนจอ — PageHeader = h1 ซ่อน (sr-only) + แถวปุ่มชิดขวาเมื่อมี actions' },
  { icon: Ban, text: 'ไม่ใช้อีโมจิตกแต่ง — ใช้ไอคอน lucide เมื่อช่วยสื่อความ (อีโมจิที่ผู้ใช้พิมพ์ รีแอ็กชัน กาชา/สติกเกอร์ คงไว้)' },
  { icon: LayoutGrid, text: 'การ์ดชั้นเดียว ไม่ซ้อนกล่องในกล่อง — แบ่งด้วยระยะห่างหรือเส้นแบ่ง' },
  { icon: MousePointerClick, text: 'ปุ่มหลัก 1 ปุ่มต่อจุดตัดสินใจ · ยกเลิก = secondary · ลบ แบน ปฏิเสธ = danger' },
  { icon: CircleDot, text: 'ที่เลือกอยู่ = bg-brand + glow ทรงแคปซูล · เลือกแบบเบา = primary-soft' },
  { icon: Palette, text: 'สีจากโทเคนเท่านั้น (ยกเว้น Facebook, LINE, เหรียญ, IconTile) · ไล่สีจาก 4 คลาสที่กำหนด' },
  { icon: Type, text: 'ขนาด 24/20/18/16/14/12 ไม่ต่ำกว่า 12px · ไม่เว้นระยะตัวอักษรไทย' },
  { icon: Accessibility, text: 'คอนทราสต์ AA · โฟกัสเห็นชัด · ไม่สื่อความหมายด้วยสีอย่างเดียว' },
];

const TOC: { id: string; label: string }[] = [
  { id: 'rules', label: 'กติกา' },
  { id: 'colors', label: 'สี' },
  { id: 'text', label: 'สีข้อความ' },
  { id: 'gradients', label: 'ไล่สี' },
  { id: 'elevation', label: 'เงาและมุม' },
  { id: 'type', label: 'ตัวอักษร' },
  { id: 'buttons', label: 'ปุ่ม' },
  { id: 'selection', label: 'สถานะที่เลือก' },
  { id: 'badges', label: 'ป้าย' },
  { id: 'tiles', label: 'IconTile' },
  { id: 'headers', label: 'หัวข้อ' },
  { id: 'cards', label: 'การ์ด' },
  { id: 'inputs', label: 'ช่องกรอก' },
  { id: 'social', label: 'Facebook / LINE' },
];

function Section({
  id,
  title,
  icon,
  tone,
  note,
  children,
}: {
  id: string;
  title: string;
  icon: LucideIcon;
  tone: TileTone;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 space-y-4">
      <div className="space-y-1.5">
        <h2 id={`${id}-title`} className="flex items-center gap-2.5 text-xl font-bold text-fg">
          <IconTile icon={icon} tone={tone} size="sm" />
          {title}
        </h2>
        {note && <p className="text-sm text-fg-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Caption({ children }: { children: ReactNode }) {
  return <p className="text-xs font-semibold text-fg-subtle">{children}</p>;
}

/** ค่าของโหมดสว่าง/มืด + จุดสีจริง (ไม่ขึ้นกับธีมที่เลือกอยู่) */
function ModeLine({ mode, color, children }: { mode: 'light' | 'dark' | 'both'; color?: string; children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-xs text-fg-muted">
      {mode === 'light' && <Sun className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />}
      {mode === 'dark' && <Moon className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />}
      {mode === 'both' ? <span className="shrink-0">ทั้งสองโหมด</span> : <span className="sr-only">{mode === 'light' ? 'โหมดสว่าง:' : 'โหมดมืด:'}</span>}
      {color && <span className="mt-px h-3.5 w-3.5 shrink-0 rounded-full border border-line" style={{ background: color }} aria-hidden />}
      <span className="min-w-0 break-words font-mono tabular-nums">{children}</span>
    </p>
  );
}

function SwatchCard({ s }: { s: Swatch }) {
  return (
    <div className={cx(cardClass, 'overflow-hidden')}>
      {/* แถบบน = โทเคนจริงในธีมที่เลือกอยู่ · glass/overlay วางบนไล่สีให้เห็นความโปร่ง */}
      <div
        className={cx('relative h-14 border-b border-line', s.layered ? 'bg-vivid' : s.cls)}
        style={s.cls ? undefined : { background: s.light }}
        aria-hidden
      >
        {s.layered && <div className={cx('absolute inset-x-3 inset-y-2.5 rounded-control', s.cls)} />}
      </div>
      <div className="space-y-1 p-3">
        <p className="text-sm font-semibold text-fg">{s.name}</p>
        {s.cls && <p className="font-mono text-xs text-fg-subtle">{s.cls}</p>}
        <p className="text-xs text-fg-muted">{s.use}</p>
        <div className="space-y-0.5 pt-1">
          {s.dark ? (
            <>
              <ModeLine mode="light" color={s.light}>{s.light}</ModeLine>
              <ModeLine mode="dark" color={s.dark}>{s.dark}</ModeLine>
            </>
          ) : (
            <ModeLine mode="both" color={s.light}>{s.light}</ModeLine>
          )}
        </div>
      </div>
    </div>
  );
}

function GradientInfo({ cls, light, dark, use }: { cls: string; light: string; dark?: string; use: string }) {
  return (
    <div className="space-y-1.5 p-4">
      <p className="font-mono text-sm font-semibold text-fg">{cls}</p>
      <p className="text-sm text-fg-muted">{use}</p>
      <div className="space-y-0.5 pt-0.5">
        {dark ? (
          <>
            <ModeLine mode="light">{light}</ModeLine>
            <ModeLine mode="dark">{dark}</ModeLine>
          </>
        ) : (
          <ModeLine mode="both">{light}</ModeLine>
        )}
      </div>
    </div>
  );
}

function CodeLine({ children }: { children: string }) {
  return <code className="block whitespace-pre-wrap break-words font-mono text-xs text-fg-muted">{children}</code>;
}

export default function StyleGuidePage() {
  if (process.env.NODE_ENV === 'production') notFound();

  return (
    <main className="mx-auto max-w-6xl space-y-12 px-4 py-8 sm:px-6 sm:py-10">
      <div className="space-y-5">
        <PageHeader
          title="ระบบดีไซน์ Aurora v2"
          actions={
            <div className="w-full sm:w-72">
              <ThemeToggle />
            </div>
          }
        />
        <nav aria-label="สารบัญ" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {TOC.map((t) => (
            <a
              key={t.id}
              href={`#${t.id}`}
              className="inline-flex min-h-9 shrink-0 items-center rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              {t.label}
            </a>
          ))}
        </nav>
      </div>

      <Section
        id="rules"
        title="กติกาหลัก"
        icon={Sparkles}
        tone="brand"
        note="หน้านี้เปิดได้เฉพาะตอน dev (production = 404) · ค่าสีคัดจาก src/app/globals.css — แก้ที่นั่นแล้วอัปเดตหน้านี้ด้วย"
      >
        <ul className={cx(cardClass, 'grid gap-x-6 gap-y-3 p-5 sm:grid-cols-2')}>
          {RULES.map((r) => (
            <li key={r.text} className="flex items-start gap-3 text-sm text-fg">
              <r.icon className="mt-0.5 h-4 w-4 shrink-0 text-link" aria-hidden />
              <span>{r.text}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        id="colors"
        title="สีพื้นและสีบทบาท"
        icon={Palette}
        tone="pink"
        note="ใช้ชื่อบทบาท ไม่ใช้ชื่อสี · แถบบนของแต่ละการ์ดเปลี่ยนตามธีมที่เลือก ส่วนค่าด้านล่างคือค่าจริงของทั้งสองโหมด"
      >
        <div className="space-y-6">
          {COLOR_GROUPS.map((g) => (
            <div key={g.title} className="space-y-3">
              <h3 className="text-base font-semibold text-fg">{g.title}</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {g.items.map((s) => (
                  <SwatchCard key={s.name} s={s} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        id="text"
        title="สีข้อความ"
        icon={Droplet}
        tone="cyan"
        note="ตัวเลข = คอนทราสต์เทียบพื้น surface (สว่าง / มืด) — ทุกตัวผ่าน 4.5:1 · ตัวหนังสือบน bg-brand ใช้ text-on-primary (ขาว)"
      >
        <div className={cx(cardClass, 'divide-y divide-line')}>
          {TEXT_TOKENS.map((t) => (
            <div key={t.name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3">
              <p className={cx('text-base', t.cls)}>ศิษย์เก่าวิทยาการคอมพิวเตอร์ แม่โจ้ — {t.use}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-mono text-xs text-fg-subtle">{t.cls}</span>
                <ModeLine mode="light" color={t.light}>{t.light}</ModeLine>
                <ModeLine mode="dark" color={t.dark}>{t.dark}</ModeLine>
                <span className="text-xs text-fg-muted tabular-nums">{t.ratio}</span>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        id="gradients"
        title="ไล่สี"
        icon={Wand2}
        tone="pink"
        note="ใช้ได้ 4 คลาสนี้เท่านั้น (นอกจากนี้มีแค่สีของ IconTile เหรียญ การ์ดสะสม และกราฟ) — ห้ามแต่งไล่สีเอง"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className={cx(cardClass, 'overflow-hidden')}>
            <div className="flex h-24 items-center justify-center bg-brand px-4 text-center text-sm font-semibold text-on-primary">
              ตัวหนังสือขาวทับได้ทุกจุด
            </div>
            <GradientInfo
              cls="bg-brand"
              light="135° #7C3AED → #5B4BEA → #2563EB"
              use="ปุ่มหลัก เมนู/แท็บ/ชิปที่เลือก ป้าย brand · ขาวบนไล่สี ≥5.2:1"
            />
          </div>
          <div className={cx(cardClass, 'overflow-hidden')}>
            <div className="h-24 bg-vivid" aria-hidden />
            <GradientInfo
              cls="bg-vivid"
              light="135° #8B2FF7 → #3B6FE8 → #00D4FF"
              use="ตกแต่งล้วน: แถบความคืบหน้า เส้นใต้ แสงพื้นหลัง · ห้ามวางตัวหนังสือทับ"
            />
          </div>
          <div className={cx(cardClass, 'overflow-hidden')}>
            <div className="flex h-24 items-center justify-center border-b border-line px-4">
              <p className="text-2xl font-bold">
                <span className="text-gradient">ศิษย์เก่า 2,569</span>
              </p>
            </div>
            <GradientInfo
              cls="text-gradient"
              light="110° #7C3AED → #2563EB → #0E7490"
              dark="110° #A78BFA → #818CF8 → #22D3EE"
              use="หัวข้อและตัวเลขใหญ่ ≥18px เท่านั้น"
            />
          </div>
          <div className="overflow-hidden rounded-card border-brand shadow-card">
            <div className="flex h-24 items-center justify-center border-b border-line px-4 text-center text-sm font-semibold text-fg">
              การ์ดใบนี้ทั้งใบคือ border-brand
            </div>
            <GradientInfo
              cls="border-brand"
              light="ขอบ 1px ไล่สีแบบ bg-vivid บนพื้น surface"
              use="การ์ดเด่น (หน้าเข้าสู่ระบบ/สมัคร) · คลาสนี้ตั้งพื้นเอง ห้ามผสม bg-*"
            />
          </div>
        </div>
      </Section>

      <Section
        id="elevation"
        title="เงาและมุมโค้ง"
        icon={Layers}
        tone="brand"
        note="เงาอมม่วงจางๆ (โหมดมืดเป็นเงาดำ) · แสงเรือง (glow) ใช้กับปุ่มหลัก เมนู/แท็บ/ชิปที่เลือก และของเด่น 1 ชิ้นต่อจอเท่านั้น ไม่ใส่ทุกการ์ด"
      >
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
          {SHADOWS.map((s) => (
            <div key={s.cls} className="space-y-2">
              <div
                className={cx(
                  'flex h-20 items-center justify-center rounded-card px-2 text-center font-mono text-xs',
                  s.glow ? 'bg-brand text-on-primary' : 'border border-line bg-surface text-fg',
                  s.cls,
                )}
              >
                {s.cls}
              </div>
              <p className="text-xs text-fg-muted">{s.use}</p>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-5 pt-2 sm:grid-cols-4">
          {RADII.map((r) => (
            <div key={r.cls} className="flex items-center gap-3">
              <div className={cx('h-14 w-14 shrink-0 border-2 border-primary/40 bg-primary-soft', r.cls)} aria-hidden />
              <div className="min-w-0">
                <p className="font-mono text-xs font-semibold text-fg">{r.cls}</p>
                <p className="text-xs text-fg-muted">
                  {r.px} · {r.use}
                </p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        id="type"
        title="ตัวอักษร"
        icon={Type}
        tone="blue"
        note="font-sans = Space Grotesk (ละตินและตัวเลข) + Anuphan (ไทย) ตั้งไว้ใน layout.tsx · 6 ขนาด 4 น้ำหนัก · ห้ามต่ำกว่า 12px · ห้ามเว้นระยะตัวอักษร (tracking) กับข้อความไทย"
      >
        <div className={cx(cardClass, 'divide-y divide-line')}>
          {TYPE_SCALE.map((t) => (
            <div key={t.cls} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
              <p className={cx('text-fg', t.cls)}>รวมพลังศิษย์เก่า CSMJU 2569</p>
              <p className="text-xs text-fg-muted">
                <span className="font-mono">{t.cls}</span> · {t.px}px / {t.weight} · {t.use}
              </p>
            </div>
          ))}
        </div>
      </Section>

      <Section
        id="buttons"
        title="ปุ่ม"
        icon={MousePointerClick}
        tone="brand"
        note="ปุ่มแคปซูลจาก buttonClass / Button เท่านั้น · ปุ่มหลัก 1 ปุ่มต่อจุดตัดสินใจ · ยกเลิก = secondary (ไม่ใช่สีแดง) · ลบ แบน ปฏิเสธ = danger · ปุ่มไอคอนอย่างเดียวต้องกลมและมี aria-label"
      >
        <div className={cx(cardClass, 'space-y-5 p-5')}>
          <div className="space-y-2.5">
            <Caption>ประเภท (variant): primary · secondary · ghost · danger · disabled</Caption>
            <div className="flex flex-wrap items-center gap-3">
              <Button>โพสต์</Button>
              <Button variant="secondary">ยกเลิก</Button>
              <Button variant="ghost">ข้าม</Button>
              <Button variant="danger">ลบโพสต์</Button>
              <Button disabled>ปิดใช้งาน</Button>
            </div>
          </div>
          <div className="space-y-2.5">
            <Caption>ขนาด (size)</Caption>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm">sm · 32px</Button>
              <Button size="md">md · 40px</Button>
              <Button size="lg">lg · 48px</Button>
            </div>
          </div>
          <div className="space-y-2.5">
            <Caption>มีไอคอน · ไอคอนอย่างเดียว (กลม + aria-label) · ลิงก์ที่หน้าตาเป็นปุ่ม</Caption>
            <div className="flex flex-wrap items-center gap-3">
              <Button>
                <Plus className="h-4 w-4" aria-hidden />
                สร้างโพสต์
              </Button>
              <Button variant="secondary" className="w-10 px-0!" aria-label="แก้ไข">
                <Pencil className="h-4 w-4" aria-hidden />
              </Button>
              <Button variant="ghost" className="w-10 px-0!" aria-label="ค้นหา">
                <Search className="h-4 w-4" aria-hidden />
              </Button>
              <Button variant="danger" className="w-10 px-0!" aria-label="ลบ">
                <Trash2 className="h-4 w-4" aria-hidden />
              </Button>
              <a href="#buttons" className={buttonClass('secondary', 'md')}>
                ดูทั้งหมด
                <ArrowRight className="h-4 w-4" aria-hidden />
              </a>
            </div>
          </div>
          <div className="space-y-3 border-t border-line pt-5">
            <Caption>ตัวอย่างจุดตัดสินใจ: ยกเลิก = secondary · ยืนยันการลบ = danger</Caption>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-fg">ลบโพสต์นี้หรือไม่? การลบย้อนกลับไม่ได้</p>
              <div className="flex gap-2">
                <Button variant="secondary">ยกเลิก</Button>
                <Button variant="danger">ลบ</Button>
              </div>
            </div>
          </div>
        </div>
      </Section>

      <Section
        id="selection"
        title="สถานะที่เลือก"
        icon={CircleDot}
        tone="emerald"
        note="แท็บ ตัวเลือกแบบแบ่งช่อง ชิปกรอง: ที่เลือก = bg-brand + glow ทรงแคปซูล · ที่ไม่ได้เลือก = text-fg-muted hover:bg-surface-2 · แถวที่เลือกในรายการ = bg-primary-soft"
      >
        <div className={cx(cardClass, 'space-y-5 p-5')}>
          <div className="space-y-2.5">
            <Caption>แท็บ / ตัวเลือกแบบแบ่งช่อง</Caption>
            <div className="inline-flex gap-1 rounded-full border border-line bg-surface p-1">
              {['ทั้งหมด', 'รอตรวจ', 'อนุมัติแล้ว'].map((label, i) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={i === 0}
                  className={cx(
                    'min-h-9 rounded-full px-4 text-sm font-medium transition-colors',
                    i === 0 ? 'bg-brand text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2.5">
            <Caption>ชิปกรอง</Caption>
            <div className="flex flex-wrap gap-2">
              {CHIPS.map((label, i) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={i === 0}
                  className={cx(
                    'inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors',
                    i === 0 ? 'border-transparent bg-brand text-on-primary shadow-glow-sm' : 'border-line text-fg-muted hover:bg-surface-2 hover:text-fg',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2.5">
            <Caption>เลือกแบบเบา (แถวในรายการ)</Caption>
            <div className="max-w-sm space-y-1">
              {['รุ่น 22', 'รุ่น 23', 'รุ่น 24'].map((label, i) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={i === 1}
                  className={cx(
                    'flex min-h-10 w-full items-center justify-between rounded-control px-3 text-left text-sm transition-colors',
                    i === 1 ? 'bg-primary-soft font-medium text-primary-soft-fg' : 'text-fg hover:bg-surface-2',
                  )}
                >
                  {label}
                  {i === 1 && <CheckCircle2 className="h-4 w-4" aria-hidden />}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Section>

      <Section
        id="badges"
        title="ป้ายและข้อความแจ้ง"
        icon={Tag}
        tone="amber"
        note="สีต้องมาคู่กับไอคอนหรือคำเสมอ ไม่สื่อความหมายด้วยสีอย่างเดียว (WCAG 1.4.1) · ข้อความแจ้งวางเดี่ยวๆ ไม่ซ้อนในการ์ดอื่น"
      >
        <div className={cx(cardClass, 'space-y-5 p-5')}>
          <div className="flex flex-wrap gap-x-5 gap-y-4">
            {BADGES.map((b) => (
              <div key={b.tone} className="flex flex-col items-start gap-1.5">
                <Badge tone={b.tone}>
                  {b.icon}
                  {b.label}
                </Badge>
                <span className="font-mono text-xs text-fg-subtle">{b.tone}</span>
              </div>
            ))}
          </div>
          <div className="space-y-2.5 border-t border-line pt-5">
            <Caption>อันดับ = วงกลมมีตัวเลข (ไม่ใช้อีโมจิเหรียญหรือมงกุฎ) · อันดับ 4 ขึ้นไปใช้พื้น surface-2</Caption>
            <ol className="flex flex-wrap items-center gap-5">
              {MEDAL_DISCS.map((m) => (
                <li key={m.rank} className="flex items-center gap-2.5">
                  <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums', m.cls)}>
                    <span className="sr-only">อันดับ </span>
                    {m.rank}
                  </span>
                  <span className="text-xs text-fg-muted">
                    {m.name} <span className="font-mono">{m.spec}</span>
                  </span>
                </li>
              ))}
              <li className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-bold tabular-nums text-fg-muted">
                  <span className="sr-only">อันดับ </span>4
                </span>
                <span className="text-xs text-fg-muted">อันดับอื่น</span>
              </li>
            </ol>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <p className="flex items-start gap-2 rounded-control bg-primary-soft px-3.5 py-3 text-sm text-primary-soft-fg">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            โพสต์แรกรับ +20 แต้ม
          </p>
          <p className="flex items-start gap-2 rounded-control bg-success-soft px-3.5 py-3 text-sm text-success-fg">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            บันทึกโปรไฟล์แล้ว
          </p>
          <p className="flex items-start gap-2 rounded-control bg-warning-soft px-3.5 py-3 text-sm text-warning-fg">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            บัญชีรอผู้ดูแลอนุมัติ
          </p>
          <p className="flex items-start gap-2 rounded-control bg-danger-soft px-3.5 py-3 text-sm text-danger-fg">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง
          </p>
        </div>
      </Section>

      <Section
        id="tiles"
        title="IconTile กล่องไอคอนไล่สี"
        icon={Shapes}
        tone="pink"
        note="เลือกโทนตามความหมาย · ไอคอนขาวผ่าน 3:1 ทุกโทน · ใส่หัวการ์ดผ่าน SectionHeader"
      >
        <div className={cx(cardClass, 'space-y-5 p-5')}>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {TILE_TONES.map((t) => (
              <li key={t.tone} className="flex items-start gap-3">
                <IconTile icon={t.icon} tone={t.tone} size="md" />
                <div className="min-w-0">
                  <p className="font-mono text-sm font-semibold text-fg">{t.tone}</p>
                  <p className="text-sm text-fg-muted">{t.use}</p>
                  <p className="font-mono text-xs text-fg-subtle">{(TILE_TONE[t.tone].match(/#[0-9A-F]{6}/gi) ?? []).join(' → ')}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-6 border-t border-line pt-5">
            {(['sm', 'md', 'lg'] as const).map((size) => (
              <div key={size} className="flex flex-col items-center gap-1.5">
                <IconTile icon={Sparkles} tone="brand" size={size} />
                <span className="font-mono text-xs text-fg-muted">
                  {size} · {TILE_SIZE_PX[size]}px
                </span>
              </div>
            ))}
          </div>
        </div>
      </Section>

      <Section
        id="headers"
        title="PageHeader และ SectionHeader"
        icon={Heading}
        tone="blue"
        note="ไม่มีแถบชื่อหน้าบนจอแล้ว (เจ้าของเว็บขอเอาออก) — บอกตำแหน่งด้วยเมนูข้างที่ไฮไลต์และชื่อหน้าบนแถบบนของมือถือ · หัวการ์ด/วิดเจ็ตใช้ SectionHeader"
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <div className={cx(cardClass, 'space-y-4 p-5')}>
            <Caption>PageHeader = h1 แบบ sr-only + แถวปุ่มชิดขวา (แสดงเฉพาะเมื่อส่ง actions) — บนสุดของหน้านี้ก็เป็น PageHeader</Caption>
            {/* ตัวอย่างภาพเท่านั้น: inert ซ่อนจากคีย์บอร์ด/โปรแกรมอ่านหน้าจอ เพราะ PageHeader มี h1 และหน้านี้มี h1 แล้ว */}
            <div inert>
              <PageHeader
                title="จัดการระบบ"
                actions={
                  <Button variant="secondary">
                    <RefreshCw className="h-4 w-4" aria-hidden />
                    รีเฟรชข้อมูล
                  </Button>
                }
              />
            </div>
            <CodeLine>{'<PageHeader title="จัดการระบบ" actions={<Button variant="secondary">รีเฟรชข้อมูล</Button>} />'}</CodeLine>
            <ul className="space-y-2 border-t border-line pt-4 text-sm text-fg-muted">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-fg" aria-hidden />
                ส่ง title ทุกหน้าเสมอ — โปรแกรมอ่านหน้าจอใช้เป็นหัวข้อหลักของหน้า (WCAG 1.3.1 / 2.4.6)
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-fg" aria-hidden />
                ข้อมูลประกอบของหน้า (เช่น ชื่อรอบโหวต จำนวนผู้โหวต) ใส่ในหัวการ์ดที่เกี่ยวข้อง
              </li>
              <li className="flex items-start gap-2">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-fg" aria-hidden />
                ห้ามสร้างแถบชื่อหน้า ป้ายเล็กด้านบน หรือคำโปรยแบบอื่นมาแทน · icon/tone ที่ส่งเข้าไปไม่แสดงแล้ว
              </li>
            </ul>
          </div>
          <div className={cx(cardClass, 'space-y-4 p-5')}>
            <Caption>SectionHeader — หัวการ์ด/วิดเจ็ต (h2 หรือ h3)</Caption>
            <SectionHeader
              title="วันเกิดวันนี้"
              icon={PartyPopper}
              tone="pink"
              action={
                <a href="#headers" className="shrink-0 text-sm font-medium text-link hover:underline">
                  ดูทั้งหมด
                </a>
              }
            />
            <SectionHeader title="แต้มสูงสุดประจำสัปดาห์" icon={Trophy} tone="amber" action={<Badge tone="warning">สัปดาห์นี้</Badge>} />
            <SectionHeader title="สมาชิกใหม่" icon={Users} tone="blue" />
            <CodeLine>{'<SectionHeader title="วันเกิดวันนี้" icon={PartyPopper} tone="pink" action={…} />'}</CodeLine>
            <p className="border-t border-line pt-4 text-sm text-fg-muted">
              ชื่อใน SectionHeader ถูกตัดด้วย truncate เมื่อยาวเกิน — หัวข้อยาวที่ต้องอ่านครบ ให้เขียนเองเป็น IconTile + h2/h3 ที่ตัดบรรทัดได้
            </p>
          </div>
        </div>
      </Section>

      <Section
        id="cards"
        title="การ์ด"
        icon={LayoutGrid}
        tone="cyan"
        note="การ์ดชั้นเดียว (cardClass) มุม 16px ขอบบาง เงาจาง — ห้ามซ้อนกล่องในกล่อง แบ่งส่วนด้วยระยะห่าง divide-y หรือแถว hover:bg-surface-2 ที่ไม่มีขอบ"
      >
        <div className="grid gap-4 md:grid-cols-3">
          <article className={cardClass}>
            <div className="flex items-center gap-3 p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-on-primary" aria-hidden>
                ส
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-fg">สมชาย ใจดี</p>
                <p className="text-xs text-fg-muted">รุ่น 22 · 2 ชั่วโมงที่แล้ว</p>
              </div>
              <Badge tone="primary" className="ml-auto">
                กิจกรรม
              </Badge>
            </div>
            <div className="px-4 pb-4">
              <h3 className="text-lg font-bold text-fg">ชวนรุ่นพี่กลับมาเยี่ยมคณะ</h3>
              <p className="mt-1 text-base text-fg-muted">เสาร์นี้มีงานพบปะรุ่นพี่รุ่นน้องที่อาคารเรียนรวม ใครว่างแวะมาคุยกันได้นะ</p>
            </div>
            <div className="flex gap-1 border-t border-line px-2 py-1.5">
              <Button variant="ghost" size="sm">
                <Heart className="h-4 w-4" aria-hidden />
                ถูกใจ 12
              </Button>
              <Button variant="ghost" size="sm">
                <MessageCircle className="h-4 w-4" aria-hidden />
                ความคิดเห็น 3
              </Button>
            </div>
          </article>
          <a href="#cards" className={cx(cardClass, cardInteractiveClass, 'group flex flex-col gap-3 p-5')}>
            <IconTile icon={Gift} tone="emerald" size="md" />
            <div>
              <p className="text-lg font-bold text-fg">ละลายแต้ม</p>
              <p className="mt-1 text-sm text-fg-muted">การ์ดที่กดได้เพิ่ม cardInteractiveClass — ยกตัวขึ้นนิดและขอบอมม่วงตอนชี้</p>
            </div>
            <span className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-link">
              ไปที่ร้าน
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
          </a>
          <div className="flex flex-col gap-3 rounded-card border-brand p-5 shadow-pop">
            <Badge tone="brand" className="self-start">
              <Sparkles className="h-3 w-3" aria-hidden />
              การ์ดเด่น
            </Badge>
            <p className="text-lg font-bold text-fg">border-brand + shadow-pop</p>
            <p className="text-sm text-fg-muted">ใช้กับการ์ดหลักของหน้าเข้าสู่ระบบ/สมัครสมาชิก หรือของเด่น 1 ชิ้นต่อจอ — ห้ามผสม bg-* เพราะคลาสนี้ตั้งพื้นเอง</p>
          </div>
        </div>
      </Section>

      <Section
        id="inputs"
        title="ช่องกรอก"
        icon={TextCursorInput}
        tone="brand"
        note="ใช้ inputClass / Input · ป้ายชื่ออยู่เหนือช่องเสมอ ไม่ใช้ placeholder แทนป้าย · ข้อความ 16px กันมือถือซูมเอง · textarea = cx(inputClass, 'py-2.5')"
      >
        <div className={cx(cardClass, 'grid gap-5 p-5 sm:grid-cols-2')}>
          <div className="space-y-1.5">
            <label htmlFor="sg-student-id" className="block text-sm font-medium text-fg">
              รหัสนักศึกษา
            </label>
            <Input id="sg-student-id" inputMode="numeric" placeholder="เช่น 6704101001" aria-describedby="sg-student-id-hint" />
            <p id="sg-student-id-hint" className="text-xs text-fg-muted">
              ตัวเลข 10 หลัก
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sg-email" className="block text-sm font-medium text-fg">
              อีเมล
            </label>
            <Input id="sg-email" type="email" defaultValue="somchai@" aria-invalid="true" aria-describedby="sg-email-error" />
            <p id="sg-email-error" className="flex items-center gap-1 text-xs text-danger-fg">
              <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
              รูปแบบอีเมลไม่ถูกต้อง
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sg-disabled" className="block text-sm font-medium text-fg">
              รุ่น (แก้ไขไม่ได้)
            </label>
            <Input id="sg-disabled" disabled defaultValue="รุ่น 22" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sg-bio" className="block text-sm font-medium text-fg">
              แนะนำตัว
            </label>
            <textarea id="sg-bio" rows={3} className={cx(inputClass, 'resize-y py-2.5')} placeholder="เล่าเรื่องของคุณสั้นๆ" />
          </div>
          <label className="flex cursor-pointer items-start gap-3 sm:col-span-2">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
            <span className="text-sm text-fg">
              แสดงวันเกิดในโปรไฟล์
              <span className="block text-xs text-fg-muted">ค่าเริ่มต้นสำหรับสมาชิกใหม่ = ปิด</span>
            </span>
          </label>
          <p className="border-t border-line pt-4 text-sm text-fg-muted sm:col-span-2">
            SelectMenu · DatePicker · LocationPicker ใช้หน้าตาเดียวกับช่องกรอก (inputClass) แล้วเปิดป๊อปอัป rounded-2xl + shadow-pop · ตัวเลือกที่เลือกอยู่ = bg-primary-soft
          </p>
        </div>
      </Section>

      <Section
        id="social"
        title="ช่องทางติดต่อ Facebook / LINE"
        icon={Share2}
        tone="blue"
        note="ใช้สีจริงของแบรนด์ผ่าน brand-icons.tsx เท่านั้น · ทุกจุดต้องมีข้อความกำกับ เช่น “Facebook” หรือ “LINE: myid” — โลโก้อย่างเดียวไม่พอ"
      >
        <div className={cx(cardClass, 'space-y-5 p-5')}>
          <div className="space-y-2.5">
            <Caption>FacebookIcon · LineIcon (h-4 / h-5 / h-8)</Caption>
            <div className="flex flex-wrap items-center gap-4">
              <FacebookIcon className="h-4 w-4" />
              <FacebookIcon className="h-5 w-5" />
              <FacebookIcon className="h-8 w-8" />
              <span className="h-6 w-px bg-line" aria-hidden />
              <LineIcon className="h-4 w-4" />
              <LineIcon className="h-5 w-5" />
              <LineIcon className="h-8 w-8" />
            </div>
          </div>
          <div className="space-y-2.5">
            <Caption>{"ลิงก์/ปุ่ม: socialLinkClass('facebook' | 'line', extra?)"}</Caption>
            <div className="flex flex-wrap gap-3">
              <a href="#social" className={socialLinkClass('facebook')}>
                <FacebookIcon className="h-5 w-5" />
                Facebook
              </a>
              <a href="#social" className={socialLinkClass('line')}>
                <LineIcon className="h-5 w-5" />
                LINE: csmju.alumni
              </a>
            </div>
          </div>
          <div className="max-w-sm space-y-1.5 border-t border-line pt-5">
            <Caption>ป้ายชื่อช่องกรอกที่มีโลโก้กำกับ (แบบหน้าสมัครสมาชิก)</Caption>
            <label htmlFor="sg-facebook" className="inline-flex items-center gap-1.5 text-sm font-medium text-fg">
              <FacebookIcon className="h-4 w-4" />
              ลิงก์ Facebook
            </label>
            <Input id="sg-facebook" type="url" placeholder="https://facebook.com/…" />
          </div>
        </div>
      </Section>
    </main>
  );
}
