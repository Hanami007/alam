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
    <div className="rounded-[32px] border border-white/10 bg-white/95 backdrop-blur-xl p-7 sm:p-8 shadow-2xl space-y-6">
      <div className="space-y-1 text-center">
        <h2 className="text-xl font-bold text-slate-900">เข้าสู่ระบบ</h2>
        <p className="text-xs text-slate-500">กรอกรหัสนักศึกษา หรือ อีเมล เพื่อเข้าใช้งานระบบ</p>
      </div>

      {/* Error Banner */}
      {(error || ssoError) && (
        <div role="alert" className="flex items-center gap-2 rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-700 font-medium animate-shake">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
          <span>{error || ssoError}</span>
        </div>
      )}
      {ssoNotice && !error && (
        <div role="status" className="flex items-start gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-800 font-medium">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
          <span>{ssoNotice}</span>
        </div>
      )}

      {/* MJU SSO — สำหรับอาจารย์เท่านั้น (ดู src/lib/sso.ts) นักศึกษา/ศิษย์เก่าใช้บัญชีของเว็บเอง */}
      {/* ใช้ <a> ไม่ใช่ <Link> เพราะเป็น route handler ที่ redirect ออกไปเว็บมหาวิทยาลัย ไม่ใช่หน้าในแอป */}
      <a
        href="/api/auth/sso/login"
        className="w-full flex items-center justify-center gap-2 rounded-2xl border-2 border-emerald-600 bg-white p-3 text-sm font-bold text-emerald-700 hover:bg-emerald-50 active:scale-[0.98] transition-all"
      >
        <ShieldCheck className="h-4 w-4" />
        <span>อาจารย์ เข้าสู่ระบบด้วย MJU SSO</span>
      </a>
      <p className="-mt-3 text-center text-[11px] text-slate-500">
        สำหรับอาจารย์ ม.แม่โจ้ ใช้บัญชีเดียวกับระบบของมหาวิทยาลัย
      </p>

      <div className="flex items-center gap-3 text-[11px] text-slate-400" aria-hidden="true">
        <span className="h-px flex-1 bg-slate-200" />
        นักศึกษา / ศิษย์เก่า
        <span className="h-px flex-1 bg-slate-200" />
      </div>

      {/* Form */}
      <form onSubmit={handleLogin} className="space-y-4">
        {/* Student ID / Email Input */}
        <div className="space-y-1.5">
          <label htmlFor="login-identifier" className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <User className="h-3.5 w-3.5 text-indigo-600" /> รหัสนักศึกษา / อีเมล
          </label>
          <div className="relative">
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
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-100 transition-all"
            />
          </div>
        </div>

        {/* Password Input */}
        <div className="space-y-1.5">
          <label htmlFor="login-password" className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-indigo-600" /> รหัสผ่าน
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
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-3 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-100 transition-all"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
              aria-pressed={showPassword}
              className="absolute right-1 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 transition-colors"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={loading}
          className="w-full mt-2 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-indigo-700 to-purple-700 p-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 hover:opacity-95 active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer"
        >
          {loading ? (
            <div className="flex items-center gap-2">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              <span>กำลังเข้าสู่ระบบ...</span>
            </div>
          ) : (
            <>
              <span>เข้าสู่ระบบ</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      {/* Register Link */}
      <div className="text-center pt-2 border-t border-slate-100">
        <p className="text-xs text-slate-500">
          ยังไม่มีบัญชีสมาชิกใช่หรือไม่?{' '}
          <Link
            href="/register"
            className="inline-flex min-h-[36px] items-center px-1 font-bold text-indigo-600 hover:text-indigo-800 underline transition-colors"
          >
            สมัครสมาชิกใหม่ที่นี่
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="relative min-h-screen w-full flex items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 p-4 sm:p-6 overflow-hidden">
      {/* Background Decorative Glows */}
      <div className="absolute -top-40 -left-40 h-96 w-96 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -right-40 h-96 w-96 rounded-full bg-purple-500/20 blur-3xl pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-full w-full max-w-4xl bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-indigo-500/10 via-transparent to-transparent pointer-events-none" />

      <div className="relative z-10 w-full max-w-md">
        {/* Brand Header */}
        <div className="text-center mb-8 space-y-2">
          <div className="inline-flex items-center justify-center h-16 w-16 rounded-3xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white shadow-xl shadow-indigo-500/30 border border-white/20 mb-2">
            <GraduationCap className="h-9 w-9" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            CS MJU CONNECT
          </h1>
          <p className="text-sm text-slate-400">
            ระบบเครือข่ายศิษย์เก่าและนักศึกษา วิทยาการคอมพิวเตอร์
          </p>
        </div>

        {/* Login Card with Suspense */}
        <Suspense
          fallback={
            <div className="rounded-[32px] border border-white/10 bg-white/95 backdrop-blur-xl p-8 shadow-2xl text-center space-y-3">
              <div className="h-8 w-8 animate-spin rounded-full border-3 border-indigo-600 border-t-transparent mx-auto" />
              <p className="text-sm text-slate-500">กำลังโหลด...</p>
            </div>
          }
        >
          <LoginForm />
        </Suspense>

        {/* Footer Note */}
        <p className="mt-6 text-center text-xs text-slate-500">
          ภาควิชาวิทยาการคอมพิวเตอร์ มหาวิทยาลัยแม่โจ้ © 2026
        </p>
      </div>
    </div>
  );
}
