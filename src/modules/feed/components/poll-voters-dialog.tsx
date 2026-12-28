'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Loader2, ShieldCheck, Users, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { Badge, buttonClass } from '@/components/ui/primitives';
import { ProfilePeekDialog } from '@/modules/profile/components/profile-peek';

interface PollVoter {
  id: number;
  name: string;
  nickname: string;
  avatarUrl: string | null;
  generation: string | null;
  votedAt: string;
}

interface PollVoterOption {
  id: number;
  text: string;
  voters: PollVoter[];
}

function formatVotedAt(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/**
 * ใครโหวตข้อไหน (แอดมินเท่านั้น) — เปิดจากปุ่ม "ดูผู้โหวต" ใต้โพล
 * ข้อมูลจาก GET /api/admin/poll-voters (server ตรวจ role admin) · กดชื่อ = ป๊อปอัปโปรไฟล์ฉบับย่อ (ตัวเดียวกับคอมเมนต์) ซ้อนด้านบน
 */
export function PollVotersDialog({ pollId, title, onClose }: { pollId: number; title: string; onClose: () => void }) {
  const [options, setOptions] = useState<PollVoterOption[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [peekId, setPeekId] = useState<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/admin/poll-voters?pollId=${pollId}`, { signal: ctrl.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) throw new Error(data?.error || 'โหลดรายชื่อผู้โหวตไม่สำเร็จ');
        setOptions(data.options ?? []);
        setTotal(data.total ?? 0);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setError(err.message || 'โหลดรายชื่อผู้โหวตไม่สำเร็จ');
      });
    return () => ctrl.abort();
  }, [pollId]);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  // Esc: เปิดโปรไฟล์ย่อซ้อนอยู่ = ให้ป๊อปอัปโปรไฟล์ปิดตัวเอง (กลับมาที่รายชื่อ) · ไม่งั้นปิดหน้าต่างนี้
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || peekId !== null) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, peekId]);

  return (
    <>
      <ModalPortal>
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-overlay p-0 sm:items-center sm:p-4" onClick={onClose}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="poll-voters-title"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-pop animate-slide-up sm:max-w-md sm:rounded-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <h2 id="poll-voters-title" className="flex items-center gap-2 text-base font-semibold text-fg">
                  <Users className="h-4 w-4 shrink-0 text-link" aria-hidden />
                  ผู้โหวต{options ? ` (${total})` : ''}
                </h2>
                <p className="truncate text-xs text-fg-muted">{title}</p>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label="ปิด"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <div className="overflow-y-auto">
              {error ? (
                <p className="p-6 text-center text-sm text-danger-fg" role="alert">
                  {error}
                </p>
              ) : options === null ? (
                <p className="flex items-center justify-center gap-2 p-6 text-sm text-fg-muted" role="status">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  กำลังโหลดรายชื่อ…
                </p>
              ) : total === 0 ? (
                <p className="p-6 text-center text-sm text-fg-muted">ยังไม่มีใครโหวตโพลนี้</p>
              ) : (
                options.map((opt) => (
                  <section key={opt.id} aria-labelledby={`poll-opt-${opt.id}`}>
                    <h3
                      id={`poll-opt-${opt.id}`}
                      className="sticky top-0 z-[1] flex items-center justify-between gap-2 border-b border-line bg-surface-2 px-4 py-2 text-sm font-semibold text-fg"
                    >
                      <span className="min-w-0 break-words">{opt.text}</span>
                      <Badge tone={opt.voters.length > 0 ? 'primary' : 'neutral'} className="shrink-0 tabular-nums">
                        {opt.voters.length} คน
                      </Badge>
                    </h3>
                    {opt.voters.length === 0 ? (
                      <p className="px-4 py-3 text-xs text-fg-muted">ยังไม่มีคนเลือกข้อนี้</p>
                    ) : (
                      <ul className="divide-y divide-line">
                        {opt.voters.map((u) => (
                          <li key={u.id}>
                            <button
                              type="button"
                              onClick={() => setPeekId(u.id)}
                              aria-label={`ดูโปรไฟล์ย่อของ ${u.name}`}
                              className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-2"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={u.avatarUrl || DEFAULT_AVATAR}
                                alt=""
                                loading="lazy"
                                className="h-9 w-9 shrink-0 rounded-full border border-line object-cover"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-fg">
                                  {u.name}
                                  {u.nickname && <span className="font-normal text-fg-muted"> ({u.nickname})</span>}
                                </span>
                                <span className="block truncate text-xs text-fg-muted">
                                  {[u.generation, formatVotedAt(u.votedAt)].filter(Boolean).join(' · ')}
                                </span>
                              </span>
                              <ChevronRight className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line p-3">
              <p className="flex items-center gap-1.5 text-xs text-fg-muted">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden /> เห็นเฉพาะแอดมิน
              </p>
              <button type="button" onClick={onClose} className={buttonClass('secondary', 'sm')}>
                ปิด
              </button>
            </div>
          </div>
        </div>
      </ModalPortal>
      {/* นอก ModalPortal ของรายชื่อ: คลิกพื้นหลังโปรไฟล์ย่อจะไม่ไหลไปปิดหน้าต่างรายชื่อ */}
      {peekId !== null && <ProfilePeekDialog userId={peekId} onClose={() => setPeekId(null)} />}
    </>
  );
}
