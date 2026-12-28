import type { Metadata, Viewport } from 'next';
import { Anuphan, Space_Grotesk } from 'next/font/google';
import { THEME_INIT_SCRIPT } from '@/components/ui/theme';
import './globals.css';
import { WebVitals } from '@/components/web-vitals';

// ตัวอังกฤษ/ตัวเลขใช้ Space Grotesk (แบบเว็บอ้างอิง) · ตัวไทยใช้ Anuphan (ความสูงตัวอักษรเข้ากัน)
// Space Grotesk ไม่มีอักษรไทย เบราว์เซอร์จึงหยิบ Anuphan มาแสดงตัวไทยเองทีละตัว
const spaceGrotesk = Space_Grotesk({
  variable: '--font-space-grotesk',
  subsets: ['latin'],
  weight: 'variable',
  display: 'swap',
});

const anuphan = Anuphan({
  variable: '--font-anuphan',
  subsets: ['thai', 'latin'],
  weight: 'variable',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'CSMJUConnect | ระบบศิษย์เก่า',
  description: 'แพลตฟอร์มเชื่อมต่อศิษย์เก่ามหาวิทยาลัย วอลล์ข่าวสาร ศิษย์เก่าดีเด่น แผนที่ศิษย์เก่า และคลังภาพเก่า',
  applicationName: 'CSMJUConnect',
  // "เพิ่มไปยังหน้าจอโฮม" บน iPhone/iPad: ชื่อใต้ไอคอน + เปิดเต็มจอ (manifest อยู่ที่ app/manifest.ts)
  appleWebApp: {
    capable: true,
    title: 'CSMJUConnect',
    statusBarStyle: 'default',
  },
  icons: {
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

// สีแถบสถานะ/แถบที่อยู่บนมือถือ (และหน้าต่างแอปตอนติดตั้งแล้ว) — ตามพื้นหลังของโหมดสว่าง/มืด
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F6F5FC' },
    { media: '(prefers-color-scheme: dark)', color: '#07070F' },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" suppressHydrationWarning className={`${spaceGrotesk.variable} ${anuphan.variable}`}>
      <head>
        {/* ตั้งธีมก่อนวาดหน้าจอ กันจอขาวแวบตอนเปิดในโหมดมืด */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased text-fg selection:bg-primary selection:text-on-primary" suppressHydrationWarning>
        <WebVitals />
        {children}
      </body>
    </html>
  );
}
