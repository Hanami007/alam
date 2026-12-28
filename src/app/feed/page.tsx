'use client';

import { useState, useEffect } from 'react';
import { FeedList, FEED_PAGE } from '@/modules/feed/components/feed-list';
import { AppShell } from '@/components/layout/app-shell';
import { InstallAppBanner } from '@/components/pwa/install-app-banner';
import { api } from '@/lib/api-client';
import { Sparkles } from 'lucide-react';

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
        <div className="space-y-6 animate-pulse">
          {/* Skeleton Banner */}
          <div className="h-36 rounded-3xl bg-slate-200/70 border border-slate-200" />
          
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <div className="h-28 rounded-3xl bg-slate-200/70" />
              <div className="h-64 rounded-3xl bg-slate-200/70" />
              <div className="h-48 rounded-3xl bg-slate-200/70" />
            </div>
            <div className="space-y-4 hidden lg:block">
              <div className="h-48 rounded-3xl bg-slate-200/70" />
              <div className="h-60 rounded-3xl bg-slate-200/70" />
            </div>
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