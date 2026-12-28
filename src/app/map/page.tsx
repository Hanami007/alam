'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { AppShell } from '@/components/layout/app-shell';
import { api } from '@/lib/api-client';

/**
 * โครงหน้าแผนที่ระหว่างรอข้อมูลและรอโค้ดลูกโลก — ใช้ตัวเดียวกันทั้งสองช่วง หน้าจึงไม่กระโดด
 * โครงเดียวกับหน้าจริง: แถบตัวเลือก (+ สถิติ 3 ช่อง) · กรอบแผนที่ (หน้านี้ไม่มีแถบหัวบนจอ)
 */
function MapSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">กำลังโหลดแผนที่ศิษย์เก่า...</span>
      <div className="space-y-6 animate-pulse" aria-hidden>
        <div className="h-28 rounded-card bg-line xl:h-[72px]" />
        <div className="h-[560px] rounded-card bg-line" />
      </div>
    </div>
  );
}

// ลูกโลก 3D (three.js + react-globe.gl ~500 KB) โหลดเฉพาะตอนเปิดหน้านี้จริง — เดิม import ตรงๆ ทำให้หน้าอื่น
// (เช่นฟีด) โหลดโค้ดนี้มาด้วยเวลา Next.js prefetch ลิงก์ /map ในเมนู
const GlobePanel = dynamic(() => import('@/modules/map/components/globe-panel').then((m) => m.GlobePanel), {
  ssr: false,
  loading: () => <MapSkeleton />,
});

export default function MapPage() {
  const [data, setData] = useState<{ hometownData: any[]; workplaceData: any[] }>({
    hometownData: [],
    workplaceData: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadMap() {
      try {
        setLoading(true);
        const res = await api.map.getData();
        if (res && res.hometownData && res.workplaceData) {
          setData(res);
        }
      } catch (err) {
        console.error('[MapPage] Error loading map data:', err);
      } finally {
        setLoading(false);
      }
    }

    loadMap();
  }, []);

  return (
    <AppShell>
      {loading ? (
        <MapSkeleton />
      ) : (
        <GlobePanel hometownData={data.hometownData} workplaceData={data.workplaceData} />
      )}
    </AppShell>
  );
}
