'use client';

import { Award, Users } from 'lucide-react';
import { IconTile, cardClass, cx } from '@/components/ui/primitives';

interface StatsWidgetProps {
  totalAlumni: number;
  outstandingAlumni: number;
}

/** ตัวเลขสรุปแบบการ์ดสถิติในเว็บอ้างอิง: กล่องไอคอนสี + ตัวเลขใหญ่ไล่สี · จัดกึ่งกลางการ์ด (เจ้าของเว็บขอ 28 ธ.ค. 2569) */
export function StatsWidget({ totalAlumni, outstandingAlumni }: StatsWidgetProps) {
  const items = [
    { label: 'ศิษย์เก่าในระบบ', value: totalAlumni, icon: Users, tone: 'blue' as const },
    { label: 'ศิษย์เก่าดีเด่น', value: outstandingAlumni, icon: Award, tone: 'amber' as const },
  ];
  return (
    <div className="grid grid-cols-2 gap-3">
      {items.map((it) => (
        <div key={it.label} className={cx(cardClass, 'flex flex-col items-center p-4 text-center')}>
          <IconTile icon={it.icon} tone={it.tone} size="sm" />
          <p className="mt-3 text-3xl font-bold leading-none tabular-nums">
            <span className="text-gradient">{it.value}</span>
          </p>
          <p className="mt-1.5 text-sm text-fg-muted">{it.label}</p>
        </div>
      ))}
    </div>
  );
}
