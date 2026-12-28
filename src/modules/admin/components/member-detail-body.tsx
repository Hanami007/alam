'use client';

import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import {
  BadgeCheck,
  Briefcase,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  Phone,
  Quote,
  UserCog,
} from 'lucide-react';
import { api } from '@/lib/api-client';
import { sizedSrc } from '@/lib/image-src';
import { isAlsoAlumni, staffBadge } from '@/lib/member-roles';
import { formatPhone } from '@/lib/phone';
import { displayFacebook, displayLineId, facebookProfileUrl, lineAddFriendUrl } from '@/lib/contact-fields';
import { FacebookIcon, LineIcon } from '@/components/ui/brand-icons';
import { Badge, cx } from '@/components/ui/primitives';
import type { MemberDetail } from '@/modules/admin/services/member-detail.service';
import type { AdminMember } from './member-list';

/**
 * เนื้อหาป๊อปอัปรายละเอียดสมาชิก (แอดมิน) — แสดงข้อมูลจากรายชื่อทันที แล้วเติมรายละเอียดจาก
 * GET /api/admin/users/detail (ติดต่อ การศึกษา การทำงาน ความเป็นส่วนตัว บัญชี)
 * เจ้าของเว็บขอ "ข้อมูลที่แอดมินกดดูหลังบ้านขอเยอะและละเอียดกว่านี้" (28 ธ.ค. 2569)
 * ไม่แสดงแต้ม/เลเวล/สถิติกิจกรรม/ใช้งานล่าสุด/ประวัติการกระทำ — เจ้าของเว็บให้เอาออก กันการประเมินพฤติกรรมผู้ใช้
 * สถานะการศึกษา/Head/บทบาทที่สอง ใช้ค่าจาก member (prop) เพราะแอดมินแก้ได้ในป๊อปอัปนี้และต้องเห็นค่าใหม่ทันที
 * บทบาทรวม (1 คนเป็นได้ทั้งอาจารย์/บุคลากร และศิษย์เก่า) คำนวณด้วย src/lib/member-roles.ts แบบเดียวกับรายชื่อสมาชิก
 */

/** แคชต่อหน้า — เปิดคนเดิมซ้ำไม่ต้องรอโหลด (ค่าที่แก้ในป๊อปอัปมาจาก prop อยู่แล้ว) */
const detailCache = new Map<number, MemberDetail>();

const STATUS_LABEL: Record<string, string> = { approved: 'อนุมัติแล้ว', pending: 'รออนุมัติ', rejected: 'ปฏิเสธแล้ว' };

function formatDate(value: string | null | undefined, withTime = false): string | null {
  if (!value) return null;
  const d = new Date(value.length === 10 ? `${value}T00:00:00+07:00` : value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

function Section({
  icon: Icon,
  title,
  children,
  className,
}: {
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx('min-w-0', className)}>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-fg">
        <Icon className="h-4 w-4 shrink-0 text-link" aria-hidden />
        {title}
      </h3>
      {children}
    </section>
  );
}

/** แถวข้อมูล: ป้าย + ค่า · ค่าว่าง = "ไม่ได้กรอก" · ยังโหลดอยู่ = "กำลังโหลด…" */
function Row({ label, value, loading }: { label: string; value: ReactNode; loading?: boolean }) {
  const empty = value === null || value === undefined || value === '';
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 last:border-b-0">
      <dt className="shrink-0 text-xs text-fg-muted">{label}</dt>
      <dd className={cx('min-w-0 break-words text-right text-sm', empty ? 'text-fg-subtle' : 'font-medium text-fg')}>
        {empty ? (loading ? 'กำลังโหลด…' : 'ไม่ได้กรอก') : value}
      </dd>
    </div>
  );
}

function Toggle({ label, on }: { label: string; on: boolean }) {
  return (
    <li className="flex items-center justify-between gap-2 py-1 text-sm">
      <span className="text-fg">{label}</span>
      <span className={cx('inline-flex shrink-0 items-center gap-1 text-xs font-medium', on ? 'text-success-fg' : 'text-fg-muted')}>
        {on ? <Eye className="h-3.5 w-3.5" aria-hidden /> : <EyeOff className="h-3.5 w-3.5" aria-hidden />}
        {on ? 'แสดง' : 'ซ่อน'}
      </span>
    </li>
  );
}

