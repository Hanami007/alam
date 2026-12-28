'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  GraduationCap,
  Lock,
  User,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
  ShieldCheck,
} from 'lucide-react';
import { buttonClass, cx, inputClass } from '@/components/ui/primitives';

// การ์ดหลักของหน้าเข้าสู่ระบบ: ขอบไล่สี (แบบฟอร์มติดต่อในเว็บอ้างอิง) + เงาลอย — ใช้ทั้งตอนโหลดและตอนแสดงฟอร์ม จะได้ไม่กระตุก
const entryCardClass = 'rounded-2xl border-brand shadow-pop';

/**
 * รับแค่ path ภายในเว็บเดียวกันเท่านั้น (ต้องขึ้นต้นด้วย "/" ตัวเดียว ไม่ใช่ "//" ซึ่งเบราว์เซอร์
 * ตีความเป็น protocol-relative URL ไปโดเมนอื่นได้ และห้ามมี "://" ปนอยู่) เดิมเอาค่า callbackUrl
 * จาก query string ไปใส่ router.push() ตรงๆ — ใครก็ส่งลิงก์ /login?callbackUrl=https://evil.com
 * ให้เหยื่อกดได้ พอล็อกอินสำเร็จจะโดนเด้งไปเว็บปลอมทันที (open redirect)
 */
function sanitizeCallbackUrl(value: string | null): string {
  if (!value) return '/feed';
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('://')) {
    return '/feed';
  }
  return value;
}

