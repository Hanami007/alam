'use client';

import { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, EyeOff, Eye, Flag, Loader2, RefreshCw, Trash2, XCircle, MessageSquare, FileText, Image as ImageIcon } from 'lucide-react';
import { Badge, Button, IconTile, Input, cardClass, cx } from '@/components/ui/primitives';
import { sizedSrc } from '@/lib/image-src';

interface ReportReasonEntry {
  reason: string;
  detail: string | null;
  reporterName: string;
  createdAt: string;
}

interface ReportQueueItem {
  targetType: 'post' | 'poll' | 'comment' | 'album_photo';
  targetId: number;
  postId: number | null;
  preview: string;
  imageUrl: string | null;
  authorName: string | null;
  isHidden: boolean;
  reportCount: number;
  reasons: ReportReasonEntry[];
  firstReportedAt: string;
  status: string;
}

const REASON_LABELS: Record<string, string> = {
  inappropriate: 'ถ้อยคำไม่เหมาะสม',
  spam: 'สแปม / โฆษณา',
  harassment: 'กลั่นแกล้ง / คุกคาม',
  misinformation: 'ข้อมูลเท็จ',
  other: 'อื่นๆ',
};

const STATUS_LABELS: Record<string, string> = {
  hidden: 'ซ่อนแล้ว',
  deleted: 'ลบแล้ว',
  dismissed: 'ยกเลิกรายงาน',
};

type Action = 'hide' | 'unhide' | 'delete' | 'dismiss';