export function MemberDetailBody({ member }: { member: AdminMember }) {
  const [loaded, setLoaded] = useState<{ id: number; detail: MemberDetail | null; error: string | null } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (reloadKey === 0 && detailCache.has(member.id)) return; // ใช้ของในแคชตอน render
    const ctrl = new AbortController();
    api.admin
      .getMemberDetail(member.id, { signal: ctrl.signal })
      .then((res) => {
        detailCache.set(member.id, res.member);
        setLoaded({ id: member.id, detail: res.member, error: null });
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setLoaded({ id: member.id, detail: null, error: err?.message || 'โหลดรายละเอียดไม่สำเร็จ' });
      });
    return () => ctrl.abort();
  }, [member.id, reloadKey]);

  const fromState = loaded?.id === member.id ? loaded : null;
  const d = fromState?.detail ?? (fromState ? null : detailCache.get(member.id) ?? null);
  const error = fromState?.error ?? null;
  const loading = !d && !error;

  const facebook = displayFacebook(d?.facebookUrl);
  const line = displayLineId(d?.lineId);
  const isStudying = member.studentStatus === 'studying';
  const work = d ? [d.workLocation, d.workCountry && d.workCountry !== 'ไทย' ? d.workCountry : null].filter(Boolean).join(', ') : null;
  const hometown = d ? [d.hometown, d.hometownRegion ? `ภาค${d.hometownRegion}` : null].filter(Boolean).join(' · ') : member.province;

  // บทบาทที่สองนับเฉพาะที่แอดมินยืนยันแล้ว (staffBadge/isAlsoAlumni) · prop ไม่มีฟิลด์ (undefined) → ใช้ค่าจาก detail
  const roles = {
    role: member.role,
    staffPosition: member.staffPosition !== undefined ? member.staffPosition : d?.staffPosition,
    dualRoleStatus: member.dualRoleStatus !== undefined ? member.dualRoleStatus : d?.dualRoleStatus,
    hasStudentId: Boolean(member.studentId),
  };
  const isAdmin = member.role === 'admin';
  const staff = isAdmin ? null : staffBadge(roles);
  // สายศิษย์ (มีรุ่น): สมาชิก role alumni + อาจารย์ที่ผูกรหัสแล้ว · แอดมินใช้ studentStatus ตามเดิม
  const studentLine = isAdmin || isAlsoAlumni(roles);
  const studentLabel = isStudying ? 'ศิษย์ปัจจุบัน' : 'ศิษย์เก่า';
  /** ป้ายประเภทรวม เช่น "อาจารย์ · ศิษย์เก่า" (ตรงกับป้ายในรายชื่อสมาชิก) */
  const typeLabel = isAdmin ? 'แอดมิน' : [staff, studentLine ? studentLabel : null].filter(Boolean).join(' · ') || 'สมาชิก';
  /** บัญชีหลัก + บทบาทที่สองที่ยืนยันแล้ว เช่น "สมาชิก · บุคลากร" / "อาจารย์ · ศิษย์เก่า" */
  const systemRole = isAdmin
    ? 'แอดมิน'
    : member.role === 'teacher'
      ? [staff, studentLine ? 'ศิษย์เก่า' : null].filter(Boolean).join(' · ')
      : ['สมาชิก', staff].filter(Boolean).join(' · ');
  const educationStatus = studentLine ? studentLabel : 'ไม่ได้ผูกรหัสนักศึกษา';

  return (
    <div className="space-y-5">
      {/* หัว: รูป ชื่อ ป้ายสถานะ */}
      <div className="flex flex-col items-center gap-3 pt-2 text-center sm:flex-row sm:items-center sm:pr-10 sm:text-left">
        {member.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={sizedSrc(member.avatarUrl, 80)}
            alt={member.name}
            width={80}
            height={80}
            decoding="async"
            className="h-20 w-20 shrink-0 rounded-full bg-surface-2 object-cover"
          />
        ) : (
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-primary-soft text-2xl font-semibold text-primary-soft-fg">
            {member.name?.charAt(0) || '?'}
          </div>
        )}
        <div className="min-w-0">
          <h2 id="member-detail-title" className="break-words text-lg font-bold text-fg">
            {member.name}
            {d?.nickname && <span className="font-normal text-fg-muted"> ({d.nickname})</span>}
          </h2>
          <p className="mt-0.5 text-sm tabular-nums text-fg-muted">
            {member.studentId || 'ไม่ระบุรหัสนักศึกษา'} · ID ระบบ #{member.id}
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-1.5 sm:justify-start">
            <Badge tone={isAdmin ? 'primary' : 'neutral'}>{typeLabel}</Badge>
            <Badge tone={member.status === 'approved' ? 'success' : member.status === 'pending' ? 'warning' : 'danger'}>
              {STATUS_LABEL[member.status] ?? member.status}
            </Badge>
            {member.generation && <Badge tone="primary">{member.generation}</Badge>}
            {member.isGenerationLeader && <Badge tone="warning">Head</Badge>}
            {d?.ssoLinked && (
              <Badge tone="success">
                <BadgeCheck className="h-3 w-3" aria-hidden /> MJU SSO
              </Badge>
            )}
          </div>
        </div>
      </div>

      {d?.bio && (
        <p className="flex gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-sm italic text-fg">
          <Quote className="mt-0.5 h-4 w-4 shrink-0 text-link" aria-hidden />
          <span className="min-w-0 whitespace-pre-line break-words">{d.bio}</span>
        </p>
      )}

      {loading && (
        <p className="flex items-center gap-2 text-xs text-fg-muted" role="status">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> กำลังโหลดรายละเอียด…
        </p>
      )}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-danger-soft px-3 py-2" role="alert">
          <p className="text-sm font-medium text-danger-fg">โหลดรายละเอียดไม่สำเร็จ: {error}</p>
          <button
            type="button"
            onClick={() => {
              setLoaded(null);
              setReloadKey((k) => k + 1);
            }}
            className="min-h-8 cursor-pointer rounded-full px-3 text-sm font-semibold text-danger-fg underline underline-offset-2"
          >
            ลองใหม่
          </button>
        </div>
      )}

      <div className="grid gap-x-8 gap-y-5 border-t border-line pt-4 sm:grid-cols-2">
        <Section icon={Mail} title="ข้อมูลติดต่อ">
          <dl>
            <Row
              label="อีเมล"
              value={member.email ? <a href={`mailto:${member.email}`} className="text-link hover:underline">{member.email}</a> : null}
            />
            <Row
              label="เบอร์โทร (แอดมินเท่านั้น)"
              value={
                member.phone ? (
                  <a href={`tel:${member.phone}`} className="inline-flex items-center gap-1 tabular-nums text-link hover:underline">
                    <Phone className="h-3.5 w-3.5" aria-hidden /> {formatPhone(member.phone)}
                  </a>
                ) : null
              }
            />
            <Row
              label="Facebook"
              loading={loading}
              value={
                facebook ? (
                  <a href={facebookProfileUrl(facebook)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-link hover:underline">
                    <FacebookIcon className="h-4 w-4 shrink-0" /> {facebook}
                  </a>
                ) : null
              }
            />
            <Row
              label="LINE"
              loading={loading}
              value={
                line ? (
                  <a href={lineAddFriendUrl(line)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-link hover:underline">
                    <LineIcon className="h-4 w-4 shrink-0" /> {line}
                  </a>
                ) : null
              }
            />
          </dl>
        </Section>

        <Section icon={GraduationCap} title="การศึกษา">
          <dl>
            <Row label="รุ่น" value={member.generation} />
            <Row label="สถานะการศึกษา" value={educationStatus} />
            <Row label="ปีที่เข้าศึกษา" loading={loading} value={d?.admissionYear ? `พ.ศ. ${d.admissionYear}` : null} />
            <Row label="ปีที่คาดว่าจบ" loading={loading} value={d?.expectedGraduationYear ? `พ.ศ. ${d.expectedGraduationYear}` : null} />
            <Row label="วันเกิด" loading={loading} value={formatDate(d?.birthDate)} />
          </dl>
        </Section>

        <Section icon={Briefcase} title="การทำงาน">
          <dl>
            <Row label="บริษัท / หน่วยงาน" value={member.company} />
            <Row label="ตำแหน่ง" value={member.position} />
            <Row label="สายงาน" value={member.careerType} />
            <Row label="ที่ทำงาน" loading={loading} value={work} />
            <Row label="บ้านเกิด" value={hometown} />
            <Row label="ยินดีให้คำแนะนำรุ่นน้อง" loading={loading} value={d ? (d.mentorship ? 'ยินดี' : 'ไม่ได้เปิด') : null} />
          </dl>
        </Section>

        <Section icon={Lock} title="ความเป็นส่วนตัว (สิ่งที่สมาชิกคนอื่นเห็น)">
          {d ? (
            <ul className="divide-y divide-line">
              <Toggle label="อีเมล" on={d.privacy.showEmail} />
              <Toggle label="วันเกิด" on={d.privacy.showBirthDate} />
              <Toggle label="รหัสนักศึกษา" on={d.privacy.showStudentId} />
              <Toggle label="Facebook" on={d.privacy.showFacebook} />
              <Toggle label="LINE" on={d.privacy.showLineId} />
              <Toggle label="หมุดบ้านเกิดบนแผนที่" on={d.privacy.showHometownOnMap} />
              <Toggle label="หมุดที่ทำงานบนแผนที่" on={d.privacy.showWorkplaceOnMap} />
              <Toggle label="ช่องทางติดต่อบนแผนที่" on={d.privacy.showContactOnMap} />
              <Toggle label="การ์ดในหนังสือรุ่น" on={d.yearbookPublished} />
            </ul>
          ) : (
            <p className="text-sm text-fg-subtle">{loading ? 'กำลังโหลด…' : '—'}</p>
          )}
        </Section>

        <Section icon={UserCog} title="บัญชี" className="sm:col-span-2">
          <dl className="grid gap-x-8 sm:grid-cols-2">
            <div>
              <Row label="สมัครเมื่อ" value={formatDate(d?.createdAt ?? member.createdAt, true)} />
              <Row label="บทบาทในระบบ" value={systemRole} />
            </div>
            <div>
              <Row label="เชื่อม MJU SSO" loading={loading} value={d ? (d.ssoLinked ? 'เชื่อมแล้ว' : 'ยังไม่เชื่อม') : null} />
              <Row
                label="ยืนยันตัวตนล่าสุด"
                loading={loading}
                value={
                  d
                    ? d.verification
                      ? `${STATUS_LABEL[d.verification.status] ?? d.verification.status}${d.verification.decidedAt ? ` · ${formatDate(d.verification.decidedAt)}` : ''}`
                      : 'ไม่มีบันทึก'
                    : null
                }
              />
            </div>
          </dl>
        </Section>
      </div>
    </div>
  );
}
