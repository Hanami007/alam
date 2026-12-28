'use client';

import { useState, useEffect } from 'react';
import { GalleryGrid } from '@/modules/gallery/components/gallery-grid';
import { AppShell } from '@/components/layout/app-shell';
import { api } from '@/lib/api-client';

export default function GalleryPage() {
  const [allUsers, setAllUsers] = useState<any[]>([]);
  // 0 = ยังไม่รู้ว่าเป็นใคร (เดิมตั้ง 2 = ทำตัวเป็นบัญชี id 2 ถ้าโหลด /me ไม่สำเร็จ)
  const [currentUserId, setCurrentUserId] = useState<number>(0);
  const [currentUserRole, setCurrentUserRole] = useState<string | undefined>(undefined);
  const [currentUserGeneration, setCurrentUserGeneration] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadGallery() {
      try {
        setLoading(true);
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
    <AppShell>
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
    </AppShell>
  );
}