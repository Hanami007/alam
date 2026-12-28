'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Heart, Loader2, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { sizedSrc } from '@/lib/image-src';
import { buttonClass } from '@/components/ui/primitives';
import { ProfilePeekDialog } from '@/modules/profile/components/profile-peek';

interface Liker {
  id: number;
  name: string;
  nickname?: string;
  avatarUrl: string | null;
  generation: string | null;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; total: number; likers: Liker[] };

/**
 * รายชื่อคนที่ส่งความรัก (ถูกใจ) โพสต์/โพล — เปิดจากบรรทัดสรุปถูกใจใต้โพสต์ หรือในป๊อปอัปความคิดเห็น
 * ผู้ใช้ขอ "อยากให้ดูคนที่กดไลก์เราได้ด้วย" (28 ธ.ค. 2569) · ข้อมูลจาก GET /api/feed/like (สมาชิกที่ล็อกอินเท่านั้น) ใหม่สุดก่อน
 * กดชื่อ = ป๊อปอัปโปรไฟล์ฉบับย่อตัวเดียวกับตอนกดคนคอมเมนต์ เปิดซ้อนด้านบน ปิดแล้วกลับมาที่รายชื่อ (ไม่ลิงก์ไปหน้าโปรไฟล์เต็ม)
 */
export function LikersDialog({
  target,
  title,
  currentUserId,
  onClose,
}: {
  /** { postId } หรือ { pollId } — เหมือน body ที่ส่งให้ /api/feed/like */
  target: { postId: number } | { pollId: number };
  /** หัวข้อโพสต์ แสดงใต้ชื่อหน้าต่าง */
  title: string;
  /** ผู้ใช้ที่ล็อกอิน — แถวของตัวเองมีป้าย "(คุณ)" */
  currentUserId?: number;
  onClose: () => void;
}) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  // รูปโปรไฟล์ที่โหลดไม่ขึ้น (ไฟล์หาย) → ใช้รูปเริ่มต้นแทนไอคอนรูปแตก
  const [brokenAvatars, setBrokenAvatars] = useState<ReadonlySet<number>>(() => new Set());
  const [peekId, setPeekId] = useState<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const query = 'pollId' in target ? `pollId=${target.pollId}` : `postId=${target.postId}`;

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/feed/like?${query}`, { signal: ctrl.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) throw new Error(data?.error || 'โหลดรายชื่อไม่สำเร็จ');
        setState({ status: 'ready', total: data.total ?? 0, likers: data.likers ?? [] });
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

  // Esc: เปิดโปรไฟล์ย่อซ้อนอยู่ = ให้ป๊อปอัปโปรไฟล์ปิดตัวเอง (กลับมาที่รายชื่อ) · ไม่งั้นปิดหน้าต่างนี้
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || peekId !== null) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, peekId]);

  const total = state.status === 'ready' ? state.total : null;

  return (
    <>
      <ModalPortal>
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-overlay p-0 sm:items-center sm:p-4" onClick={onClose}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="likers-dialog-title"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-pop animate-slide-up sm:max-w-md sm:rounded-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <h2 id="likers-dialog-title" className="flex items-center gap-2 text-base font-semibold text-fg">
                  <Heart className="h-4 w-4 shrink-0 fill-current text-[#DB2777]" aria-hidden />
                  คนที่ส่งความรัก{total !== null ? ` (${total})` : ''}
                </h2>
                {title && <p className="truncate text-xs text-fg-muted">{title}</p>}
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

            <div className="flex-1 overflow-y-auto overscroll-contain">
              {state.status === 'error' ? (
                <p className="p-6 text-center text-sm text-danger-fg">{state.message}</p>
              ) : state.status === 'loading' ? (
                <p className="flex items-center justify-center gap-2 p-6 text-sm text-fg-muted">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  กำลังโหลดรายชื่อ…
                </p>
              ) : state.likers.length === 0 ? (
                <p className="p-6 text-center text-sm text-fg-muted">ยังไม่มีใครส่งความรักให้โพสต์นี้</p>
              ) : (
                <ul className="divide-y divide-line">
                  {state.likers.map((u) => {
                    const isMe = currentUserId !== undefined && u.id === currentUserId;
                    const avatarOk = Boolean(u.avatarUrl) && !brokenAvatars.has(u.id);
                    return (
                      <li key={u.id}>
                        <button
                          type="button"
                          onClick={() => setPeekId(u.id)}
                          aria-label={`ดูโปรไฟล์ย่อของ ${u.name}${isMe ? ' (คุณ)' : ''}`}
                          className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-2"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={avatarOk ? sizedSrc(u.avatarUrl!, 40) : DEFAULT_AVATAR}
                            width={40}
                            height={40}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            onError={avatarOk ? () => setBrokenAvatars((prev) => new Set(prev).add(u.id)) : undefined}
                            className="h-10 w-10 shrink-0 rounded-full border border-line object-cover"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-fg">
                              {u.name}
                              {u.nickname && <span className="font-normal text-fg-muted"> ({u.nickname})</span>}
                              {isMe && <span className="ml-1.5 text-xs font-medium text-link">(คุณ)</span>}
                            </span>
                            {u.generation && <span className="block truncate text-xs text-fg-muted">{u.generation}</span>}
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {state.status === 'ready' && state.total > state.likers.length && (
                <p className="px-4 py-3 text-center text-xs text-fg-muted">
                  แสดง {state.likers.length} คนล่าสุด จากทั้งหมด {state.total} คน
                </p>
              )}
            </div>

            <div className="border-t border-line p-3 text-right">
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
