'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AdminDashboard } from '@/modules/admin/components/admin-dashboard';
import { AppShell } from '@/components/layout/app-shell';
import { api } from '@/lib/api-client';
import { ShieldAlert, Lock, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { Card, IconTile, buttonClass } from '@/components/ui/primitives';

export default function AdminPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function checkAuth() {
      try {
        setLoading(true);
        const meRes = await api.auth.me().catch(() => null);
        if (meRes?.user) {
          setCurrentUser(meRes.user);
          if (meRes.user.role !== 'admin') {
            router.replace('/feed');
          }
        } else {
          setCurrentUser(null);
          router.replace('/login?callbackUrl=/admin');
        }
      } catch (err) {
        console.error('[AdminPage] Error checking user:', err);
        setCurrentUser(null);
        router.replace('/feed');
      } finally {
        setLoading(false);
      }
    }

    checkAuth();
  }, [router]);

  if (loading) {
    return (
      <AppShell>
        <div className="space-y-6 animate-pulse">
          {/* โครงแถวปุ่มชิดขวา ให้ตรงกับ PageHeader ที่จะขึ้นจริง (ไม่มีชื่อหน้าบนจอแล้ว มีแต่ปุ่มรีเฟรช) */}
          <div className="flex justify-end">
            <div className="h-10 w-28 rounded-full bg-line" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-32 rounded-card bg-line" />
            ))}
          </div>
        </div>
      </AppShell>
    );
  }

  if (!currentUser) {
    return (
      <AppShell>
        <Card className="mx-auto my-12 max-w-lg space-y-4 p-8 text-center">
          <IconTile icon={Lock} tone="amber" size="lg" />
          <h2 className="text-xl font-bold text-fg">กรุณาเข้าสู่ระบบ</h2>
          <p className="text-sm text-fg-muted leading-relaxed">
            หน้านี้สงวนไว้สำหรับผู้ดูแลระบบ (Admin) เท่านั้น กรุณาเข้าสู่ระบบด้วยบัญชีแอดมินเพื่อเข้าใช้งาน
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link href="/feed" className={buttonClass('secondary', 'md')}>
              กลับหน้าหลัก
            </Link>
            <Link href="/login?callbackUrl=/admin" className={buttonClass('primary', 'md')}>
              เข้าสู่ระบบ
            </Link>
          </div>
        </Card>
      </AppShell>
    );
  }

  if (currentUser && currentUser.role !== 'admin') {
    return (
      <AppShell>
        <Card className="mx-auto my-12 max-w-lg space-y-4 p-8 text-center">
          <IconTile icon={ShieldAlert} tone="rose" size="lg" />
          <h2 className="text-xl font-bold text-fg">ไม่มีสิทธิ์เข้าถึงหน้านี้</h2>
          <p className="text-sm text-fg-muted leading-relaxed">
            หน้านี้สงวนไว้สำหรับผู้ดูแลระบบ (Admin) เท่านั้น บัญชีของคุณคือ <span className="font-medium text-fg">{currentUser.name}</span> (สถานะ: {currentUser.role})
          </p>
          <Link href="/feed" className={buttonClass('primary', 'md')}>
            กลับสู่หน้าหลัก
          </Link>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <AdminDashboard />
    </AppShell>
  );
}