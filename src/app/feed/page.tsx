'use client';

import { useState, useEffect } from 'react';
import { FeedList, FEED_PAGE } from '@/modules/feed/components/feed-list';
import { AppShell } from '@/components/layout/app-shell';
import { InstallAppBanner } from '@/components/pwa/install-app-banner';
import { api } from '@/lib/api-client';
import { Sparkles } from 'lucide-react';
import { cardClass, cx } from '@/components/ui/primitives';

export default function FeedPage() {
  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [gallery, setGallery] = useState<{ unlockedGenerations: string[]; userGeneration: string | null }>({
    unlockedGenerations: [],
    userGeneration: null,
  });
  const [wallWidgets, setWallWidgets] = useState<{ fortunes: any[]; birthdays: any[]; leaderboard: any[] }>({
    fortunes: [],
    birthdays: [],
    leaderboard: [],
  });
  const [currentUser, setCurrentUser] = useState<any>(null);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        // Fetch data via Browser HTTP Client from Backend API Gateway
        const [meRes, feedRes, photosRes, wallRes] = await Promise.allSettled([
          api.auth.me(),
          api.feed.getPosts(FEED_PAGE),
          fetch('/api/gallery/unlocked-generations').then((r) => (r.ok ? r.json() : null)),
          api.wall.getWidgets(),
        ]);

        // ไม่มีผู้ใช้ = คงเป็น null (เดิมตั้งเป็นผู้เยี่ยมชม id 0 แล้วส่ง currentUserId={id || 1}
        // หน้าฟีดจึงทำตัวเป็นบัญชีแอดมิน id 1 เช่นเช็คว่า "โหวตโพลแล้ว" จากโหวตของแอดมิน)
        if (meRes.status === 'fulfilled' && meRes.value?.user) {
          setCurrentUser(meRes.value.user);
        }

        if (feedRes.status === 'fulfilled' && Array.isArray(feedRes.value)) {
          setPosts(feedRes.value);
        }

        if (photosRes.status === 'fulfilled' && photosRes.value?.success) {
          setGallery({
            unlockedGenerations: photosRes.value.unlockedGenerations || [],
            userGeneration: photosRes.value.userGeneration || null,
          });
        }

        if (wallRes.status === 'fulfilled' && wallRes.value) {
          setStats(wallRes.value.stats ?? null);
          setWallWidgets({
            fortunes: wallRes.value.fortunes || [],
            birthdays: wallRes.value.birthdays || [],
            leaderboard: wallRes.value.leaderboard || [],
          });
        }
      } catch (err) {
        console.error('[FeedPage] Error loading feed data:', err);
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, []);

  return (
    <AppShell>
      {/* มือถือ: ชวนติดตั้งแอปไว้บนหน้าจอ (ซ่อนเองเมื่อติดตั้งแล้ว/กดปิด) */}
      <InstallAppBanner />
      {loading ? (
        // โครงเดียวกับ FeedList (คอลัมน์โพสต์ + แถบขวาบนจอกว้าง) กันหน้ากระโดดตอนโหลดเสร็จ
        // รูปทรงตามการ์ดจริง: ช่องโพสต์ (กล่องไอคอน + ช่องแคปซูล) · หมวดหมู่ (ชิป) · การ์ดโพสต์ · วิดเจ็ตด้านขวา
        <div className="grid items-start gap-8 px-2 sm:px-4 lg:pl-7 lg:pr-8 xl:grid-cols-[minmax(0,1fr)_minmax(340px,30%)] xl:gap-x-16 animate-pulse" aria-busy="true" aria-label="กำลังโหลดฟีด">
          <div className="space-y-4">
            <div className={cx(cardClass, 'p-4')}>
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 shrink-0 rounded-xl bg-line" />
                <div className="h-11 flex-1 rounded-full bg-line" />
                <div className="hidden h-10 w-24 shrink-0 rounded-full bg-line sm:block" />
              </div>
              <div className="mt-3 h-5 w-3/4 rounded-full bg-line sm:ml-[52px] sm:w-1/2" />
            </div>
            <div className={cx(cardClass, 'px-4 py-3')}>
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-[10px] bg-line" />
                <div className="h-4 w-20 rounded-full bg-line" />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {['w-24', 'w-36', 'w-20', 'w-28', 'w-24'].map((w, i) => (
                  <div key={i} className={`h-9 rounded-full bg-line ${w}`} />
                ))}
              </div>
            </div>
            {[0, 1].map((i) => (
              <div key={i} className={cx(cardClass, 'p-4 sm:p-5')}>
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 shrink-0 rounded-full bg-line" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-36 rounded-full bg-line" />
                    <div className="h-3 w-52 max-w-full rounded-full bg-line" />
                  </div>
                </div>
                <div className="mt-4 h-5 w-2/3 rounded-full bg-line" />
                <div className="mt-3 space-y-2">
                  <div className="h-4 rounded-full bg-line" />
                  <div className="h-4 w-5/6 rounded-full bg-line" />
                </div>
                <div className="mt-5 grid grid-cols-3 gap-1.5 border-t border-line pt-3">
                  <div className="h-10 rounded-full bg-line" />
                  <div className="h-10 rounded-full bg-line" />
                  <div className="h-10 rounded-full bg-line" />
                </div>
              </div>
            ))}
          </div>
          <div className="hidden space-y-4 xl:block">
            {['h-20', 'h-40', 'h-24'].map((h, i) => (
              <div key={i} className={cx(cardClass, 'p-4')}>
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-[10px] bg-line" />
                  <div className="h-4 w-40 rounded-full bg-line" />
                </div>
                <div className={`mt-4 rounded-xl bg-line ${h}`} />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <FeedList
          posts={posts}
          stats={stats}
          unlockedGenerations={gallery.unlockedGenerations}
          userGeneration={gallery.userGeneration}
          fortunes={wallWidgets.fortunes}
          birthdays={wallWidgets.birthdays}
          leaderboard={wallWidgets.leaderboard}
          currentUserId={currentUser?.id ?? 0}
          currentUserRole={currentUser?.role ?? 'alumni'}
          currentUserName={currentUser?.name ?? ''}
          currentUserMentorship={Boolean(currentUser?.is_available_for_mentorship ?? currentUser?.isAvailableForMentorship)}
        />
      )}
    </AppShell>
  );
}