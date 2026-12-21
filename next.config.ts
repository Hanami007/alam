import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "bcryptjs"],
  // จำเป็นสำหรับ Docker build แบบ standalone (ดู Dockerfile / deploy-to-server.sh)
  output: "standalone",
  // Security headers พื้นฐาน: กันหน้าเว็บถูกฝังใน iframe ของเว็บอื่น (clickjacking ปุ่มแอดมิน),
  // กัน browser เดา content-type เอง (MIME sniffing) และไม่ส่ง URL เต็มไปยังเว็บภายนอก
  async headers() {
    return [
      // หน้า HTML: ให้เบราว์เซอร์/CDN ถามเซิร์ฟเวอร์ใหม่ทุกครั้ง (no-cache = ใช้ของเดิมได้ถ้าไม่เปลี่ยน ตอบ 304)
      // ไม่งั้น deploy ใหม่แล้ว HTML เก่าที่ค้างอยู่จะชี้ไปไฟล์ JS ชื่อเก่าที่ไม่มีแล้ว
      // (ไฟล์ /_next/static/* มีเลขรุ่นในชื่อ Next.js ใส่ immutable 1 ปีให้เอง · API ไม่แตะ)
      {
        source: '/:path((?!_next/|api/).*)',
        headers: [{ key: 'Cache-Control', value: 'no-cache' }],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
