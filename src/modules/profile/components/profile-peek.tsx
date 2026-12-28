'use client';

import { useEffect, useRef, useState } from 'react';
import { Briefcase, Crown, GraduationCap, IdCard, Loader2, MapPin, MessageCircle, Quote, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { Badge, cx } from '@/components/ui/primitives';
import { FacebookIcon, LineIcon, socialLinkClass } from '@/components/ui/brand-icons';
import { displayFacebook, displayLineId, facebookProfileUrl, lineAddFriendUrl } from '@/lib/contact-fields';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';

/** แต้มต่อเลเวล — สูตรเดียวกับหน้าโปรไฟล์/แถบเมนู (Math.floor(lifetime / 20) + 1) */
const POINTS_PER_LEVEL = 20;

/** ข้อมูลที่ GET /api/user/profile?id= ส่งมา (ฟิลด์ส่วนตัวที่เจ้าของไม่เปิดเป็น null แล้วจาก server) */
interface PeekProfile {
  id: number;
  name: string;
  nickname?: string | null;
  /** null เมื่อเจ้าของไม่เปิด "แสดงรหัสนักศึกษา" (server ตัดให้แล้ว · แอดมินเห็นเสมอ) */
  studentId?: string | null;
  avatarUrl?: string | null;
  generation?: string | null;
  studentStatus?: string | null;
  position?: string | null;
  company?: string | null;
  province?: string | null;
  workProvince?: string | null;
  careerType?: string | null;
  bio?: string | null;
  lifetimePoints?: number | null;
  totalPoints?: number | null;
  isAvailableForMentorship?: boolean;
  leaderGeneration?: { id: number; label: string } | null;
  facebookUrl?: string | null;
  lineId?: string | null;
  isOwner?: boolean;
}

/** ช่องติดต่อที่ไม่มี/ไม่เปิดเผย — ทรงเดียวกับปุ่ม Facebook/LINE แต่จางและกดไม่ได้ */
const CONTACT_HIDDEN =
  'inline-flex min-h-10 w-full min-w-0 items-center justify-center gap-2 rounded-full border border-dashed border-line bg-surface-2 px-3 text-sm text-fg-muted';

/** แคชต่อหน้า — เปิดคนเดิมซ้ำ (เช่นกดย้อนกลับในรายชื่อคนถูกใจ) ไม่ต้องโหลดใหม่ */
const peekCache = new Map<number, PeekProfile>();

/**
 * โปรไฟล์ฉบับย่อ: รูป ชื่อ รหัส รุ่น สถานะ งาน จังหวัด คำแนะนำตัว ช่องทางติดต่อที่เจ้าของเปิดไว้
 * เปิดเป็นป๊อปอัปเดียวกันทุกที่ (ProfilePeekDialog): กดชื่อ/รูปคนคอมเมนต์ · รายชื่อคนส่งความรัก · รายชื่อผู้โหวต (แอดมิน)
 * เจ้าของเว็บขอให้ "ป๊อปอัปเหมือนกัน" ทั้งคนถูกใจและคนคอมเมนต์ (28 ธ.ค. 2569)
 * ผู้ใช้ขอ "กดขยายดูโปรไฟล์ฉบับย่อของคนที่มาเม้นหรือคนที่มาไลก์" (28 ธ.ค. 2569)
 * ไม่มีปุ่มไปหน้าโปรไฟล์เต็ม — เจ้าของเว็บสั่งเอาออกเพราะหน้าเต็มมีข้อมูลส่วนตัว (28 ธ.ค. 2569)
 */
export function ProfilePeekCard({ userId }: { userId: number }) {
  // เก็บผลพร้อม id ที่โหลด — เปลี่ยนคนแล้วถือว่ากำลังโหลดทันที (ไม่ตั้ง state แบบ sync ใน effect)
  const [loaded, setLoaded] = useState<{ id: number; profile: PeekProfile | null; error: string | null } | null>(null);

  useEffect(() => {
    if (peekCache.has(userId)) return; // ใช้ของในแคชตอน render ด้านล่าง
    const ctrl = new AbortController();
    fetch(`/api/user/profile?id=${userId}`, { signal: ctrl.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || data.error) throw new Error(data?.error || 'โหลดโปรไฟล์ไม่สำเร็จ');
        peekCache.set(userId, data);
        setLoaded({ id: userId, profile: data, error: null });
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setLoaded({ id: userId, profile: null, error: err.message || 'โหลดโปรไฟล์ไม่สำเร็จ' });
      });
    return () => ctrl.abort();
  }, [userId]);

  const cached = peekCache.get(userId);
  const current = loaded?.id === userId ? loaded : cached ? { id: userId, profile: cached, error: null } : null;
  const p = current?.profile ?? null;

  if (!current) {
    return (
      <div className="p-4">
        <p className="flex items-center justify-center gap-2 py-10 text-sm text-fg-muted" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> กำลังโหลดโปรไฟล์…
        </p>
      </div>
    );
  }
  if (!p) {
    return (
      <div className="p-4">
        <p className="py-10 text-center text-sm text-danger-fg" role="alert">
          {current.error}
        </p>
      </div>
    );
  }

  const level = Math.floor((p.lifetimePoints ?? p.totalPoints ?? 0) / POINTS_PER_LEVEL) + 1;
  const work = [p.position, p.company].filter(Boolean).join(' · ');
  const facebook = displayFacebook(p.facebookUrl);
  const line = displayLineId(p.lineId);
  const isAlumni = p.studentStatus === 'alumni';

  return (
    <div className="p-4">
      {/* ปกไล่สีบางๆ + รูปซ้อนขอบ (ย่อจากหน้าโปรไฟล์จริง) */}
      <div className="relative">
        <div className="h-16 rounded-xl bg-brand" aria-hidden />
        <div className="-mt-9 flex items-end gap-3 px-3">
          <span className="relative shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p.avatarUrl || DEFAULT_AVATAR}
              alt=""
              className="h-[72px] w-[72px] rounded-full border-4 border-surface bg-surface object-cover"
            />
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-brand px-1.5 text-[11px] font-bold leading-5 text-on-primary">
              Lv.{level}
            </span>
          </span>
        </div>
      </div>

      <h3 id="profile-peek-name" className="mt-3 text-lg font-bold leading-snug text-fg">
        {p.name}
        {p.nickname && <span className="font-normal text-fg-muted"> ({p.nickname})</span>}
      </h3>
      {p.studentId && (
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-fg-muted">
          <IdCard className="h-4 w-4 shrink-0" aria-hidden />
          <span>
            รหัส: <span className="font-mono tabular-nums">{p.studentId}</span>
          </span>
        </p>
      )}

      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {p.generation && (
          <Badge tone="primary">
            <GraduationCap className="h-3.5 w-3.5" aria-hidden /> {p.generation}
          </Badge>
        )}
        <Badge tone={isAlumni ? 'neutral' : 'accent'}>{isAlumni ? 'ศิษย์เก่า' : 'นักศึกษาปัจจุบัน'}</Badge>
        {p.leaderGeneration && (
          <Badge tone="warning">
            <Crown className="h-3.5 w-3.5" aria-hidden /> Head {p.leaderGeneration.label}
          </Badge>
        )}
        {p.isAvailableForMentorship && (
          <Badge tone="success">
            <MessageCircle className="h-3.5 w-3.5" aria-hidden /> ยินดีให้คำแนะนำ
          </Badge>
        )}
      </div>

      {(work || p.province || p.workProvince) && (
        <dl className="mt-3 space-y-1.5 text-sm">
          {work && (
            <div className="flex items-start gap-2">
              <dt className="sr-only">งาน</dt>
              <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
              <dd className="min-w-0 text-fg">{work}</dd>
            </div>
          )}
          {(p.province || p.workProvince) && (
            <div className="flex items-start gap-2">
              <dt className="sr-only">จังหวัด</dt>
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
              <dd className="min-w-0 text-fg">
                {p.province && <>บ้านเกิด {p.province}</>}
                {p.province && p.workProvince && ' · '}
                {p.workProvince && <>ทำงานที่ {p.workProvince}</>}
              </dd>
            </div>
          )}
        </dl>
      )}

      {p.bio && (
        <p className="mt-3 flex gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-sm italic text-fg">
          <Quote className="mt-0.5 h-4 w-4 shrink-0 text-link" aria-hidden />
          <span className="min-w-0 whitespace-pre-line break-words">{p.bio}</span>
        </p>
      )}

      {/* ช่องทางติดต่อ: แสดง Facebook/LINE ทุกครั้ง (2 ช่องกว้างเท่ากัน) — ไม่มี/เจ้าของไม่เปิด = ช่องจาง "ไม่เปิดเผย"
          server ตัดค่าที่เจ้าของไม่เปิดเป็น null แล้ว จึงแยก "ไม่ได้กรอก" กับ "ซ่อนไว้" ไม่ได้ และไม่ควรแยก */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        {facebook ? (
          <a
            href={facebookProfileUrl(facebook)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Facebook ของ ${p.name} (เปิดแท็บใหม่)`}
            className={socialLinkClass('facebook', 'w-full min-w-0 px-3')}
          >
            <FacebookIcon className="h-5 w-5 shrink-0" /> <span className="truncate">Facebook</span>
          </a>
        ) : (
          <span className={CONTACT_HIDDEN}>
            <FacebookIcon className="h-5 w-5 shrink-0 opacity-60 grayscale" />
            <span className="truncate">
              <span className="sr-only">Facebook </span>ไม่เปิดเผย
            </span>
          </span>
        )}
        {line ? (
          <a
            href={lineAddFriendUrl(line)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`เพิ่มเพื่อน LINE ${line} (เปิดแท็บใหม่)`}
            className={socialLinkClass('line', 'w-full min-w-0 px-3')}
          >
            <LineIcon className="h-5 w-5 shrink-0" /> <span className="truncate">{line}</span>
          </a>
        ) : (
          <span className={CONTACT_HIDDEN}>
            <LineIcon className="h-5 w-5 shrink-0 opacity-60 grayscale" />
            <span className="truncate">
              <span className="sr-only">LINE </span>ไม่เปิดเผย
            </span>
          </span>
        )}
      </div>
    </div>
  );
}

/** หน้าต่างโปรไฟล์ฉบับย่อ (มือถือ = แผ่นเลื่อนขึ้นจากล่าง · จอใหญ่ = กลางจอ) */
export function ProfilePeekDialog({ userId, onClose }: { userId: number; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  // โฟกัสปุ่มปิดตอนเปิด · ปิดแล้วโฟกัสกลับไปที่ปุ่มที่กดเปิด (ชื่อในคอมเมนต์/แถวในรายชื่อ)
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => opener?.focus?.();
  }, []);

  // Esc ปิด (ป๊อปอัปที่อยู่ข้างใต้ เช่นรายชื่อคนถูกใจ ต้องไม่ปิดตาม — ดู likers-dialog)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <ModalPortal>
      {/* z-[70]: เปิดซ้อนบนรายชื่อคนถูกใจ/ผู้โหวต (z-[60]) ได้ */}
      <div className="fixed inset-0 z-[70] flex items-end justify-center bg-overlay p-0 sm:items-center sm:p-4" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="โปรไฟล์ฉบับย่อ"
          onClick={(e) => e.stopPropagation()}
          className={cx(
            'relative max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl border border-line bg-surface shadow-pop animate-slide-up',
            'sm:max-w-sm sm:rounded-2xl',
          )}
        >
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="absolute right-6 top-6 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/25 text-white transition-colors hover:bg-black/40"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
          <ProfilePeekCard userId={userId} />
        </div>
      </div>
    </ModalPortal>
  );
}