/** ผลที่ /api/auth/sso/callback ส่งกลับมาทาง query string (?sso_error= / ?sso=) */
const SSO_ERRORS: Record<string, string> = {
  failed: 'เข้าสู่ระบบด้วย MJU SSO ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
  not_configured: 'ระบบยังไม่ได้ตั้งค่าการเข้าสู่ระบบด้วย MJU SSO กรุณาใช้รหัสนักศึกษา/อีเมลแทน',
  rejected: 'บัญชีนี้ไม่ผ่านการอนุมัติการเข้าใช้งานระบบ กรุณาติดต่อผู้ดูแลระบบ',
  students_use_password:
    'การเข้าสู่ระบบด้วย MJU SSO ใช้ได้เฉพาะอาจารย์ นักศึกษาและศิษย์เก่ากรุณาเข้าสู่ระบบด้วยรหัสนักศึกษา/อีเมลและรหัสผ่าน หรือสมัครสมาชิก (บัญชี SSO ของนักศึกษาจะถูกลบเมื่อจบการศึกษา)',
};
const SSO_NOTICES: Record<string, string> = {
  teacher_pending:
    'ยืนยันตัวตนบุคลากรผ่าน MJU SSO แล้ว บัญชีอาจารย์ของคุณรอผู้ดูแลระบบอนุมัติ เมื่ออนุมัติแล้วกดเข้าสู่ระบบด้วย MJU SSO ได้ทันที',
};

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = sanitizeCallbackUrl(searchParams.get('callbackUrl'));
  const ssoError = SSO_ERRORS[searchParams.get('sso_error') ?? ''] ?? null;
  const ssoNotice = SSO_NOTICES[searchParams.get('sso') ?? ''] ?? null;

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!identifier.trim() || !password) {
      setError('กรุณากรอกรหัสนักศึกษา/อีเมล และรหัสผ่าน');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        setError(data?.error || 'เข้าสู่ระบบไม่สำเร็จ');
        return;
      }

      // นำทางไปยัง callbackUrl หรือหน้า feed
      router.push(callbackUrl);
      router.refresh();
    } catch (err: any) {
      setError('ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={cx(entryCardClass, 'space-y-6 p-6 sm:p-8')}>
      <div className="space-y-1 text-center">
        <h2 className="text-xl font-bold text-fg">เข้าสู่ระบบ</h2>
        <p className="text-sm text-fg-muted">กรอกรหัสนักศึกษา หรือ อีเมล เพื่อเข้าใช้งานระบบ</p>
      </div>

      {(error || ssoError) && (
        <div role="alert" className="flex items-start gap-2 rounded-control bg-danger-soft p-3 text-sm text-danger-fg">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{error || ssoError}</span>
        </div>
      )}
      {ssoNotice && !error && (
        <div role="status" className="flex items-start gap-2 rounded-control bg-success-soft p-3 text-sm text-success-fg">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{ssoNotice}</span>
        </div>
      )}

      {/* นักศึกษา / ศิษย์เก่า — ผู้ใช้ส่วนใหญ่ จึงอยู่บนสุด */}
      <form onSubmit={handleLogin} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="login-identifier" className="flex items-center gap-1.5 text-sm font-medium text-fg">
            <User className="h-4 w-4 text-fg-muted" aria-hidden /> รหัสนักศึกษา / อีเมล
          </label>
          <input
            id="login-identifier"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="กรอกรหัสนักศึกษา หรืออีเมลที่ใช้สมัคร"
            disabled={loading}
            className={inputClass}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="login-password" className="flex items-center gap-1.5 text-sm font-medium text-fg">
            <Lock className="h-4 w-4 text-fg-muted" aria-hidden /> รหัสผ่าน
          </label>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="กรอกรหัสผ่านของคุณ"
              disabled={loading}
              className={`${inputClass} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
              aria-pressed={showPassword}
              className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-fg-muted transition-colors hover:text-fg"
            >
              {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
            </button>
          </div>
        </div>

        <button type="submit" disabled={loading} className={buttonClass('primary', 'lg', 'w-full')}>
          {loading ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-on-primary border-t-transparent" aria-hidden />
              <span>กำลังเข้าสู่ระบบ...</span>
            </>
          ) : (
            <>
              <span>เข้าสู่ระบบ</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </>
          )}
        </button>
      </form>

      <p className="text-center text-sm text-fg-muted">
        ยังไม่มีบัญชีสมาชิกใช่หรือไม่?{' '}
        <Link href="/register" className="inline-flex min-h-10 items-center px-1 font-semibold text-link underline underline-offset-4">
          สมัครสมาชิกใหม่ที่นี่
        </Link>
      </p>

      <div className="flex items-center gap-3 text-xs text-fg-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        สำหรับอาจารย์
        <span className="h-px flex-1 bg-line" />
      </div>

      {/* MJU SSO — สำหรับอาจารย์เท่านั้น (ดู src/lib/sso.ts) นักศึกษา/ศิษย์เก่าใช้บัญชีของเว็บเอง */}
      {/* ใช้ <a> ไม่ใช่ <Link> เพราะเป็น route handler ที่ redirect ออกไปเว็บมหาวิทยาลัย ไม่ใช่หน้าในแอป */}
      <div className="space-y-1.5">
        <a href="/api/auth/sso/login" className={buttonClass('secondary', 'lg', 'w-full')}>
          <ShieldCheck className="h-4 w-4" aria-hidden />
          <span>อาจารย์ เข้าสู่ระบบด้วย MJU SSO</span>
        </a>
        <p className="text-center text-xs text-fg-muted">
          สำหรับอาจารย์ ม.แม่โจ้ ใช้บัญชีเดียวกับระบบของมหาวิทยาลัย
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    // ไม่ใส่พื้นทึบ (bg-canvas) ที่กล่องครอบทั้งหน้า — ให้แสงออโรร่าของ body (globals.css) ส่องผ่านได้
    <div className="relative isolate flex min-h-screen w-full items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md">
        <div className="relative mb-8 flex flex-col items-center gap-4 text-center">
          {/* แสงเรืองจางๆ หลังโลโก้ (แบบหน้าแรกเว็บอ้างอิง) — ตกแต่งล้วน */}
          <span
            aria-hidden
            className="pointer-events-none absolute -top-10 left-1/2 -z-10 h-44 w-72 -translate-x-1/2 rounded-full bg-vivid opacity-20 blur-3xl"
          />
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand text-on-primary shadow-glow-sm">
            <GraduationCap className="h-7 w-7" aria-hidden />
          </span>
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-fg">
              CSMJU<span className="text-gradient">Connect</span>
            </h1>
            <p className="text-sm text-fg-muted">ระบบเครือข่ายศิษย์เก่าและนักศึกษา วิทยาการคอมพิวเตอร์</p>
          </div>
        </div>

        <Suspense
          fallback={
            <div className={cx(entryCardClass, 'space-y-3 p-8 text-center')}>
              <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden />
              <p className="text-sm text-fg-muted">กำลังโหลด...</p>
            </div>
          }
        >
          <LoginForm />
        </Suspense>

        <p className="mt-6 text-center text-xs text-fg-muted">
          ภาควิชาวิทยาการคอมพิวเตอร์ มหาวิทยาลัยแม่โจ้ © 2026
        </p>
      </div>
    </div>
  );
}
