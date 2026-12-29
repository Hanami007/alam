'use client';

import { Suspense, useEffect, useState, type KeyboardEvent } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { ImageIcon, Images } from 'lucide-react';
import { GalleryGrid } from '@/modules/gallery/components/gallery-grid';
import { AlbumBrowser, type AlbumNav } from '@/modules/gallery/components/albums/album-browser';
import { AppShell } from '@/components/layout/app-shell';
import { cx } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';

type GalleryTab = 'archive' | 'albums';

const TABS: { id: GalleryTab; label: string; icon: typeof ImageIcon }[] = [
  { id: 'archive', label: 'คลังภาพเก่า', icon: ImageIcon },
  { id: 'albums', label: 'อัลบั้มรูป', icon: Images },
];

/** ?gen= / ?album= ที่ใช้ได้ = จำนวนเต็มบวกในช่วง int ของ Postgres — ค่าอื่นถือว่าไม่ได้ระบุ */
function parseId(value: string | null): number | null {
  if (!value || !/^\d{1,10}$/.test(value)) return null;
  const n = Number(value);
  return n > 0 && n <= 2147483647 ? n : null;
}

/**
 * เขียน URL โดยไม่โหลดหน้าใหม่ — Next.js ผูก pushState/replaceState เข้ากับ useSearchParams ให้เอง
 * state แนบไปกับรายการประวัติ (คัดลอกใหม่ทุกครั้ง: Next.js เติม state ภายในของตัวเองลงในออบเจกต์ที่ส่งไป)
 */
function writeQuery(params: URLSearchParams, mode: 'push' | 'replace', state?: Record<string, unknown>) {
  const qs = params.toString();
  const url = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  const data = state ? { ...state } : null;
  if (mode === 'push') window.history.pushState(data, '', url);
  else window.history.replaceState(data, '', url);
}

export default function GalleryPage() {
  return (
    <AppShell>
      {/* อ่านแท็บ/รุ่น/อัลบั้มจาก URL ด้วย useSearchParams → ต้องอยู่ใน Suspense (เอกสาร useSearchParams: Prerendering) */}
      <Suspense fallback={<GalleryFallback />}>
        <GalleryTabs />
      </Suspense>
    </AppShell>
  );
}

function GalleryFallback() {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">กำลังโหลดคลังภาพ...</span>
      <div className="animate-pulse space-y-6" aria-hidden>
        <div className="h-12 rounded-full bg-line sm:w-80" />
        <div className="h-80 rounded-card bg-line" />
      </div>
    </div>
  );
}

/**
 * /gallery มีสองแท็บ: คลังภาพเก่า (NAS — ทำงานเหมือนเดิม) / อัลบั้มรูปของสมาชิก (?tab=albums&gen=<n>&album=<id>)
 * แท็บที่เคยเปิดแล้วยังค้างอยู่ (แค่ซ่อน) สลับกลับมาไม่ต้องโหลดใหม่และไม่เสียรุ่น/ตัวกรองที่เลือกไว้
 */
