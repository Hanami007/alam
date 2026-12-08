'use client';

import { useEffect, useState } from 'react';
import { HallOfFameGrid, type HofPageData } from '@/modules/hall-of-fame/components/hall-of-fame-grid';
import { toHofCandidate } from '@/modules/hall-of-fame/hof-vote';
import { AppShell } from '@/components/layout/app-shell';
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
        <div className="mx-auto max-w-md rounded-3xl border border-rose-100 bg-white p-10 text-center shadow-xs">
          <p className="text-base font-bold text-slate-800">โหลดข้อมูลศิษย์เก่าดีเด่นไม่สำเร็จ</p>
          <p className="mt-1 text-sm text-slate-500">ลองรีเฟรชหน้านี้อีกครั้ง</p>
        </div>
      ) : !data ? (
        <div className="mx-auto max-w-6xl animate-pulse space-y-6">
          <div className="h-36 rounded-3xl bg-slate-200/70" />
          <div className="h-16 rounded-2xl bg-slate-200/70" />
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.3fr_1fr]">
            <div className="h-96 rounded-3xl bg-slate-200/70" />
            <div className="h-96 rounded-3xl bg-slate-200/70" />
          </div>
        </div>
      ) : (
        <HallOfFameGrid data={data} />
      )}
    </AppShell>
  );
}
