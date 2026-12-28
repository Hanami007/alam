'use client';

import { useState, useEffect } from 'react';
import { Plus, Trash2, Loader2, AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import { api } from '@/lib/api-client';
import { Button, IconTile, cardClass, cx, inputClass } from '@/components/ui/primitives';

interface WallFortune {
  id: number;
  message: string;
}

export function WallWidgetManager() {
  const [loading, setLoading] = useState(true);
  const [fortunes, setFortunes] = useState<WallFortune[]>([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [fortuneMessage, setFortuneMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.admin.getWallWidgets();
        if (cancelled) return;
        setFortunes(res.fortunes || []);
      } catch (err) {
        if (!cancelled) console.error('[WallWidgetManager] load error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function flashSuccess(msg: string) {
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 2500);
  }

  async function handleAddFortune() {
    const message = fortuneMessage.trim();
    if (!message) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await api.admin.addWallFortune(message);
      setFortunes((prev) => [res.data, ...prev]);
      setFortuneMessage('');
      flashSuccess('เพิ่มข้อความเซียมซีสำเร็จ');
    } catch (err: any) {
      setError(err.message || 'เกิดข้อผิดพลาด');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemove(id: number) {
    setRemovingId(id);
    setError('');
    try {
      await api.admin.removeWallFortune(id);
      setFortunes((prev) => prev.filter((f) => f.id !== id));
      flashSuccess('ลบรายการสำเร็จ');
    } catch (err: any) {
      setError(err.message || 'ไม่สามารถลบได้');
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <section className={cx(cardClass, 'space-y-5 p-4 sm:p-5')}>
      <div className="flex items-start gap-3">
        {/* โทนชมพูเดียวกับวิดเจ็ตเซียมซีหน้าฟีด */}
        <IconTile icon={Sparkles} tone="pink" size="md" />
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-lg font-bold text-fg">จัดการข้อความเซียมซีศิษย์เก่า</h2>
          <p className="text-sm text-fg-muted">
            จัดการข้อความที่สุ่มแสดงในวิดเจ็ต &ldquo;เซียมซีศิษย์เก่าประจำวัน&rdquo; หน้าฟีด — ส่วนวิดเจ็ต
            &ldquo;สุขสันต์วันเกิด&rdquo; ดึงจากวันเกิดจริงของสมาชิก และ &ldquo;อันดับกิจกรรม&rdquo; ดึงจาก Top 3
            ศิษย์เก่าดีเด่น (Hall of Fame) จริง จึงไม่ต้องจัดการที่นี่
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger-fg">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0">{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 rounded-control bg-success-soft px-3 py-2.5 text-sm text-success-fg">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0">{success}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-fg-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          <span className="text-sm">กำลังโหลด...</span>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="wall-fortune-new" className="block text-sm font-medium text-fg">
              เพิ่มข้อความเซียมซีใหม่
            </label>
            <div className="flex gap-2">
              <input
                id="wall-fortune-new"
                type="text"
                value={fortuneMessage}
                onChange={(e) => setFortuneMessage(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !submitting && handleAddFortune()}
                placeholder="พิมพ์ข้อความเซียมซีใหม่ เช่น สัปดาห์นี้จะมีข่าวดี..."
                className={`${inputClass} min-w-0 flex-1`}
                disabled={submitting}
              />
              <Button onClick={handleAddFortune} disabled={submitting || !fortuneMessage.trim()} className="shrink-0">
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
                เพิ่ม
              </Button>
            </div>
          </div>

          {fortunes.length === 0 ? (
            <p className="py-8 text-center text-sm text-fg-muted">
              ยังไม่มีข้อความเซียมซี
            </p>
          ) : (
            // รายการเต็มความกว้างการ์ด (ชดเชย padding) — แถวแยกด้วยเส้น ไม่ใช่กล่องซ้อนในการ์ด
            <ul className="-mx-4 divide-y divide-line border-t border-line sm:-mx-5">
              {fortunes.map((f) => (
                <li
                  key={f.id}
                  className="flex items-center justify-between gap-3 px-4 py-2 transition-colors hover:bg-surface-2 sm:px-5"
                >
                  <p className="min-w-0 break-words text-sm text-fg">{f.message}</p>
                  <button
                    type="button"
                    onClick={() => handleRemove(f.id)}
                    disabled={removingId === f.id}
                    aria-label="ลบข้อความเซียมซีนี้"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-danger-fg transition-colors hover:bg-danger hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {removingId === f.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
