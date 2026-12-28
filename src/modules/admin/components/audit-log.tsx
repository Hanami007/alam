'use client';

import { useState, useEffect } from 'react';
import {
  History,
  Loader2,
  UserCheck,
  UserX,
  Trash2,
  FileCheck,
  FileX,
  Trophy,
  Vote,
  ShieldCheck,
  Activity,
  Gift,
  AlertCircle,
} from 'lucide-react';
import { api } from '@/lib/api-client';
import { Button, IconTile, cardClass, cx, type TileTone } from '@/components/ui/primitives';

interface AuditLogRow {
  id: number;
  action: string;
  /** ชื่อไทยจาก ms_audit_actions — ใช้เมื่อ ACTION_INFO ไม่มีไอคอนเฉพาะของการกระทำนั้น */
  action_label: string;
  target_type: string | null;
  target_id: number | null;
  metadata: Record<string, any> | null;
  created_at: string;
  actor_name: string | null;
  target_user_name: string | null;
  target_post_title: string | null;
  target_campaign_title: string | null;
}

// สีกล่องไอคอนบอกบทบาทเท่านั้น (อนุมัติ = เขียว, ปฏิเสธ/ลบ = แดงกุหลาบ, อื่นๆ = แบรนด์/ฟ้า) — ความหมายอยู่ที่ไอคอน + ข้อความเสมอ
const TONE_SUCCESS: TileTone = 'emerald';
const TONE_DANGER: TileTone = 'rose';
const TONE_PRIMARY: TileTone = 'brand';
const TONE_NEUTRAL: TileTone = 'cyan';

const ACTION_INFO: Record<string, { label: string; icon: any; color: TileTone }> = {
  approve_user: { label: 'อนุมัติสมาชิก', icon: UserCheck, color: TONE_SUCCESS },
  reject_user: { label: 'ปฏิเสธสมาชิก', icon: UserX, color: TONE_DANGER },
  delete_user: { label: 'ลบสมาชิก', icon: Trash2, color: TONE_DANGER },
  approve_post: { label: 'อนุมัติโพสต์', icon: FileCheck, color: TONE_SUCCESS },
  reject_post: { label: 'ปฏิเสธโพสต์', icon: FileX, color: TONE_DANGER },
  delete_post: { label: 'ลบโพสต์', icon: Trash2, color: TONE_DANGER },
  delete_poll: { label: 'ลบโพล', icon: Trash2, color: TONE_DANGER },
  hof_finalize: { label: 'ประกาศผล HOF', icon: Trophy, color: TONE_PRIMARY },
  hof_create_cycle: { label: 'เปิดรอบโหวต HOF ใหม่', icon: Vote, color: TONE_PRIMARY },
  register_consent: { label: 'ยืนยันความยินยอมสมัครสมาชิก', icon: ShieldCheck, color: TONE_PRIMARY },
  // ไม่มีโค้ดบันทึกแล้ว (SSO ใช้กับอาจารย์เท่านั้น) แต่ DB ที่เคยรันโค้ด SSO ชุดแรกอาจมีบันทึกเก่าอยู่
  create_point_campaign: { label: 'แจกแต้มให้สมาชิก', icon: Gift, color: TONE_PRIMARY },
  cancel_point_campaign: { label: 'หยุดรอบแจกแต้ม', icon: Gift, color: TONE_NEUTRAL },
  sso_verified: { label: 'ยืนยันตัวตนผ่าน MJU SSO', icon: ShieldCheck, color: TONE_SUCCESS },
};
const DEFAULT_ACTION_INFO = { label: '', icon: Activity, color: TONE_NEUTRAL };

