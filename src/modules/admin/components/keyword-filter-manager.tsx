'use client';

import { useState, useEffect, useRef } from 'react';
import { Plus, Trash2, Search, ShieldBan, Loader2, AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { api } from '@/lib/api-client';
import { Badge, Button, IconTile, cardClass, cx, inputClass } from '@/components/ui/primitives';

interface BannedKeyword {
  id: number;
  keyword: string;
  added_by_name: string | null;
  created_at: string;
}

export function KeywordFilterManager() {
  const [keywords, setKeywords] = useState<BannedKeyword[]>([]);
  const [loading, setLoading] = useState(true);
  const [inputValue, setInputValue] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  async function loadKeywords() {
    try {
      const res = await api.admin.getKeywords();
      setKeywords(res.keywords || []);
    } catch (err) {
      console.error('Failed to load keywords', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadKeywords();
  }, []);

  async function handleAdd() {
    const kw = inputValue.trim();
    if (!kw) return;
    setError('');
    setSuccess('');
    setAdding(true);
    try {
      await api.admin.addKeyword(kw);
      setInputValue('');
      setSuccess(`เพิ่มคำ "${kw}" สำเร็จ`);
      await loadKeywords();
      inputRef.current?.focus();
    } catch (err: any) {
      setError(err.message || 'เกิดข้อผิดพลาด');
    } finally {
      setAdding(false);
      setTimeout(() => setSuccess(''), 3000);
    }
  }

  async function handleRemove(id: number, kw: string) {
    setRemovingId(id);
    try {
      await api.admin.removeKeyword(id);
      setKeywords((prev) => prev.filter((k) => k.id !== id));
      setSuccess(`ลบคำ "${kw}" สำเร็จ`);
      setTimeout(() => setSuccess(''), 2500);
    } catch (err: any) {
      setError(err.message || 'ไม่สามารถลบได้');
    } finally {
      setRemovingId(null);
    }
  }

  const filtered = searchQuery
    ? keywords.filter((k) => k.keyword.includes(searchQuery.toLowerCase()))
    : keywords;

  return (
    <section className={cx(cardClass, 'space-y-5 p-4 sm:p-5')}>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_16rem] items-start gap-3">
          <IconTile icon={ShieldBan} tone="rose" size="md" />
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-lg font-bold text-fg">ตัวกรองคำไม่เหมาะสม</h2>
            <p className="text-sm text-fg-muted">
              คำที่อยู่ในรายการนี้จะถูกบล็อกอัตโนมัติเมื่อผู้ใช้พยายามสร้างโพสต์หรือโพล
            </p>
          </div>
        </div>
        <Badge tone="primary" className="shrink-0 px-3 py-1 text-sm tabular-nums">
          {keywords.length} คำ
        </Badge>
      </div>

      {/* Add keyword input */}
      <div className="space-y-2">
        <label htmlFor="keyword-filter-new" className="block text-sm font-medium text-fg">
          เพิ่มคำต้องห้ามใหม่
        </label>
        <div className="flex gap-2">
          <input
            id="keyword-filter-new"
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              setError('');
            }}
            onKeyDown={(e) => e.key === 'Enter' && !adding && handleAdd()}
            placeholder="พิมพ์คำที่ต้องการบล็อก แล้วกด Enter หรือปุ่ม +"
            className={`${inputClass} min-w-0 flex-1`}
            disabled={adding}
          />
          <Button onClick={handleAdd} disabled={adding || !inputValue.trim()} className="shrink-0">
            {adding ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Plus className="h-4 w-4" aria-hidden />
            )}
            เพิ่ม
          </Button>
        </div>

        {/* Error / success feedback */}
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
      </div>

      {/* Search */}
      {keywords.length > 5 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted" aria-hidden />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาคำในรายการ..."
            aria-label="ค้นหาคำในรายการ"
            className={`${inputClass} pl-9`}
          />
        </div>
      )}

      {/* Keywords list */}
      <div className="space-y-2">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-fg-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            <span className="text-sm">กำลังโหลด...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-8 text-center">
            <ShieldBan className="mx-auto mb-2 h-8 w-8 text-fg-muted" aria-hidden />
            <p className="text-sm text-fg-muted">
              {searchQuery ? 'ไม่พบคำที่ค้นหา' : 'ยังไม่มีคำต้องห้ามในรายการ'}
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {filtered.map((kw) => (
              <div
                key={kw.id}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 py-0.5 pl-3.5 pr-0.5 text-sm font-medium text-fg"
              >
                <span>{kw.keyword}</span>
                <button
                  type="button"
                  onClick={() => handleRemove(kw.id, kw.keyword)}
                  disabled={removingId === kw.id}
                  title="ลบคำนี้"
                  aria-label={`ลบคำ ${kw.keyword}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-danger-fg transition-colors hover:bg-danger hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {removingId === kw.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <Trash2 className="h-4 w-4" aria-hidden />
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer note */}
      <p className="flex items-start gap-2 border-t border-line pt-4 text-xs leading-relaxed text-fg-muted">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>
          การตรวจสอบจะทำแบบ case-insensitive และตรวจทั้งหัวข้อ เนื้อหา คำถามโพล และตัวเลือกโพล
          โพสต์ที่ผ่านการตรวจจะถูกเผยแพร่ทันทีโดยไม่ต้องรออนุมัติ
        </span>
      </p>
    </section>
  );
}
