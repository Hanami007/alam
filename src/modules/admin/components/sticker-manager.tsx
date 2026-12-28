'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Eye, EyeOff, ImagePlus, Loader2, Plus, Smile, Trash2 } from 'lucide-react';
import { Button, IconTile, buttonClass, cardClass, cx, inputClass } from '@/components/ui/primitives';
import { StickerFace } from '@/modules/shop/components/shop-parts';
import { SelectMenu } from '@/components/ui/select-menu';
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
const RARITY_THAI: Record<StickerRarity, string> = { common: 'ธรรมดา', rare: 'หายาก', legendary: 'ตำนาน' };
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
    // การ์ดบน = หัวข้อ + ฟอร์มเพิ่ม · ด้านล่าง = สติกเกอร์แต่ละตัวเป็นการ์ดของตัวเอง (ไม่ซ้อนกล่องในการ์ด)
    <div className="space-y-5">
      <section className={cx(cardClass, 'space-y-5 p-4 sm:p-5')}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-[1_1_16rem] items-start gap-3">
            <IconTile icon={Smile} tone="pink" size="md" />
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-lg font-bold text-fg">สติกเกอร์ในตู้สุ่ม</h2>
              <p className="text-sm text-fg-muted">สมาชิกสุ่มได้ที่เมนูละลายแต้ม (5 แต้มต่อครั้ง) · โอกาส R 70% · SR 25% · SSR 5%</p>
            </div>
          </div>
          <div className="flex gap-1.5">
            {/* สีตามระดับสติกเกอร์ = ข้อมูล (RARITY_STYLE ใช้ร่วมกับหน้าร้าน) */}
            {activeByRarity.map(({ r, n }) => (
              <span key={r} className={`rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums ${RARITY_STYLE[r].badge}`}>
                {RARITY_STYLE[r].label} {n}
              </span>
            ))}
          </div>
        </div>

        <p className="flex items-start gap-2 rounded-control bg-warning-soft px-3 py-2.5 text-sm text-warning-fg">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>รูปหน้าอาจารย์ต้องได้รับอนุญาตจากอาจารย์ท่านนั้นก่อนอัปโหลด · แนะนำ PNG พื้นโปร่งใส ระบบย่อเป็น 512×512 ให้อัตโนมัติ</span>
        </p>

        {/* เพิ่มสติกเกอร์ — แยกด้วยเส้น ไม่ใส่กล่องซ้อน */}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 border-t border-line pt-5 sm:grid-cols-[auto_minmax(0,1fr)]">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-control bg-surface text-fg-muted transition-colors hover:border-primary hover:text-link"
            aria-label="เลือกรูปสติกเกอร์"
          >
            {form.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form.image} alt="ตัวอย่าง" className="h-full w-full object-contain" />
            ) : form.emoji ? (
              <span className="text-5xl">{form.emoji}</span>
            ) : (
              <ImagePlus className="h-7 w-7" aria-hidden />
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
          <div className="space-y-3">
            <div className="flex flex-wrap gap-3">
              <label className="block min-w-48 flex-1 space-y-1.5">
                <span className="block text-sm font-medium text-fg">ชื่อสติกเกอร์</span>
                <input
                  value={form.name}
                  maxLength={50}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="เช่น อ.สมชาย ยิ้มรับปริญญา"
                  className={inputClass}
                />
              </label>
              <label className="block w-40 space-y-1.5">
                <span className="block text-sm font-medium text-fg">อีโมจิ (ถ้าไม่มีรูป)</span>
                <input
                  value={form.emoji}
                  maxLength={4}
                  onChange={(e) => setForm((f) => ({ ...f, emoji: e.target.value }))}
                  className={inputClass}
                />
              </label>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-fg">ระดับ</p>
                <div className="flex gap-2">
                  {RARITIES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={form.rarity === r}
                      onClick={() => setForm((f) => ({ ...f, rarity: r }))}
                      className={cx(
                        'min-h-10 min-w-12 cursor-pointer rounded-full border px-4 text-sm font-medium transition-[background-color,color,box-shadow]',
                        form.rarity === r
                          ? 'border-transparent bg-brand text-on-primary shadow-glow-sm'
                          : 'border-control bg-surface text-fg-muted hover:bg-surface-2 hover:text-fg',
                      )}
                    >
                      {RARITY_STYLE[r].label}
                    </button>
                  ))}
                </div>
              </div>
              <Button
                onClick={handleCreate}
                disabled={saving || !form.name.trim() || (!form.image && !form.emoji.trim())}
                className="ml-auto"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} เพิ่มเข้าตู้
              </Button>
            </div>
          </div>
        </div>
      </section>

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
            <div key={i} className="h-40 animate-pulse rounded-card bg-line" />
          ))}
        </div>
      ) : stickers.length === 0 ? (
        <p className={cx(cardClass, 'py-8 text-center text-sm text-fg-muted')}>ยังไม่มีสติกเกอร์ในตู้</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {stickers.map((s) => (
            <div key={s.id} className={cx(cardClass, 'flex flex-col items-center gap-2 p-3 text-center')}>
              <button
                type="button"
                onClick={() => {
                  setReplaceTarget(s.id);
                  replaceRef.current?.click();
                }}
                title="เปลี่ยนรูป"
                aria-label={`เปลี่ยนรูป ${s.name}`}
                className={`rounded-2xl p-1 transition-colors hover:bg-surface-2 ${s.isActive ? '' : 'opacity-50'}`}
              >
                <StickerFace sticker={s} size={64} />
              </button>
              <p className="line-clamp-2 w-full break-words text-sm font-medium text-fg">{s.name}</p>
              {/* ปิดการสุ่ม: บอกด้วยคำ ไม่ใช่แค่ทำให้จาง */}
              {!s.isActive && (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-fg-muted">
                  <EyeOff className="h-3 w-3" aria-hidden />
                  ปิดการสุ่มแล้ว
                </span>
              )}
              <SelectMenu
                value={s.rarity}
                disabled={busyId === s.id}
                onChange={(v) => update(s.id, { rarity: v }, 'เปลี่ยนระดับแล้ว')}
                aria-label={`ระดับของ ${s.name}`}
                className="shrink-0"
                menuMinWidth={140}
                triggerClassName={`w-auto! min-h-8 gap-1.5! rounded-full border-0 px-3 text-sm font-medium disabled:opacity-50 [&>svg]:text-current ${RARITY_STYLE[s.rarity].badge}`}
                options={RARITIES.map((r) => ({ value: r, label: `${RARITY_STYLE[r].label} · ${RARITY_THAI[r]}` }))}
              />
              <p className="text-xs text-fg-muted tabular-nums">
                สุ่มออก {s.drawCount} ครั้ง · มี {s.ownerCount} คน
              </p>
              <div className="flex flex-wrap justify-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-9"
                  disabled={busyId === s.id}
                  onClick={() => update(s.id, { isActive: !s.isActive }, s.isActive ? 'ปิดการสุ่มแล้ว (ของในคลังสมาชิกยังใช้ได้)' : 'เปิดให้สุ่มแล้ว')}
                >
                  {s.isActive ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                  {s.isActive ? 'ปิดการสุ่ม' : 'เปิดให้สุ่ม'}
                </Button>
                {s.drawCount === 0 && (
                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => handleDelete(s)}
                    className={buttonClass('danger', 'sm', 'h-9 w-9 px-0!')}
                    aria-label={`ลบ ${s.name}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