function getTargetLabel(log: AuditLogRow): string | null {
  if (log.target_user_name) return log.target_user_name;
  if (log.target_post_title) return `"${log.target_post_title}"`;
  if (log.target_campaign_title) return log.target_campaign_title;
  // สมาชิกที่ถูกลบไปแล้ว (ลบ หรือ ปฏิเสธผู้สมัคร = ลบบัญชี) join หาชื่อจาก users ไม่เจออีกต่อไป
  // — ใช้ชื่อที่บันทึกสำรองไว้ตอนลบแทน
  if ((log.action === 'delete_user' || log.action === 'reject_user') && log.metadata?.name) return log.metadata.name;
  // รอบแจกแต้ม ไม่มีเป้าหมายเดียว (target_type NULL) — ใช้ชื่อรอบ + แต้มจาก metadata
  if ((log.action === 'create_point_campaign' || log.action === 'cancel_point_campaign') && log.metadata?.title) {
    return log.metadata.points ? `"${log.metadata.title}" ${log.metadata.points} แต้ม/คน` : `"${log.metadata.title}"`;
  }
  return log.target_id ? `#${log.target_id}` : null;
}

function formatRelativeTimeTH(dateStr: string): string {
  const then = new Date(dateStr).getTime();
  if (Number.isNaN(then)) return '';
  const diffMin = Math.floor((Date.now() - then) / 60000);
  if (diffMin < 1) return 'เมื่อสักครู่';
  if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} ชั่วโมงที่แล้ว`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return 'เมื่อวานนี้';
  if (diffDay < 7) return `${diffDay} วันที่แล้ว`;
  return new Date(dateStr).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function AuditLog() {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadLogs() {
    setLoading(true);
    setError('');
    try {
      const res = await api.admin.getAuditLogs();
      setLogs(Array.isArray(res.logs) ? res.logs : []);
    } catch (err: any) {
      setError(err.message || 'โหลดประวัติการดำเนินการไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLogs();
  }, []);

  return (
    <section className={cx(cardClass, 'space-y-4 p-4 sm:p-5')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_16rem] items-start gap-3">
          <IconTile icon={History} tone="brand" size="md" />
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-lg font-bold text-fg">ประวัติการดำเนินการ</h2>
            <p className="text-sm text-fg-muted">
              บันทึกการอนุมัติ/ปฏิเสธ/ลบ ที่แอดมิน (และสมาชิกในบางกรณี) ทำในระบบ ล่าสุด 50 รายการ
            </p>
          </div>
        </div>
        <Button variant="secondary" onClick={loadLogs} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <History className="h-4 w-4" aria-hidden />}
          รีเฟรช
        </Button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger-fg">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0">{error}</span>
        </div>
      )}

      {/* รายการเต็มความกว้างการ์ด (ชดเชย padding) เพื่อให้เส้นแบ่งและแถบ hover ชนขอบ */}
      <div className="-mx-4 max-h-[520px] divide-y divide-line overflow-y-auto border-t border-line sm:-mx-5">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-fg-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            <span className="text-sm">กำลังโหลด...</span>
          </div>
        ) : logs.length === 0 ? (
          <div className="px-4 py-10 text-center sm:px-5">
            <History className="mx-auto mb-2 h-8 w-8 text-fg-muted" aria-hidden />
            <p className="text-sm text-fg-muted">ยังไม่มีประวัติการดำเนินการ</p>
          </div>
        ) : (
          logs.map((log) => {
            const info = ACTION_INFO[log.action] || { ...DEFAULT_ACTION_INFO, label: log.action_label || log.action };
            const Icon = info.icon;
            const targetLabel = getTargetLabel(log);
            return (
              <div key={log.id} className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-surface-2 sm:px-5">
                <IconTile icon={Icon} tone={info.color} size="sm" className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-fg">
                    <span className="font-medium">{log.actor_name || 'ระบบ'}</span>{' '}
                    <span className="text-fg-muted">{info.label}</span>
                    {targetLabel && <span className="font-medium"> {targetLabel}</span>}
                  </p>
                  <span className="mt-0.5 inline-block text-xs text-fg-muted">{formatRelativeTimeTH(log.created_at)}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
