'use client';

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { Button, IconTile } from '@/components/ui/primitives';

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

  // พื้น toast เป็นสีเดียวกันทุกแบบ — สถานะบอกด้วยไอคอน (สี + รูปร่าง) คู่กับข้อความ
  const toneStyle: Record<Tone, { iconClass: string; icon: typeof Info }> = {
    success: { iconClass: 'text-success-fg', icon: CheckCircle2 },
    error: { iconClass: 'text-danger-fg', icon: XCircle },
    info: { iconClass: 'text-fg-muted', icon: Info },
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
              className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-line bg-surface py-3 pl-4 pr-2 text-sm text-fg shadow-pop animate-slide-up"
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${toneStyle[t.tone].iconClass}`} aria-hidden />
              <p className="flex-1 font-medium leading-snug">{t.message}</p>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="-my-1.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
                aria-label="ปิดการแจ้งเตือน"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>

      {dialog && (
        <ModalPortal onClose={() => closeDialog(false)}>
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-overlay p-4" onClick={() => closeDialog(false)}>
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="admin-confirm-title"
              className="max-h-full w-full max-w-sm overflow-y-auto rounded-2xl bg-surface p-5 shadow-pop animate-slide-up"
              onClick={(e) => e.stopPropagation()}
            >
              <IconTile icon={AlertTriangle} tone={dialog.danger ? 'rose' : 'brand'} size="md" />
              <h3 id="admin-confirm-title" className="mt-3 text-lg font-bold text-fg">
                {dialog.title}
              </h3>
              {dialog.message && <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-fg-muted">{dialog.message}</p>}
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="secondary" onClick={() => closeDialog(false)}>
                  ยกเลิก
                </Button>
                <Button variant={dialog.danger ? 'danger' : 'primary'} autoFocus onClick={() => closeDialog(true)}>
                  {dialog.confirmLabel ?? 'ยืนยัน'}
                </Button>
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