async function fetchReportQueue(view: 'pending' | 'resolved') {
  const res = await fetch(`/api/admin/reports?status=${view}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'โหลดรายงานไม่สำเร็จ');
  return data as { items: ReportQueueItem[]; pendingCount: number };
}

/** คิวรายงานเนื้อหา — แอดมินซ่อน / ลบ / ยกเลิกรายงาน เนื้อหาที่ผู้ใช้รายงานว่าหลุดตัวกรองคำ */
export function ContentReportQueue({ onCountChange }: { onCountChange?: (count: number) => void }) {
  const [view, setView] = useState<'pending' | 'resolved'>('pending');
  const [items, setItems] = useState<ReportQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  // เพิ่มคำต้องห้ามจากรายงาน — ไม่ต้องไปหน้าตั้งค่าคำต้องห้ามแยก
  const [keywordFor, setKeywordFor] = useState<string | null>(null);
  const [keywordDraft, setKeywordDraft] = useState('');
  const [keywordNotice, setKeywordNotice] = useState<{ key: string; text: string; ok: boolean } | null>(null);

  // setState ทั้งหมดอยู่ใน callback ของ promise — เรียกจาก effect ได้โดยไม่ render ซ้อน
  const load = useCallback(
    () =>
      fetchReportQueue(view)
        .then((data) => {
          setItems(data.items || []);
          setError(null);
          onCountChange?.(data.pendingCount ?? 0);
        })
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoading(false)),
    [view, onCountChange]
  );

  useEffect(() => {
    load();
  }, [load]);

  function reload(nextView = view) {
    setLoading(true);
    if (nextView !== view) setView(nextView);
    else load();
  }

  async function act(item: ReportQueueItem, action: Action) {
    const key = `${item.targetType}-${item.targetId}`;
    // ลบถาวรต้องกดยืนยันซ้ำ (ซ่อนย้อนคืนได้ จึงกดครั้งเดียว)
    if (action === 'delete' && confirmDeleteKey !== key) {
      setConfirmDeleteKey(key);
      return;
    }
    setConfirmDeleteKey(null);
    setBusyKey(key);
    try {
      const res = await fetch('/api/admin/reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType: item.targetType, targetId: item.targetId, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'ดำเนินการไม่สำเร็จ');
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyKey(null);
    }
  }

  function openKeywordForm(key: string) {
    // ถ้าแอดมินลากคลุมคำในตัวอย่างข้อความไว้ ใส่คำนั้นให้เลย
    const selected = typeof window !== 'undefined' ? window.getSelection()?.toString().trim() ?? '' : '';
    setKeywordFor(key);
    setKeywordDraft(selected.slice(0, 50));
    setKeywordNotice(null);
  }

  async function addKeyword(key: string) {
    const keyword = keywordDraft.trim();
    if (!keyword) return;
    setBusyKey(key);
    try {
      const res = await fetch('/api/admin/keywords', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'เพิ่มคำต้องห้ามไม่สำเร็จ');
      setKeywordFor(null);
      setKeywordNotice({ key, ok: true, text: `เพิ่ม "${keyword}" เป็นคำต้องห้ามแล้ว — โพสต์/ความคิดเห็นใหม่ที่มีคำนี้จะถูกบล็อก` });
    } catch (err: any) {
      setKeywordNotice({ key, ok: false, text: err.message });
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section className={cx(cardClass, 'space-y-4 p-4 sm:p-5')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_16rem] items-start gap-3">
          <IconTile icon={Flag} tone="rose" size="md" />
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-lg font-bold text-fg">คิวรายงานเนื้อหาไม่เหมาะสม</h2>
            <p className="text-sm text-fg-muted">
              เนื้อหาที่หลุดตัวกรองคำแล้วถูกสมาชิกกดรายงาน — ซ่อน (ย้อนคืนได้) หรือลบถาวร
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* สลับมุมมองแบบแคปซูล: อันที่เลือก = ไล่สีแบรนด์ */}
          <div className="inline-flex gap-1 rounded-full border border-line bg-surface p-1">
            {(['pending', 'resolved'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => reload(v)}
                aria-pressed={view === v}
                className={cx(
                  'min-h-8 cursor-pointer rounded-full px-3.5 text-sm font-medium transition-[background-color,color,box-shadow]',
                  view === v ? 'bg-brand text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
                )}
              >
                {v === 'pending' ? 'รอตรวจสอบ' : 'ดำเนินการแล้ว'}
              </button>
            ))}
          </div>
          <Button variant="secondary" onClick={() => reload()}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden /> รีเฟรช
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger-fg">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0">{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10 text-fg-muted">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-fg-muted">
          {view === 'pending' && <IconTile icon={CheckCircle2} tone="emerald" size="lg" />}
          {view === 'pending' ? 'ไม่มีรายงานที่รอตรวจสอบ' : 'ยังไม่มีประวัติการดำเนินการ'}
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((item) => {
            const key = `${item.targetType}-${item.targetId}`;
            const busy = busyKey === key;
            const TypeIcon = { post: FileText, poll: FileText, comment: MessageSquare, album_photo: ImageIcon }[item.targetType];
            // รูปในอัลบั้ม: ไม่ได้อยู่ในฟีด และข้อความตัวอย่างระบบสร้างเอง (ไม่ใช่คำที่ผู้ใช้พิมพ์) — ไม่มีคำให้เพิ่มเป็นคำต้องห้าม
            const isAlbumPhoto = item.targetType === 'album_photo';
            return (
              <li key={key} className="space-y-3 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge>
                    <TypeIcon className="h-3.5 w-3.5" aria-hidden />
                    {{ post: 'โพสต์', poll: 'โพล', comment: 'ความคิดเห็น', album_photo: 'รูปในอัลบั้ม' }[item.targetType]} #{item.targetId}
                  </Badge>
                  <Badge tone="danger" className="tabular-nums">
                    <Flag className="h-3.5 w-3.5" aria-hidden /> {item.reportCount} รายงาน
                  </Badge>
                  {item.isHidden && (
                    <Badge tone="warning">
                      <EyeOff className="h-3.5 w-3.5" aria-hidden />
                      ซ่อนอยู่
                    </Badge>
                  )}
                  {view === 'resolved' && (
                    <Badge tone="success">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                      {STATUS_LABELS[item.status] ?? item.status}
                    </Badge>
                  )}
                  <span className="text-fg-muted">โดย {item.authorName ?? 'ไม่ทราบ'}</span>
                </div>

                {/* ข้อความที่ถูกรายงาน — แสดงแบบคำพูดยกมา (เส้นซ้าย) ไม่ใช่กล่องซ้อนในการ์ด */}
                <div className="flex items-start gap-3">
                  {item.imageUrl && (
                    // รูปย่อถูกครอปเป็นสี่เหลี่ยม — กดเปิดรูปเต็มในแท็บใหม่ก่อนตัดสินใจลบถาวร
                    <a
                      href={item.imageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="ดูรูปขนาดเต็ม"
                      className="shrink-0 rounded-control"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={sizedSrc(item.imageUrl, 96)}
                        alt=""
                        loading="lazy"
                        className="h-24 w-24 rounded-control bg-surface-2 object-cover transition-opacity hover:opacity-90"
                      />
                    </a>
                  )}
                  <p className="line-clamp-4 min-w-0 whitespace-pre-wrap break-words border-l-2 border-primary/40 pl-3 text-sm text-fg">
                    {item.preview}
                  </p>
                </div>

                <ul className="space-y-1 text-sm text-fg-muted">
                  {item.reasons.map((r, i) => (
                    <li key={i}>
                      <span className="font-medium text-fg">{REASON_LABELS[r.reason] ?? r.reason}</span>
                      {r.detail ? ` — ${r.detail}` : ''}
                      <span> · {r.reporterName}</span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center gap-2">
                  {view === 'pending' && (
                    <>
                      <Button size="sm" disabled={busy} onClick={() => act(item, 'hide')}>
                        <EyeOff className="h-4 w-4" aria-hidden /> {isAlbumPhoto ? 'ซ่อน' : 'ซ่อนจากฟีด'}
                      </Button>
                      <Button variant="danger" size="sm" disabled={busy} onClick={() => act(item, 'delete')}>
                        <Trash2 className="h-4 w-4" aria-hidden />
                        {confirmDeleteKey === key ? 'กดอีกครั้งเพื่อยืนยันลบถาวร' : 'ลบถาวร'}
                      </Button>
                      <Button variant="secondary" size="sm" disabled={busy} onClick={() => act(item, 'dismiss')}>
                        <XCircle className="h-4 w-4" aria-hidden /> ไม่ผิด (ยกเลิกรายงาน)
                      </Button>
                      {!isAlbumPhoto && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => openKeywordForm(key)}
                          title="ลากคลุมคำในตัวอย่างข้อความก่อนกด จะใส่คำนั้นให้อัตโนมัติ"
                        >
                          <Ban className="h-4 w-4" aria-hidden /> เพิ่มเป็นคำต้องห้าม
                        </Button>
                      )}
                    </>
                  )}
                  {view === 'resolved' && item.isHidden && (
                    <Button variant="secondary" size="sm" disabled={busy} onClick={() => act(item, 'unhide')}>
                      <Eye className="h-4 w-4" aria-hidden /> เลิกซ่อน
                    </Button>
                  )}
                  {busy && <Loader2 className="h-4 w-4 animate-spin text-fg-muted" aria-hidden />}
                </div>
                {keywordFor === key && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      addKeyword(key);
                    }}
                    className="space-y-1.5"
                  >
                    <label htmlFor={`report-keyword-${key}`} className="block text-sm font-medium text-fg">
                      คำต้องห้ามใหม่
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        id={`report-keyword-${key}`}
                        autoFocus
                        value={keywordDraft}
                        maxLength={50}
                        onChange={(e) => setKeywordDraft(e.target.value)}
                        placeholder="คำที่ต้องการบล็อก"
                        aria-label="คำต้องห้ามใหม่"
                        className="min-w-40 flex-1"
                      />
                      <Button type="submit" disabled={busy || keywordDraft.trim().length < 2}>
                        เพิ่ม
                      </Button>
                      <Button variant="secondary" onClick={() => setKeywordFor(null)}>
                        ยกเลิก
                      </Button>
                    </div>
                  </form>
                )}
                {keywordNotice?.key === key && (
                  <p className={`flex items-start gap-1.5 text-sm ${keywordNotice.ok ? 'text-success-fg' : 'text-danger-fg'}`}>
                    {keywordNotice.ok ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    )}
                    <span className="min-w-0">{keywordNotice.text}</span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
