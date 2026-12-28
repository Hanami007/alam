import type { Metadata, Viewport } from 'next';
import { Prompt, Inter } from 'next/font/google';
import './globals.css';
import { WebVitals } from '@/components/web-vitals';

const promptFont = Prompt({
  variable: '--font-prompt',
  subsets: ['thai', 'latin'],
  // เฉพาะน้ำหนักที่ใช้จริง (font-normal/medium/semibold/bold) — 300 ไม่มีคลาสไหนใช้ ตัดออกลดไฟล์ฟอนต์ที่ต้องโหลด
  // (font-extrabold/black ใช้ 700 ทำตัวหนาเพิ่มเหมือนเดิม เพราะไม่เคยโหลด 800/900)
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

const interFont = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  display: 'swap',
  // Inter เป็นแค่ฟอนต์สำรองหลัง Prompt (ซึ่งมีตัวอักษรอังกฤษอยู่แล้ว) — ไม่ต้องโหลดล่วงหน้าทุกหน้า
  // เบราว์เซอร์จะโหลดเองเฉพาะตอนเจอตัวอักษรที่ Prompt ไม่มี
  preload: false,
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

// สีแถบสถานะ/แถบที่อยู่บนมือถือ (และหน้าต่างแอปตอนติดตั้งแล้ว) — สีหลักของแบรนด์ (.gradient-primary)
export const viewport: Viewport = {
  themeColor: '#6366F1',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" suppressHydrationWarning className={`${promptFont.variable} ${interFont.variable}`}>
      <body className="font-sans antialiased bg-[#F8FAFC] text-slate-900 selection:bg-indigo-500 selection:text-white" suppressHydrationWarning>
        <WebVitals />
        {children}
      </body>
    </html>
  );
}