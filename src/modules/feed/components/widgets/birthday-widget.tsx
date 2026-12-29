'use client';

import { Cake, Check, PartyPopper } from 'lucide-react';
import { Badge, SectionHeader, buttonClass, cardClass, cx } from '@/components/ui/primitives';
import { sizedSrc } from '@/lib/image-src';

export interface BirthdayAlumnus {
  id: number;
  name: string;
  gen: string;
  date: string;
  /** อักษรย่อ (ใช้เมื่อไม่มีรูป) */
  avatar: string;
  avatarUrl?: string | null;
  /** อวยพรไปแล้ววันนี้ตามข้อมูลจาก server */
  wished?: boolean;
  /** วันเกิดของผู้ใช้เอง — ไม่มีปุ่มอวยพร */
  isSelf?: boolean;
}

interface BirthdayWidgetProps {
  alumni: BirthdayAlumnus[];
  wishedIds: Record<number, boolean>;
  onSendWish: (id: number, e?: React.MouseEvent) => void;
  dateLabel?: string;
}

export function BirthdayWidget({ alumni, wishedIds, onSendWish, dateLabel }: BirthdayWidgetProps) {
  const todayLabel =
    dateLabel ||
    new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });

  return (
    <section className={cx(cardClass, 'p-4')}>
      <SectionHeader
        icon={PartyPopper}
        tone="rose"
        title="สุขสันต์วันเกิดวันนี้"
        action={<Badge tone="primary" className="shrink-0">{todayLabel}</Badge>}
      />

      <div className="mt-3 space-y-1">
        {alumni.length === 0 ? (
          <p className="py-3 text-center text-sm text-fg-muted">วันนี้ยังไม่มีใครวันเกิดในระบบ</p>
        ) : (
          alumni.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2 py-1.5">
              <div className="flex min-w-0 items-center gap-2.5">
                {item.avatarUrl ? (
                  <img
                    src={sizedSrc(item.avatarUrl, 36)}
                    width={36}
                    height={36}
                    loading="lazy"
                    decoding="async"
                    alt=""
                    className="h-9 w-9 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-fg">
                    {item.avatar}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-fg">{item.name}</p>
                  <p className="flex items-center gap-1 text-xs text-fg-muted">
                    {item.gen} · <Cake className="h-3.5 w-3.5" aria-hidden /> {item.date}
                  </p>
                </div>
              </div>

              {item.isSelf ? (
                <Badge tone="brand" className="shrink-0 whitespace-nowrap">วันเกิดคุณ</Badge>
              ) : (wishedIds[item.id] ?? item.wished) ? (
                <span className="inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap px-2 text-sm font-semibold text-success-fg">
                  <Check className="h-4 w-4" aria-hidden /> ส่งแล้ว
                </span>
              ) : (
                <button onClick={(e) => onSendWish(item.id, e)} className={buttonClass('primary', 'sm', 'relative shrink-0 whitespace-nowrap after:absolute after:-inset-x-1 after:-inset-y-2')}>
                  <PartyPopper className="h-4 w-4" aria-hidden /> อวยพร
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