function GalleryTabs() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const tab: GalleryTab = searchParams.get('tab') === 'albums' ? 'albums' : 'archive';

  // แท็บที่เคยเปิด — เปิดครั้งแรกค่อยสร้าง (เข้าลิงก์อัลบั้มตรง ไม่ต้องโหลดคลัง NAS ที่ช้า)
  const [opened, setOpened] = useState<Record<GalleryTab, boolean>>({ archive: tab === 'archive', albums: tab === 'albums' });
  if (!opened[tab]) setOpened({ ...opened, [tab]: true });

  // ?gen=&album= ตอนออกจากแท็บอัลบั้ม — URL ของคลังภาพเก่าสะอาด และกลับมาแล้วอยู่ที่เดิม
  const [savedAlbumsQuery, setSavedAlbumsQuery] = useState('');
  const albumParams = tab === 'albums' ? searchParams : new URLSearchParams(savedAlbumsQuery);
  const gen = parseId(albumParams.get('gen'));
  const albumId = parseId(albumParams.get('album'));

  /** mode: คลิก = push (ย้อนกลับมาแท็บเดิมได้) · ลูกศร/Home/End = replace (กดไล่แท็บไม่สร้างประวัติทีละปุ่ม) */
  function selectTab(next: GalleryTab, mode: 'push' | 'replace' = 'push') {
    if (next === tab) return;
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'archive') {
      const saved = new URLSearchParams();
      for (const key of ['gen', 'album']) {
        const value = params.get(key);
        if (value !== null) saved.set(key, value);
        params.delete(key);
      }
      params.delete('tab');
      setSavedAlbumsQuery(saved.toString());
    } else {
      params.set('tab', 'albums');
      new URLSearchParams(savedAlbumsQuery).forEach((value, key) => params.set(key, value));
    }
    writeQuery(params, mode);
  }

  function albumsQuery(next: AlbumNav) {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', 'albums');
    for (const key of ['gen', 'album'] as const) {
      const value = next[key];
      if (value === null) params.delete(key);
      else if (value !== undefined) params.set(key, String(value));
    }
    return params;
  }

  // แท็บแบบ WAI-ARIA: ←/→/Home/End ย้ายและเลือกแท็บ
  function onTabKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const i = TABS.findIndex((t) => t.id === tab);
    const target =
      e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length]
      : e.key === 'ArrowLeft' ? TABS[(i - 1 + TABS.length) % TABS.length]
      : e.key === 'Home' ? TABS[0]
      : e.key === 'End' ? TABS[TABS.length - 1]
      : null;
    if (!target) return;
    e.preventDefault();
    selectTab(target.id, 'replace');
    document.getElementById(`gallery-tab-${target.id}`)?.focus();
  }

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="คลังภาพ"
        className="flex gap-1 rounded-full border border-line bg-surface p-1 shadow-card sm:w-fit"
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              id={`gallery-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`gallery-panel-${t.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => selectTab(t.id)}
              onKeyDown={onTabKeyDown}
              className={cx(
                'flex min-h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-[background-color,color,box-shadow] sm:flex-none sm:px-5',
                active ? 'bg-brand text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
              )}
            >
              <t.icon className="h-4 w-4 shrink-0" aria-hidden />
              {t.label}
            </button>
          );
        })}
      </div>

      <div id="gallery-panel-archive" role="tabpanel" aria-labelledby="gallery-tab-archive" hidden={tab !== 'archive'}>
        {opened.archive && <ArchivePanel />}
      </div>
      <div id="gallery-panel-albums" role="tabpanel" aria-labelledby="gallery-tab-albums" hidden={tab !== 'albums'}>
        {opened.albums && (
          <AlbumBrowser
            gen={gen}
            albumId={albumId}
            hrefFor={(next) => `${pathname}?${albumsQuery(next).toString()}`}
            onNavigate={(next, mode, state) => writeQuery(albumsQuery(next), mode, state)}
          />
        )}
      </div>
    </div>
  );
}

/** คลังภาพเก่า (NAS) — เนื้อหาเดิมของหน้า /gallery ไม่เปลี่ยน */
function ArchivePanel() {
  const [allUsers, setAllUsers] = useState<any[]>([]);
  // 0 = ยังไม่รู้ว่าเป็นใคร (เดิมตั้ง 2 = ทำตัวเป็นบัญชี id 2 ถ้าโหลด /me ไม่สำเร็จ)
  const [currentUserId, setCurrentUserId] = useState<number>(0);
  const [currentUserRole, setCurrentUserRole] = useState<string | undefined>(undefined);
  const [currentUserGeneration, setCurrentUserGeneration] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadGallery() {
      try {
        const [usersRes, meRes] = await Promise.allSettled([
          api.alumni.getList(),
          api.auth.me(),
        ]);

        if (usersRes.status === 'fulfilled' && Array.isArray(usersRes.value)) {
          setAllUsers(usersRes.value);
        }
        if (meRes.status === 'fulfilled' && meRes.value?.user?.id) {
          setCurrentUserId(meRes.value.user.id);
          setCurrentUserRole(meRes.value.user.role);
          setCurrentUserGeneration(meRes.value.user.generation);
        }
      } catch (err) {
        console.error('[GalleryPage] Error loading gallery:', err);
      } finally {
        setLoading(false);
      }
    }

    loadGallery();
  }, []);

  return (
    <div className="space-y-6">
      {loading ? (
        // โครงร่างตอนโหลด — ตรงกับเลย์เอาต์จริง: การ์ดโฟลเดอร์รุ่น (ซ้าย) + แถบกรอง/กริดรูป (ขวา) · ไม่มีแถบหัวบนจอ
        <div role="status">
          <span className="sr-only">กำลังโหลดคลังภาพ...</span>
          <div className="space-y-6 animate-pulse" aria-hidden>
            <div className="grid gap-6 lg:grid-cols-[minmax(272px,24%)_minmax(0,1fr)]">
              <div className="h-80 rounded-card bg-line lg:h-[480px]" />
              <div className="min-w-0 space-y-5">
                <div className="h-40 rounded-card bg-line" />
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                    <div key={i} className="aspect-[3/4] rounded-card bg-line" />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <GalleryGrid
          currentUserId={currentUserId}
          allUsers={allUsers}
          currentUserRole={currentUserRole}
          currentUserGeneration={currentUserGeneration}
        />
      )}
    </div>
  );
}
