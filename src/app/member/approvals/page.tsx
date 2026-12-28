'use client';

import { useState, useEffect } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import {
  Users,
  CheckCircle2,
  RefreshCw,
  Shield,
  ShieldCheck,
  GraduationCap,
  MapPin,
  Clock,
  ArrowRight,
  AlertCircle,
  KeyRound,
  UserCheck,
} from 'lucide-react';
import Link from 'next/link';
import { Badge, Button, IconTile, PageHeader, buttonClass, cardClass, cx } from '@/components/ui/primitives';
import { UnlockQuestionEditor } from '@/modules/member/components/unlock-question-editor';

export default function MemberApprovalsPage() {
  const [loading, setLoading] = useState(true);
  const [batchmates, setBatchmates] = useState<any[]>([]);
  const [userGen, setUserGen] = useState<string>('');
  const [isAdmin, setIsAdmin] = useState(false);
  // หัวหน้ารุ่น (null = ไม่ได้เป็น → ไม่มีสิทธิ์ยืนยันสมาชิก/ตั้งคำถาม)
  const [leaderGeneration, setLeaderGeneration] = useState<{ id: number; label: string } | null>(null);
  const [notLeaderMessage, setNotLeaderMessage] = useState<string | null>(null);
  const [generations, setGenerations] = useState<{ id: number; label: string }[]>([]);
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  // แท็บด้านบน: ยืนยันสมาชิกใหม่ / ตั้งคำถามปลดล็อกคลังภาพ (แยกกัน ไม่ต้องเลื่อนผ่านอีกส่วน)
  const [tab, setTab] = useState<'approvals' | 'questions'>('approvals');

  async function loadData(showLoading = false) {
    if (showLoading) setLoading(true);
    try {
      const res = await fetch('/api/member/approvals');
      const data = await res.json();
      if (res.ok) {
        setBatchmates(data.pendingBatchmates || []);
        if (data.userGeneration) setUserGen(data.userGeneration);
        setIsAdmin(Boolean(data.isAdmin));
        setLeaderGeneration(data.leaderGeneration ?? null);
        setNotLeaderMessage(!data.isAdmin && !data.leaderGeneration ? data.message || null : null);
        if (data.isAdmin) {
          // แอดมินเลือกรุ่นที่จะตั้งคำถามได้ — ใช้รายชื่อรุ่นชุดเดียวกับหน้าสมัคร
          const lookup = await fetch('/api/lookup/register-data').then((r) => r.json()).catch(() => null);
          setGenerations((lookup?.generations || []).map((g: any) => ({ id: g.id, label: g.label })));
        }
      } else {
        setToast({ message: data.error || 'ไม่สามารถโหลดข้อมูลได้', type: 'error' });
      }
    } catch (err: any) {
      console.error('Error loading approvals:', err);
      setToast({ message: 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleApprove(applicantId: number, applicantName: string, action: 'approve' | 'reject' = 'approve') {
    if (
      action === 'reject' &&
      !window.confirm(`ยืนยันการปฏิเสธผู้สมัคร ${applicantName}?\nบัญชีและข้อมูลการสมัครจะถูกลบออกจากระบบทันที`)
    )
      return;
    setActionLoadingId(applicantId);
    try {
      const res = await fetch('/api/member/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicantId, action }),
      });

      const data = await res.json();
      if (res.ok) {
        setBatchmates((prev) => prev.filter((b) => b.id !== applicantId));
        setToast({
          message:
            action === 'reject'
              ? `ปฏิเสธผู้สมัคร ${applicantName} แล้ว`
              : `ยืนยันตัวตนให้ ${applicantName} สำเร็จแล้ว เพื่อนสามารถเข้าสู่ระบบได้ทันที`,
          type: 'success',
        });
        setTimeout(() => setToast(null), 4000);
      } else {
        setToast({ message: data.error || 'ไม่สามารถยืนยันตัวตนได้', type: 'error' });
        setTimeout(() => setToast(null), 4000);
      }
    } catch (err: any) {
      setToast({ message: err.message || 'เกิดข้อผิดพลาดในการส่งข้อมูล', type: 'error' });
      setTimeout(() => setToast(null), 4000);
    } finally {
      setActionLoadingId(null);
    }
  }

  return (
    <AppShell>
      <div className="animate-slide-up space-y-6 max-w-5xl mx-auto">
        {/* Floating Toast */}
        {toast && (
          <div className="fixed top-6 right-6 z-50 flex max-w-sm items-start gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-pop animate-slide-up">
            {toast.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success-fg" aria-hidden />
            ) : (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger-fg" aria-hidden />
            )}
            <span className="text-sm font-medium text-fg">{toast.message}</span>
          </div>
        )}

        {/* หัวหน้าแบบบรรทัดเดียว: ไอคอน + ชื่อหน้า · ป้ายสิทธิ์ (แอดมิน/Head) + ปุ่มรีเฟรชอยู่ขวา */}
        <PageHeader
          title="จัดการรุ่น"
          icon={Shield}
          tone="brand"
          actions={
            <>
              <Badge tone="primary">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                <span>{isAdmin ? 'ผู้ดูแลระบบ · ทุกรุ่น' : `Head ${userGen ? `(${userGen})` : ''}`}</span>
              </Badge>
              <Button variant="secondary" onClick={() => loadData(true)} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden />
                <span>รีเฟรชข้อมูล</span>
              </Button>
            </>
          }
        />

        {/* ไม่ใช่หัวหน้ารุ่น — ยืนยันสมาชิกได้เฉพาะหัวหน้ารุ่นและแอดมิน */}
        {notLeaderMessage && (
          <div className="flex items-start gap-3 rounded-card bg-warning-soft px-4 py-3 text-sm text-warning-fg">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <p>{notLeaderMessage}</p>
          </div>
        )}

        {/* แท็บ: ยืนยันสมาชิก / ตั้งคำถามปลดล็อก */}
        {!notLeaderMessage && (isAdmin || leaderGeneration) && (
          <div role="tablist" aria-label="จัดการรุ่น" className="flex gap-1 rounded-full border border-line bg-surface p-1 shadow-card">
            {(
              [
                { id: 'approvals', label: 'ยืนยันสมาชิกใหม่', short: 'ยืนยันสมาชิก', icon: UserCheck, badge: batchmates.length ? String(batchmates.length) : null },
                { id: 'questions', label: 'คำถามปลดล็อกคลังภาพ', short: 'ตั้งคำถาม', icon: KeyRound, badge: null },
              ] as const
            ).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={cx(
                    'flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-3 text-sm font-medium transition-[background-color,color,box-shadow]',
                    active ? 'bg-brand text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
                  )}
                >
                  <t.icon className="h-4 w-4 shrink-0" aria-hidden />
                  {/* มือถือใช้ชื่อสั้น ไม่ให้ตัดบรรทัดกลางคำ */}
                  <span className="whitespace-nowrap sm:hidden">{t.short}</span>
                  <span className="hidden whitespace-nowrap sm:inline">{t.label}</span>
                  {t.badge && (
                    <Badge tone="warning" className="tabular-nums">
                      {t.badge}
                    </Badge>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Content Section */}
        {!notLeaderMessage && tab === 'approvals' && (
        <div className={cx(cardClass, 'space-y-4 p-4 sm:p-5')}>
          <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
            <div className="flex min-w-0 items-center gap-3">
              <IconTile icon={Users} tone="blue" size="md" />
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-fg">
                  คำขอรอการยืนยัน
                </h2>
                <p className="text-sm text-fg-muted">
                  รายชื่อเพื่อนในรุ่นที่สมัครสมาชิกและรอการรับรอง
                </p>
              </div>
            </div>

            <Badge tone="primary" className="shrink-0 tabular-nums">{batchmates.length} รายการ</Badge>
          </div>

          {loading ? (
            <div className="space-y-3 py-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-24 animate-pulse rounded-control bg-line" />
              ))}
            </div>
          ) : batchmates.length === 0 ? (
            <div className="space-y-4 py-12 text-center">
              <IconTile icon={CheckCircle2} tone="emerald" size="lg" />
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-fg">ไม่มีคำขอรอการยืนยันในรุ่นของคุณ</h3>
                <p className="mx-auto max-w-sm text-sm text-fg-muted">
                  เพื่อนร่วมรุ่นทุกคนในรุ่นของคุณได้รับการยืนยันตัวตนเรียบร้อยแล้ว หรือยังไม่มีผู้สมัครใหม่ในรุ่นนี้
                </p>
              </div>
              <Link href="/feed" className={buttonClass('primary', 'md')}>
                <span>กลับสู่ฟีดข่าวสาร</span>
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {batchmates.map((b) => (
                <li
                  key={b.id}
                  className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-4">
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand text-base font-semibold text-on-primary"
                      aria-hidden
                    >
                      {b.name.charAt(0)}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="min-w-0 break-words text-base font-semibold text-fg">{b.name}</p>
                        <Badge tone="primary">{b.generation || 'รุ่นของคุณ'}</Badge>
                        <Badge>{b.student_status === 'alumni' ? 'ศิษย์เก่า' : 'นักศึกษาปัจจุบัน'}</Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-muted">
                        <span className="flex items-center gap-1 font-medium text-fg tabular-nums">
                          <GraduationCap className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
                          รหัสนักศึกษา: {b.student_id || '-'}
                        </span>
                        {b.province && (
                          <span className="flex items-center gap-1">
                            <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                            {b.province}
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <Clock className="h-4 w-4 shrink-0" aria-hidden />
                          สมัครเมื่อ: {new Date(b.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                    {isAdmin && (
                      <Button
                        variant="danger"
                        onClick={() => handleApprove(b.id, b.name, 'reject')}
                        disabled={actionLoadingId === b.id}
                        className="w-full sm:w-auto"
                      >
                        <AlertCircle className="h-4 w-4" aria-hidden />
                        <span>ปฏิเสธ</span>
                      </Button>
                    )}
                    <Button
                      onClick={() => handleApprove(b.id, b.name)}
                      disabled={actionLoadingId === b.id}
                      className="w-full sm:w-auto"
                    >
                      {actionLoadingId === b.id ? (
                        <>
                          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
                          <span>กำลังยืนยัน...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-4 w-4" aria-hidden />
                          <span>{isAdmin ? 'ยืนยันตัวตน' : 'ยืนยันตัวตนเพื่อนร่วมรุ่น'}</span>
                        </>
                      )}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        )}

        {/* คำถามปลดล็อกคลังภาพ — หัวหน้ารุ่น (รุ่นตัวเอง) และแอดมิน (เลือกรุ่น) */}
        {!loading && tab === 'questions' && (isAdmin || leaderGeneration) && (
          <UnlockQuestionEditor isAdmin={isAdmin} leaderGeneration={leaderGeneration} generations={generations} />
        )}
      </div>
    </AppShell>
  );
}
