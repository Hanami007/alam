'use client';

import { useState, useEffect, use } from 'react';
import { useParams } from 'next/navigation';
import { ProfileCard } from '@/modules/profile/components/profile-card';
import { AppShell } from '@/components/layout/app-shell';

export default function DynamicMemberProfilePage() {
  const params = useParams();
  const requestedId = params?.id as string;

  const [user, setUser] = useState<any>(null);
  const [activityLog, setActivityLog] = useState<any[]>([]);
  const [isOwner, setIsOwner] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadProfile() {
      if (!requestedId) return;
      try {
        setLoading(true);
        const profileUrl = `/api/user/profile?id=${requestedId}`;
        const activityUrl = `/api/user/activity?id=${requestedId}`;
        // อัลบั้มรูปเป็นของส่วนตัว (/api/user/photos ให้ดูเฉพาะของตัวเอง) — หน้านี้ไม่แสดง
        const [profileRes, activityRes] = await Promise.allSettled([
          fetch(profileUrl).then((r) => r.json()),
          fetch(activityUrl).then((r) => r.json()),
        ]);

        if (profileRes.status === 'fulfilled' && profileRes.value && !profileRes.value.error) {
          const u = profileRes.value;
          setIsOwner(Boolean(u.isOwner));
          setUser({
            id: u.id,
            name: u.name,
            student_id: u.studentId || u.student_id,
            email: u.email,
            generation: u.generation,
            province: u.province,
            work_province: u.workProvince || u.work_province,
            career_type: u.careerType || u.career_type,
            company: u.company,
            position: u.position,
            bio: u.bio,
            student_status: u.studentStatus || u.student_status || 'alumni',
            leader_generation: u.leaderGeneration?.label ?? null,
            total_points: u.totalPoints ?? u.total_points ?? 0,
            lifetime_points: u.lifetimePoints ?? u.lifetime_points ?? u.totalPoints ?? 0,
            avatar_url: u.avatarUrl || u.avatar_url || '',
            facebook_url: u.facebookUrl ?? u.facebook_url ?? '',
            line_id: u.lineId ?? u.line_id ?? '',
            // ป้ายบทบาท — API ส่งให้คนอื่นเฉพาะที่แอดมินยืนยันแล้ว (redactPrivateFields)
            role: u.role,
            staff_position: u.staffPosition ?? null,
            dual_role_status: u.dualRoleStatus ?? null,
            has_student_id: Boolean(u.hasStudentId),
          });
        } else {
          setUser(null);
        }

        if (activityRes.status === 'fulfilled') {
          const actData = activityRes.value;
          if (Array.isArray(actData)) {
            setActivityLog(actData);
          } else {
            setActivityLog([]);
          }
        } else {
          setActivityLog([]);
        }
      } catch (err) {
        console.error('[DynamicProfilePage] Error loading profile:', err);
      } finally {
        setLoading(false);
      }
    }

    loadProfile();
  }, [requestedId]);

  return (
    <AppShell>
      {loading ? (
        <div className="space-y-6 animate-pulse">
          <div className="h-64 rounded-3xl bg-slate-200/70" />
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.3fr] gap-6">
            <div className="h-56 rounded-3xl bg-slate-200/70" />
            <div className="h-56 rounded-3xl bg-slate-200/70" />
          </div>
        </div>
      ) : (
        <ProfileCard
          user={user}
          activityLog={activityLog}
          isOwner={isOwner}
        />
      )}
    </AppShell>
  );
}
