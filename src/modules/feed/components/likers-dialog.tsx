'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Heart, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { sizedSrc } from '@/lib/image-src';

interface Liker {
  id: number;
  name: string;
  avatarUrl: string | null;
  generation: string | null;
}

interface LikersDialogProps {
  /** { postId } หรือ { pollId } — เหมือน body ที่ส่งให้ /api/feed/like */
  target: { postId: number } | { pollId: number };
  currentUserId: number;
  onClose: () => void;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; total: number; likers: Liker[] };

/** ป๊อปอัปรายชื่อสมาชิกที่กดส่งความรักโพสต์/โพล — ใหม่สุดก่อน แตะชื่อเพื่อไปที่โปรไฟล์ */
export function LikersDialog({ target, currentUserId, onClose }: LikersDialogProps) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  // รูปโปรไฟล์ที่โหลดไม่ขึ้น (ไฟล์หาย) → แสดงอักษรย่อแทนไอคอนรูปแตก
  const [brokenAvatars, setBrokenAvatars] = useState<ReadonlySet<number>>(() => new Set());
  const closeRef = useRef<HTMLButtonElement>(null);
  const query = 'pollId' in target ? `pollId=${target.pollId}` : `postId=${target.postId}`;

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/feed/like?${query}`, { signal: ctrl.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) throw new Error(data?.error || 'โหลดรายชื่อไม่สำเร็จ');
        setState({ status: 'ready', total: data.total, likers: data.likers });
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setState({ status: 'error', message: err instanceof Error ? err.message : 'โหลดรายชื่อไม่สำเร็จ' });
      });
    return () => ctrl.abort();
  }, [query]);

  // โฟกัสปุ่มปิดตอนเปิด และคืนโฟกัสให้ปุ่มที่กดเปิดตอนปิด — ถ้าเปิดจากป๊อปอัปความคิดเห็น
  // Esc จะยังปิดป๊อปอัปนั้นได้ต่อ (ไม่งั้นโฟกัสหลุดไปที่ body)
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  const total = state.status === 'ready' ? state.total : null;
  const hiddenCount = state.status === 'ready' ? state.total - state.likers.length : 0;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-60 flex items-end justify-center bg-slate-900/40 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="likers-dialog-title"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
          }}
          className="flex max-h-[80dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] bg-white shadow-xl animate-slide-up sm:rounded-[28px]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
            <h2 id="likers-dialog-title" className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-100 text-rose-500">
                <Heart className="h-4 w-4 fill-current" aria-hidden />
              </span>
              คนที่ส่งความรัก
              {total !== null && <span className="text-sm font-bold text-rose-500">{total}</span>}
            </h2>
            <button
              ref={closeRef}
              onClick={onClose}
              className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-200"
              aria-label="ปิด"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* ประกาศสถานะสั้นๆ ให้ screen reader — ไม่ครอบทั้งรายการด้วย aria-live (จะอ่านชื่อทั้ง 200 คน) */}
          <p className="sr-only" role="status">
            {state.status === 'loading'
              ? 'กำลังโหลดรายชื่อ'
              : state.status === 'error'
                ? state.message
                : state.likers.length === 0
                  ? 'ยังไม่มีใครส่งความรัก'
                  : `โหลดรายชื่อแล้ว ${total ?? state.likers.length} คน`}
          </p>
          <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-2">
            {state.status === 'loading' && (
              <ul className="space-y-1 py-1" aria-label="กำลังโหลดรายชื่อ">
                {[0, 1, 2].map((i) => (
                  <li key={i} className="flex items-center gap-3 px-2 py-2">
                    <div className="h-10 w-10 shrink-0 animate-pulse rounded-2xl bg-slate-100" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3 w-32 animate-pulse rounded-full bg-slate-100" />
                      <div className="h-2.5 w-16 animate-pulse rounded-full bg-slate-100" />
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {state.status === 'error' && (
              <p className="px-2 py-8 text-center text-sm text-rose-600">{state.message}</p>
            )}

            {state.status === 'ready' && state.likers.length === 0 && (
              <p className="px-2 py-8 text-center text-sm text-slate-400">ยังไม่มีใครส่งความรักให้โพสต์นี้</p>
            )}

            {state.status === 'ready' && state.likers.length > 0 && (
              <ul className="py-1">
                {state.likers.map((liker) => {
                  const isMe = liker.id === currentUserId;
                  return (
                    <li key={liker.id}>
                      <Link
                        href={`/profile/${liker.id}`}
                        className="flex items-center gap-3 rounded-2xl px-2 py-2 transition-colors hover:bg-rose-50/70 focus-visible:bg-rose-50 focus-visible:outline-none"
                      >
                        <span className="relative shrink-0">
                          {liker.avatarUrl && !brokenAvatars.has(liker.id) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={sizedSrc(liker.avatarUrl, 40)}
                              width={40}
                              height={40}
                              decoding="async"
                              loading="lazy"
                              alt=""
                              onError={() => setBrokenAvatars((prev) => new Set(prev).add(liker.id))}
                              className="h-10 w-10 rounded-2xl border border-rose-100 object-cover"
                            />
                          ) : (
                            <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-rose-100 bg-linear-to-tr from-rose-100 to-pink-50 text-sm font-extrabold text-rose-500">
                              {liker.name.substring(0, 2)}
                            </span>
                          )}
                          <span className="absolute -bottom-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full border-2 border-white bg-rose-500 text-white">
                            <Heart className="h-2.5 w-2.5 fill-current" aria-hidden />
                          </span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-slate-900">
                            {liker.name}
                            {isMe && <span className="ml-1.5 text-xs font-semibold text-rose-500">(คุณ)</span>}
                          </span>
                          {liker.generation && (
                            <span className="block truncate text-xs text-slate-400">{liker.generation}</span>
                          )}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}

            {hiddenCount > 0 && (
              <p className="px-2 pb-3 pt-1 text-center text-xs text-slate-400">และอีก {hiddenCount} คน</p>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
