'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { ProfileCard } from '@/modules/profile/components/profile-card';
import { AppShell } from '@/components/layout/app-shell';
import { api } from '@/lib/api-client';
import { USER_POINTS_UPDATED_EVENT } from '@/lib/events';

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [albumCounts, setAlbumCounts] = useState<{ tagged: number; unlocked: number } | undefined>(undefined);
  const [activityLog, setActivityLog] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [lookupOptions, setLookupOptions] = useState<{ generations: any[]; provinces: any[]; careerTypes: any[] }>({
    generations: [],
    provinces: [],
    careerTypes: [],
  });

  useEffect(() => {
    fetch('/api/lookup/register-data')
      .then((r) => r.json())
      .then((data) => {
        if (data && !data.error) {
          setLookupOptions({
            generations: data.generations || [],
            provinces: data.provinces || [],
            careerTypes: data.careerTypes || [],
          });
        }
      })
      .catch(() => {});
  }, []);

  const loadProfile = useCallback(async (isSilent = false) => {
    try {
      if (!isSilent) setLoading(true);
      const [profileRes, activityRes, photosRes] = await Promise.allSettled([
        api.user.getProfile(),
        api.user.getActivity(),
        fetch('/api/user/photos').then((r) => r.json()),
      ]);

      if (profileRes.status === 'fulfilled' && profileRes.value && !profileRes.value.error) {
        const u = profileRes.value;
        setUser({
          id: u.id,
          name: u.name,
          nickname: u.nickname || '',
          student_id: u.studentId || u.student_id || '',
          email: u.email || '',
          generation: u.generation || '',
          student_status: u.studentStatus ?? u.student_status ?? 'studying',
          leader_generation: u.leaderGeneration?.label ?? null,
          expected_graduation_year: u.expectedGraduationYear ?? u.expected_graduation_year ?? null,
          generation_entry_year: u.generationEntryYear ?? null,
          generation_option_id: u.generationOptionId ?? u.generation_option_id ?? null,
          province: u.province || '',
          province_option_id: u.provinceOptionId ?? u.province_option_id ?? null,
          work_province: u.workProvince || u.work_province || '',
          work_province_id: u.workProvinceId ?? u.work_province_id ?? null,
          career_type: u.careerType || u.career_type || '',
          career_option_id: u.careerOptionId ?? u.career_option_id ?? null,
          company: u.company || '',
          position: u.position || '',
          bio: u.bio || '',
          total_points: u.totalPoints ?? u.total_points ?? 0,
          lifetime_points: u.lifetimePoints ?? u.lifetime_points ?? u.totalPoints ?? 0,
          avatar_url: u.avatarUrl || u.avatar_url || '',
          is_available_for_mentorship: Boolean(u.isAvailableForMentorship ?? u.is_available_for_mentorship),
          show_hometown_on_map: Boolean(u.showHometownOnMap ?? u.show_hometown_on_map),
          show_workplace_on_map: Boolean(u.showWorkplaceOnMap ?? u.show_workplace_on_map),
          facebook_url: u.facebookUrl ?? u.facebook_url ?? '',
          line_id: u.lineId ?? u.line_id ?? '',
          phone: u.phone ?? '',
          show_contact_on_map: Boolean(u.showContactOnMap ?? u.show_contact_on_map),
          birth_date: u.birthDate ?? u.birth_date ?? null,
          show_email: Boolean(u.showEmail),
          show_student_id: Boolean(u.showStudentId),
          show_birth_date: Boolean(u.showBirthDate),
          show_facebook: Boolean(u.showFacebook),
          show_line_id: Boolean(u.showLineId),
          // บทบาทหลัก + บทบาทที่สอง (อาจารย์/บุคลากร · ศิษย์เก่า) — src/lib/member-roles.ts
          role: u.role ?? 'alumni',
          staff_position: u.staffPosition ?? null,
          dual_role_status: u.dualRoleStatus ?? null,
          pending_student_id: u.pendingStudentId ?? null,
          has_student_id: Boolean(u.hasStudentId),
        });
      } else {
        router.replace('/login?callbackUrl=/profile');
      }

        if (activityRes.status === 'fulfilled' && Array.isArray(activityRes.value)) {
          setActivityLog(activityRes.value);
        } else {
          setActivityLog([]);
        }

        // ตัวเลขในหน้าภาพรวม — รายละเอียดอัลบั้มโหลดในแท็บ "อัลบั้มของฉัน" (MyAlbum)
        if (photosRes.status === 'fulfilled' && photosRes.value) {
          setAlbumCounts({
            tagged: photosRes.value.taggedPhotos?.length ?? 0,
            unlocked: photosRes.value.unlockedGenerations?.length ?? 0,
          });
        }
      } catch (err) {
        console.error('[ProfilePage] Error loading profile:', err);
      } finally {
        if (!isSilent) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    loadProfile();

    function handlePointsUpdated(e: Event) {
      const customEvent = e as CustomEvent<{ pointsAdded?: number }>;
      const added = customEvent.detail?.pointsAdded ?? 1;

      setUser((prev: any) => {
        if (!prev) return prev;
        return {
          ...prev,
          total_points: (prev.total_points ?? 0) + added,
          lifetime_points: (prev.lifetime_points ?? prev.total_points ?? 0) + added,
        };
      });

      // Refetch full profile and activity log quietly in background
      loadProfile(true);
    }

    window.addEventListener(USER_POINTS_UPDATED_EVENT, handlePointsUpdated);
    return () => window.removeEventListener(USER_POINTS_UPDATED_EVENT, handlePointsUpdated);
  }, [loadProfile]);

  const handleSaveProfile = useCallback(async (data: Record<string, any>) => {
    await api.user.updateProfile(data);
    await loadProfile(true);
  }, [loadProfile]);

  const handleReload = useCallback(() => loadProfile(true), [loadProfile]);

  return (
    <AppShell>
      {loading ? (
        // โครงรอโหลด: การ์ดปก (แถบไล่สี + รูปซ้อนขอบ) → แถบแท็บ → การ์ดข้อมูล 2 ใบ (ตรงกับหน้าตาจริง · ไม่มีแถวหัวหน้าที่มองเห็นแล้ว)
        <div className="mx-auto max-w-5xl space-y-6 animate-pulse" aria-hidden>
          <div className="overflow-hidden rounded-card border border-line bg-surface">
            <div className="h-24 bg-line sm:h-32" />
            <div className="flex flex-col items-center gap-3 px-4 pb-5 sm:flex-row sm:items-end sm:gap-5 sm:px-6">
              <div className="-mt-12 h-24 w-24 shrink-0 rounded-full bg-line ring-4 ring-surface sm:-mt-14 sm:h-28 sm:w-28" />
              <div className="flex w-full flex-col items-center gap-2 sm:items-start sm:pb-1">
                <div className="h-6 w-48 max-w-full rounded-control bg-line" />
                <div className="h-5 w-36 max-w-full rounded-full bg-line" />
              </div>
            </div>
          </div>
          <div className="h-24 rounded-[22px] bg-line sm:h-[54px] sm:rounded-full" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="h-72 rounded-card bg-line" />
            <div className="h-72 rounded-card bg-line" />
          </div>
        </div>
      ) : (
        <ProfileCard
          user={user}
          albumCounts={albumCounts}
          activityLog={activityLog}
          isOwner
          lookupOptions={lookupOptions}
          onSaveProfile={handleSaveProfile}
          onReload={handleReload}
        />
      )}
    </AppShell>
  );
}