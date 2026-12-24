'use client';

import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, ImagePlus, Loader2, Plus, Trash2 } from 'lucide-react';
import { StickerFace } from '@/modules/shop/components/shop-parts';
import { RARITY_STYLE, type StickerRarity } from '@/modules/shop/types';
import { useAdminFeedback } from './admin-feedback';

interface AdminSticker {
  id: number;
  name: string;
  imageUrl: string | null;
  emoji: string | null;
  rarity: StickerRarity;
  isActive: boolean;
  drawCount: number;
  ownerCount: number;
}

const RARITIES: StickerRarity[] = ['common', 'rare', 'legendary'];
const MAX_FILE_BYTES = 2 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function send(method: string, body: unknown) {
  const res = await fetch('/api/admin/stickers', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) throw new Error(data?.error || 'ทำรายการไม่สำเร็จ');
  return data;
}

/**
 * สติกเกอร์ในตู้สุ่มของเมนูละลายแต้ม — อัปโหลดรูป (แนะนำ PNG พื้นโปร่งใส) ตั้งชื่อ ตั้งระดับ เปิด/ปิดการสุ่ม
 * รูปหน้าอาจารย์ต้องได้รับอนุญาตจากเจ้าตัวก่อนอัปโหลด
 */
export function StickerManager() {
  const { notify, confirm } = useAdminFeedback();
  const [stickers, setStickers] = useState<AdminSticker[] | null>(null);
  const [form, setForm] = useState<{ name: string; rarity: StickerRarity; image: string | null; emoji: string }>({
    name: '',
    rarity: 'common',
    image: null,
    emoji: '',
  });
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const [replaceTarget, setReplaceTarget] = useState<number | null>(null);

  async function reload() {
    const res = await fetch('/api/admin/stickers');
    const data = await res.json().catch(() => null);
    if (res.ok && Array.isArray(data?.stickers)) setStickers(data.stickers);
    else notify(data?.error || 'โหลดรายการสติกเกอร์ไม่สำเร็จ', 'error');
  }

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/stickers')
      .then((r) => r.json())
      .then((d) => alive && setStickers(Array.isArray(d?.stickers) ? d.stickers : []))
      .catch(() => alive && setStickers([]));
    return () => {
      alive = false;
    };
  }, []);

  async function pickFile(file: File | undefined): Promise<string | null> {
    if (!file) return null;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      notify('รองรับเฉพาะ PNG, JPG หรือ WebP', 'error');
      return null;
    }
    if (file.size > MAX_FILE_BYTES) {
      notify('รูปต้องไม่เกิน 2MB', 'error');
      return null;
    }
    return readFileAsDataUrl(file);
  }

  async function handleCreate() {
    setSaving(true);
    try {
      await send('POST', { name: form.name, rarity: form.rarity, image: form.image ?? undefined, emoji: form.emoji || undefined });
      notify(`เพิ่มสติกเกอร์ "${form.name}" แล้ว`, 'success');
      setForm({ name: '', rarity: form.rarity, image: null, emoji: '' });
      await reload();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function update(id: number, body: Record<string, unknown>, message: string) {
    setBusyId(id);
    try {
      await send('PATCH', { id, ...body });
      notify(message, 'success');
      await reload();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(s: AdminSticker) {
    const ok = await confirm({ title: `ลบสติกเกอร์ "${s.name}"?`, message: 'ลบถาวร ใช้ได้เฉพาะสติกเกอร์ที่ยังไม่มีใครสุ่มได้', confirmLabel: 'ลบ', danger: true });
    if (!ok) return;
    setBusyId(s.id);
    try {
      await send('DELETE', { id: s.id });
      notify('ลบสติกเกอร์แล้ว', 'success');
      await reload();
    } catch (err) {
      notify((err as Error).message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  const activeByRarity = RARITIES.map((r) => ({ r, n: (stickers ?? []).filter((s) => s.isActive && s.rarity === r).length }));

  return (
    <section className="space-y-5 rounded-[28px] border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">สติกเกอร์ในตู้สุ่ม</h2>
          <p className="text-xs text-slate-500">สมาชิกสุ่มได้ที่เมนูละลายแต้ม (5 แต้มต่อครั้ง) · โอกาส R 70% · SR 25% · SSR 5%</p>
        </div>
        <div className="flex gap-1.5">
          {activeByRarity.map(({ r, n }) => (
            <span key={r} className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${RARITY_STYLE[r].badge}`}>
              {RARITY_STYLE[r].label} {n}
            </span>
          ))}
        </div>
      </div>

      <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
        รูปหน้าอาจารย์ต้องได้รับอนุญาตจากอาจารย์ท่านนั้นก่อนอัปโหลด · แนะนำ PNG พื้นโปร่งใส ระบบย่อเป็น 512×512 ให้อัตโนมัติ
      </p>

      {/* เพิ่มสติกเกอร์ */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-2xl bg-slate-50/80 p-4 sm:grid-cols-[auto_minmax(0,1fr)]">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-white text-slate-400 hover:border-indigo-300 hover:text-indigo-500 cursor-pointer"
          aria-label="เลือกรูปสติกเกอร์"
        >
          {form.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={form.image} alt="ตัวอย่าง" className="h-full w-full object-contain" />
          ) : form.emoji ? (
            <span className="text-5xl">{form.emoji}</span>
          ) : (
            <ImagePlus className="h-7 w-7" />
          )}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={async (e) => {
            const dataUrl = await pickFile(e.target.files?.[0]);
            if (dataUrl) setForm((f) => ({ ...f, image: dataUrl }));
            e.target.value = '';
          }}
        />
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-2">
            <input
              value={form.name}
              maxLength={50}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="ชื่อสติกเกอร์ เช่น อ.สมชาย ยิ้มรับปริญญา"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
            <input
              value={form.emoji}
              maxLength={4}
              onChange={(e) => setForm((f) => ({ ...f, emoji: e.target.value }))}
              placeholder="อีโมจิ (ถ้าไม่มีรูป)"
              className="w-36 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-300 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {RARITIES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setForm((f) => ({ ...f, rarity: r }))}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 cursor-pointer ${
                  form.rarity === r ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-600 ring-slate-200'
                }`}
              >
                {RARITY_STYLE[r].label}
              </button>
            ))}
            <button
              type="button"
              onClick={handleCreate}
              disabled={saving || !form.name.trim() || (!form.image && !form.emoji.trim())}
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} เพิ่มเข้าตู้
            </button>
          </div>
        </div>
      </div>

      {/* รายการ */}
      <input
        ref={replaceRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={async (e) => {
          const dataUrl = await pickFile(e.target.files?.[0]);
          e.target.value = '';
          if (dataUrl && replaceTarget) await update(replaceTarget, { image: dataUrl }, 'เปลี่ยนรูปแล้ว');
          setReplaceTarget(null);
        }}
      />
      {stickers === null ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : stickers.length === 0 ? (
        <p className="rounded-2xl bg-slate-50 py-8 text-center text-xs text-slate-400">ยังไม่มีสติกเกอร์ในตู้</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {stickers.map((s) => (
            <div
              key={s.id}
              className={`flex flex-col items-center gap-2 rounded-2xl border p-3 text-center ${s.isActive ? RARITY_STYLE[s.rarity].frame : 'border-slate-200 bg-slate-50 opacity-60'}`}
            >
              <button
                type="button"
                onClick={() => {
                  setReplaceTarget(s.id);
                  replaceRef.current?.click();
                }}
                title="เปลี่ยนรูป"
                className="rounded-xl p-1 hover:bg-white/70 cursor-pointer"
              >
                <StickerFace sticker={s} size={64} />
              </button>
              <p className="w-full truncate text-xs font-bold text-slate-800">{s.name}</p>
              <select
                value={s.rarity}
                disabled={busyId === s.id}
                onChange={(e) => update(s.id, { rarity: e.target.value }, 'เปลี่ยนระดับแล้ว')}
                className={`rounded-full border-0 px-2 py-0.5 text-[11px] font-bold ${RARITY_STYLE[s.rarity].badge}`}
              >
                {RARITIES.map((r) => (
                  <option key={r} value={r}>
                    {RARITY_STYLE[r].label}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-400">
                สุ่มออก {s.drawCount} ครั้ง · มี {s.ownerCount} คน
              </p>
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled={busyId === s.id}
                  onClick={() => update(s.id, { isActive: !s.isActive }, s.isActive ? 'ปิดการสุ่มแล้ว (ของในคลังสมาชิกยังใช้ได้)' : 'เปิดให้สุ่มแล้ว')}
                  className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  {s.isActive ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {s.isActive ? 'ปิดการสุ่ม' : 'เปิดให้สุ่ม'}
                </button>
                {s.drawCount === 0 && (
                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => handleDelete(s)}
                    className="rounded-full bg-white p-1 text-slate-400 ring-1 ring-slate-200 hover:text-rose-500 cursor-pointer"
                    aria-label={`ลบ ${s.name}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
