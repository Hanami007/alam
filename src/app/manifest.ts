import type { MetadataRoute } from 'next';

/**
 * Web App Manifest → /manifest.webmanifest — ให้ "เพิ่มไปยังหน้าจอโฮม" ได้ไอคอน/ชื่อแอปและเปิดแบบเต็มจอ (ไม่มีแถบเบราว์เซอร์)
 * ไม่มี service worker (ไม่ทำงานออฟไลน์) — แค่ติดตั้งเป็นไอคอนบนหน้าจอโฮม
 * path มีจุด middleware จึงปล่อยผ่านโดยไม่ต้องล็อกอิน (เบราว์เซอร์ดึงไฟล์นี้แบบไม่ส่ง cookie บางกรณี)
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'CSMJUConnect | ระบบศิษย์เก่า',
    short_name: 'CSMJUConnect',
    description: 'ชุมชนศิษย์เก่าวิทยาการคอมพิวเตอร์ ม.แม่โจ้ — ฟีดข่าวสาร หนังสือรุ่น แผนที่ศิษย์เก่า และคลังภาพเก่า',
    lang: 'th',
    start_url: '/feed',
    scope: '/',
    display: 'standalone',
    // สีแบรนด์ v2: พื้นหน้าเปิดแอป = canvas โหมดสว่าง · แถบสถานะ = ม่วงหลัก (globals.css --canvas / --primary)
    background_color: '#F6F5FC',
    theme_color: '#7C3AED',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
