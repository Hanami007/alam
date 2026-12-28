'use client';

import { useEffect, useState } from 'react';
import { HallOfFameGrid, type HofPageData } from '@/modules/hall-of-fame/components/hall-of-fame-grid';
import { toHofCandidate } from '@/modules/hall-of-fame/hof-vote';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';

export default function HallOfFamePage() {
  const [data, setData] = useState<HofPageData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api.hof
      .getCandidates()
      .then((res) =>
        setData({
          candidates: (res?.candidates ?? []).map(toHofCandidate),
          campaign: res?.campaign ?? null,
          me: res?.me ?? null,
          voterCount: res?.voterCount ?? 0,
        })
      )
      .catch((err) => {
        console.error('[HallOfFamePage] Error fetching candidates:', err);
        setFailed(true);
      });
  }, []);

  return (
    <AppShell>
      {failed ? (
        <Card className="mx-auto max-w-md p-8 text-center">
          <p className="text-base font-semibold text-fg">โหลดข้อมูลศิษย์เก่าดีเด่นไม่สำเร็จ</p>
          <p className="mt-1 text-sm text-fg-muted">ลองรีเฟรชหน้านี้อีกครั้ง</p>
        </Card>
      ) : !data ? (
        // โครงรอโหลด: แถบตั๋ว → หัวส่วนผู้นำ → โพเดียม + อันดับ (ตรงกับหน้าตาจริง · ไม่มีแถวหัวหน้าที่มองเห็นแล้ว)
        <div className="mx-auto max-w-6xl animate-pulse space-y-6 px-2 py-2 sm:px-4" aria-hidden>
          <div className="h-16 rounded-card bg-line" />
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 shrink-0 rounded-[10px] bg-line" />
            <div className="h-5 w-44 max-w-full rounded-control bg-line" />
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.3fr_1fr]">
            <div className="h-96 rounded-card bg-line" />
            <div className="h-96 rounded-card bg-line" />
          </div>
        </div>
      ) : (
        <HallOfFameGrid data={data} />
      )}
    </AppShell>
  );
}
