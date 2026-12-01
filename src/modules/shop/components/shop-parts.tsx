'use client';

import { useEffect, useState } from 'react';
import { Info, Search, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import type { ShopQuote, ShopSticker } from '../types';

/** รูปสติกเกอร์ — รูปที่แอดมินอัปโหลด หรืออีโมจิชั่วคราว */
export function StickerFace({ sticker, size = 40 }: { sticker: Pick<ShopSticker, 'name' | 'imageUrl' | 'emoji'>; size?: number }) {
  if (sticker.imageUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={sticker.imageUrl} alt={sticker.name} width={size} height={size} className="object-contain" style={{ width: size, height: size }} />;
  }
  return (
    <span role="img" aria-label={sticker.name} className="inline-flex items-center justify-center leading-none" style={{ width: size, height: size, fontSize: size * 0.8 }}>
      {sticker.emoji}
    </span>
  );
}

export function Avatar({ src, name, size = 40 }: { src: string | null; name: string; size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src || DEFAULT_AVATAR}
      alt={name}
      className="shrink-0 rounded-2xl border border-white object-cover shadow-xs"
      style={{ width: size, height: size }}
    />
  );
}

/** จำนวนดาวที่คำคมได้รับ */
export function StarCount({ count }: { count: number }) {
  return count > 0 ? (
    <span className="inline-flex w-fit items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-extrabold text-amber-600 ring-1 ring-amber-200">
      ★ {count} ดาว
    </span>
  ) : (
    <span className="text-[11px] text-slate-400">ยังไม่มีดาว เป็นคนแรกเลย</span>
  );
}

/** เลือกเพื่อนจากรายชื่อคนที่มีคำคมในหนังสือรุ่น (ค้นหาด้วยชื่อหรือรุ่น) */
export function FriendPicker({
  quotes,
  selectedId,
  onSelect,
}: {
  quotes: ShopQuote[];
  selectedId: number | null;
  onSelect: (userId: number) => void;
}) {
  const [q, setQ] = useState('');
  const keyword = q.trim().toLowerCase();
  const list = quotes.filter(
    (x) => !x.isMine && (!keyword || x.name.toLowerCase().includes(keyword) || (x.generation ?? '').toLowerCase().includes(keyword))
  );
  return (
    <div className="space-y-2">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ค้นหาชื่อเพื่อน หรือรุ่น"
          className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        />
      </label>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {list.length === 0 ? (
          <p className="py-3 text-xs text-slate-400">ไม่พบเพื่อนที่มีคำคมในหนังสือรุ่น</p>
        ) : (
          list.map((x) => (
            <button
              key={x.userId}
              onClick={() => onSelect(x.userId)}
              className={`flex w-24 shrink-0 flex-col items-center gap-1 rounded-2xl border p-2 text-center transition-all cursor-pointer ${
                selectedId === x.userId ? 'border-indigo-400 bg-indigo-50 shadow-xs' : 'border-slate-100 bg-white hover:border-indigo-200'
              }`}
            >
              <Avatar src={x.avatarUrl} name={x.name} size={40} />
              <span className="w-full truncate text-[11px] font-bold text-slate-700">{x.name}</span>
              <span className="w-full truncate text-[10px] text-slate-400">{x.generation ?? ''}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

/** ป๊อปอัปกติกาเพิ่มเติม — รวมกติกาทั้ง 3 ส่วน ส่วนที่เปิดอยู่ขึ้นก่อน */
export function RulesDialog({
  sections,
  onClose,
}: {
  sections: { id: string; icon: string; title: string; items: string[]; active?: boolean }[];
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const ordered = [...sections].sort((x, y) => Number(Boolean(y.active)) - Number(Boolean(x.active)));
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/40 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="shop-rules-title"
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] bg-white shadow-xl animate-slide-up sm:rounded-[28px]"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 id="shop-rules-title" className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Info className="h-4 w-4 text-indigo-500" /> กติกาเพิ่มเติม
            </h2>
            <button onClick={onClose} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer" aria-label="ปิด">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="space-y-3 overflow-y-auto px-5 py-4">
            {ordered.map((sec) => (
              <section
                key={sec.id}
                className={`rounded-2xl p-4 ${sec.active ? 'bg-indigo-50/70 ring-1 ring-indigo-100' : 'bg-slate-50'}`}
              >
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
                  <span>{sec.icon}</span> {sec.title}
                  {sec.active && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">กำลังดู</span>}
                </h3>
                <ul className="mt-2 space-y-1.5">
                  {sec.items.map((it) => (
                    <li key={it} className="flex gap-2 text-[13px] leading-relaxed text-slate-600">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-300" />
                      {it}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <div className="border-t border-slate-100 px-5 py-3.5">
            <button
              onClick={onClose}
              className="w-full rounded-2xl bg-indigo-600 py-2.5 text-sm font-extrabold text-white hover:bg-indigo-700 cursor-pointer"
            >
              เข้าใจแล้ว
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
