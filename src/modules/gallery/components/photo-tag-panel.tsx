'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert, Hand, Loader2, Search, Tag, X } from 'lucide-react';
import { Badge, IconTile, buttonClass, cx, inputClass } from '@/components/ui/primitives';

/**
 * แท็กคนในรูป — อยู่ใต้รูปในหน้าต่างดูรูปใหญ่ของคลังภาพเก่า (พื้นเข้มทั้งสองโหมด = ข้อยกเว้นสื่อ)
 * ข้อความที่วางบนแถบเข้มโดยตรงเป็นขาว ≥70% (คอนทราสต์ ≥4.5:1) · ชิป/ปุ่ม/ช่องค้นหาใช้ชิ้นส่วนระบบดีไซน์
 * ซึ่งมีพื้นของตัวเอง (Badge / buttonClass / inputClass) จึงอ่านได้ทั้งสองโหมด
 * แท็กตัวเองขึ้นทันที แท็กเพื่อนต้องรอเจ้าตัวยอมรับ (ดู nas-tag.service)
 */

interface PhotoTag {
  id: number;
  userId: number;
  name: string;
  status: 'pending' | 'accepted';
  canRemove: boolean;
}

interface MemberResult {
  id: number;
  name: string;
  nickname: string | null;
  generation: string | null;
}

export function PhotoTagPanel({ path, currentUserId }: { path: string; currentUserId: number }) {
  const [tags, setTags] = useState<PhotoTag[]>([]);
  const [canTag, setCanTag] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MemberResult[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/gallery/photo-tags?path=${encodeURIComponent(path)}`);
      const data = await res.json();
      if (res.ok) {
        setTags(data.tags || []);
        setCanTag(Boolean(data.canTag));
      }
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    load();
  }, [load]);

  // ค้นหาเพื่อนแบบหน่วงเวลา ไม่ยิง API ทุกตัวอักษร
  useEffect(() => {
    if (!searching || query.trim().length < 1) return;
    // พิมพ์ต่อ/ปิดช่องค้นหา → ยกเลิกคำขอเก่าที่ยังไม่กลับ ผลเก่าจะได้ไม่ทับผลของคำค้นล่าสุด
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/gallery/photo-tags/members?q=${encodeURIComponent(query.trim())}`, {
          signal: controller.signal,
        });
        const data = await res.json().catch(() => []);
        setResults(Array.isArray(data) ? data : []);
      } catch {
        // ถูกยกเลิก (AbortError) หรือเน็ตหลุด — คงผลเดิมไว้
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, searching]);

  async function addTag(userId?: number) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/gallery/photo-tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path, userId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'แท็กไม่สำเร็จ');
      setMessage({
        type: 'success',
        text: data.status === 'pending' ? 'ส่งแท็กแล้ว รอเพื่อนกดยืนยันก่อนจึงจะแสดง' : 'แท็กตัวเองแล้ว รูปนี้อยู่ในอัลบั้มของคุณ',
      });
      setSearching(false);
      setQuery('');
      setResults([]);
      await load();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function removeTag(tag: PhotoTag) {
    setBusy(true);
    try {
      const res = await fetch(`/api/gallery/photo-tags?id=${tag.id}`, { method: 'DELETE' });
      if (res.ok) await load();
    } finally {
      setBusy(false);
    }
  }

  const iAmTagged = tags.some((t) => t.userId === currentUserId);

  return (
    <div className="mt-4 rounded-card bg-white/10 p-3 text-white sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <IconTile icon={Tag} tone="pink" size="sm" className="h-7! w-7! rounded-lg!" />
        <span className="text-sm font-semibold text-white/90">คนในรูป:</span>
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin text-white/70" aria-hidden />
        ) : tags.length === 0 ? (
          <span className="text-sm text-white/70">ยังไม่มีใครถูกแท็ก</span>
        ) : (
          tags.map((t) => (
            // ยืนยันแล้ว = ชิปปกติ · รอยืนยัน = ชิปเหลือง + คำว่า "(รอยืนยัน)" (ไม่ใช้สีอย่างเดียว)
            <Badge
              key={t.id}
              tone={t.status === 'accepted' ? 'neutral' : 'warning'}
              className="min-h-7 font-semibold"
            >
              {t.name}
              {t.status === 'pending' && <span className="font-normal">(รอยืนยัน)</span>}
              {t.canRemove && (
                <button
                  type="button"
                  onClick={() => removeTag(t)}
                  disabled={busy}
                  title="ลบแท็ก"
                  aria-label="ลบแท็ก"
                  className="-mr-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full opacity-80 transition-[background-color,opacity] hover:bg-fg/10 hover:opacity-100 disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </Badge>
          ))
        )}
      </div>

      {canTag && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {!iAmTagged && (
            <button
              type="button"
              disabled={busy}
              onClick={() => addTag()}
              className={buttonClass('primary', 'sm')}
            >
              <Hand className="h-4 w-4" aria-hidden /> นี่คือฉัน
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => setSearching((v) => !v)}
            aria-expanded={searching}
            className={buttonClass('secondary', 'sm')}
          >
            <Tag className="h-4 w-4" aria-hidden /> แท็กเพื่อน
          </button>
          <span className="text-xs text-white/80">เพื่อนกดยอมรับ รับ +5 แต้ม</span>
        </div>
      )}

      {searching && (
        <div className="mt-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="พิมพ์ชื่อ ชื่อเล่น หรือรหัสนักศึกษาของเพื่อน"
              aria-label="ค้นหาเพื่อนที่จะแท็ก"
              className={cx(inputClass, 'pl-9')}
            />
          </div>
          {query.trim() && (
            <ul className="mt-2 max-h-48 overflow-y-auto overscroll-contain rounded-control border border-line bg-surface p-1 text-fg shadow-pop">
              {results.filter((r) => r.id !== currentUserId).length === 0 ? (
                <li className="flex items-center gap-2 px-3 py-2.5 text-sm text-fg-muted">
                  <Search className="h-4 w-4 shrink-0" aria-hidden /> ไม่พบสมาชิก
                </li>
              ) : (
                results
                  .filter((r) => r.id !== currentUserId)
                  .map((r) => {
                    const already = tags.some((t) => t.userId === r.id);
                    return (
                      <li key={r.id}>
                        <button
                          type="button"
                          disabled={busy || already}
                          onClick={() => addTag(r.id)}
                          className="flex min-h-10 w-full items-center justify-between gap-2 rounded-control px-3 py-2 text-left text-sm transition-colors enabled:hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span className="min-w-0 font-medium">
                            {r.name}
                            {r.nickname ? ` (${r.nickname})` : ''}
                          </span>
                          <span className="shrink-0 text-xs text-fg-muted">{already ? 'แท็กแล้ว' : r.generation ?? ''}</span>
                        </button>
                      </li>
                    );
                  })
              )}
            </ul>
          )}
        </div>
      )}

      {/* ผลลัพธ์: ขาวบนพื้นเข้ม + ไอคอนบอกสำเร็จ/ผิดพลาด (ไม่ใช้สีอย่างเดียว) */}
      {message && (
        <p className="mt-2 flex items-start gap-1.5 text-sm text-white">
          {message.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          ) : (
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          )}
          <span>{message.text}</span>
        </p>
      )}
    </div>
  );
}
