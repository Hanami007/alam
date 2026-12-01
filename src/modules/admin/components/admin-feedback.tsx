'use client';

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';

type Tone = 'success' | 'error' | 'info';

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  /** danger = ปุ่มยืนยันสีแดง ใช้กับการลบ/ปฏิเสธที่ย้อนกลับยาก */
  danger?: boolean;
}

interface AdminFeedback {
  notify: (message: string, tone?: Tone) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const AdminFeedbackContext = createContext<AdminFeedback | null>(null);

/**
 * แจ้งผล (toast มุมล่างขวา) และกล่องยืนยันของหน้าแอดมิน — แทน alert()/confirm() ของเบราว์เซอร์
 * ที่หน้าตาไม่เข้ากับระบบ บล็อกทั้งหน้า และบนมือถือแสดงชื่อโดเมนแทนหัวข้อ
 */
export function AdminFeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string; tone: Tone }[]>([]);
  const [dialog, setDialog] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((ok: boolean) => void) | null>(null);
  const nextIdRef = useRef(0);

  const notify = useCallback((message: string, tone: Tone = 'info') => {
    const id = ++nextIdRef.current;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), tone === 'error' ? 6000 : 3500);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    resolverRef.current?.(false);
    setDialog(options);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  function closeDialog(ok: boolean) {
    resolverRef.current?.(ok);
    resolverRef.current = null;
    setDialog(null);
  }

  const toneStyle: Record<Tone, { box: string; icon: typeof Info }> = {
    success: { box: 'border-emerald-200 bg-emerald-50 text-emerald-800', icon: CheckCircle2 },
    error: { box: 'border-rose-200 bg-rose-50 text-rose-800', icon: XCircle },
    info: { box: 'border-indigo-200 bg-white text-slate-700', icon: Info },
  };

  return (
    <AdminFeedbackContext.Provider value={{ notify, confirm }}>
      {children}

      <div className="pointer-events-none fixed inset-x-3 bottom-24 z-[70] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-6 lg:bottom-6" aria-live="polite">
        {toasts.map((t) => {
          const Icon = toneStyle[t.tone].icon;
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold shadow-lg animate-slide-up ${toneStyle[t.tone].box}`}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="flex-1 leading-snug">{t.message}</p>
              <button
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="rounded-lg p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                aria-label="ปิดการแจ้งเตือน"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {dialog && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
            onClick={() => closeDialog(false)}
          >
            <div
              role="alertdialog"
              aria-modal="true"
              className="w-full max-w-sm rounded-[28px] bg-white p-6 shadow-xl animate-slide-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ${
                  dialog.danger ? 'bg-rose-50 text-rose-600' : 'bg-indigo-50 text-indigo-600'
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-base font-extrabold text-slate-900">{dialog.title}</h3>
              {dialog.message && <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-500">{dialog.message}</p>}
              <div className="mt-5 flex justify-end gap-2">
                <button
                  onClick={() => closeDialog(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  autoFocus
                  onClick={() => closeDialog(true)}
                  className={`rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-xs cursor-pointer ${
                    dialog.danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:bg-indigo-700'
                  }`}
                >
                  {dialog.confirmLabel ?? 'ยืนยัน'}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </AdminFeedbackContext.Provider>
  );
}

/** ใช้นอก provider ได้ (เช่น component ถูกเรียกใช้เดี่ยวๆ) — ตกกลับไปใช้ alert/confirm ของเบราว์เซอร์ */
export function useAdminFeedback(): AdminFeedback {
  return (
    useContext(AdminFeedbackContext) ?? {
      notify: (message) => window.alert(message),
      confirm: async ({ title, message }) => window.confirm(message ? `${title}\n${message}` : title),
    }
  );
}
