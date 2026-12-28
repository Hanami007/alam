'use client';

import { useState, useEffect } from 'react';
import { GlobePanel } from '@/modules/map/components/globe-panel';
import { AppShell } from '@/components/layout/app-shell';
import { api } from '@/lib/api-client';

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
        /* Loading Skeleton — โครงเดียวกับหน้าจริง: แถบตัวเลือก (+ สถิติ 3 ช่อง) · กรอบแผนที่ (หน้านี้ไม่มีแถบหัวบนจอ) */
        <div role="status">
          <span className="sr-only">กำลังโหลดแผนที่ศิษย์เก่า...</span>
          <div className="space-y-6 animate-pulse" aria-hidden>
            <div className="h-28 rounded-card bg-line xl:h-[72px]" />
            <div className="h-[560px] rounded-card bg-line" />
          </div>
        </div>
      ) : (
        <GlobePanel hometownData={data.hometownData} workplaceData={data.workplaceData} />
      )}
    </AppShell>
  );
}
