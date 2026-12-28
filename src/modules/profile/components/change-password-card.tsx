'use client';

import { useState } from 'react';
import { api } from '@/lib/api-client';
import { IconTile, buttonClass, cardClass, cx, inputClass } from '@/components/ui/primitives';
import { Lock, Save, CheckCircle2, AlertCircle } from 'lucide-react';

type SaveStatus = 'idle' | 'saving' | 'success' | 'error';

/** เปลี่ยนรหัสผ่าน — ต้องยืนยันรหัสเดิม และกรอกรหัสใหม่ 2 ครั้งให้ตรงกัน */
export function ChangePasswordCard() {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [message, setMessage] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.next.length < 6) {
      setStatus('error');
      setMessage('รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
      return;
    }
    if (form.next !== form.confirm) {
      setStatus('error');
      setMessage('รหัสผ่านใหม่และการยืนยันไม่ตรงกัน');
      return;
    }
    setStatus('saving');
    setMessage('');
    try {
      await api.user.changePassword(form.current, form.next);
      setForm({ current: '', next: '', confirm: '' });
      setStatus('success');
      setMessage('เปลี่ยนรหัสผ่านแล้ว อุปกรณ์อื่นที่ล็อกอินค้างไว้จะถูกออกจากระบบ');
    } catch (err) {
      setStatus('error');
      setMessage(err instanceof Error ? err.message : 'เปลี่ยนรหัสผ่านไม่สำเร็จ');
    }
  }

  return (
    <section className={cx(cardClass, 'space-y-5 p-4 sm:p-5')}>
      <div className="flex items-center gap-3 border-b border-line pb-4">
        <IconTile icon={Lock} tone="brand" />
        <div>
          <h3 className="text-lg font-bold text-fg">เปลี่ยนรหัสผ่าน</h3>
          <p className="text-sm text-fg-muted">ต้องยืนยันรหัสผ่านปัจจุบันก่อนตั้งรหัสใหม่</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="max-w-sm space-y-4">
        {([
          ['current', 'รหัสผ่านปัจจุบัน', 'current-password'],
          ['next', 'รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)', 'new-password'],
          ['confirm', 'ยืนยันรหัสผ่านใหม่', 'new-password'],
        ] as const).map(([key, label, autoComplete]) => (
          <label key={key} className="block">
            <span className="mb-1.5 block text-sm font-medium text-fg">{label}</span>
            <input
              type="password"
              required
              autoComplete={autoComplete}
              value={form[key]}
              onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
              className={inputClass}
            />
          </label>
        ))}

        {message && (
          <p className={`flex items-start gap-1.5 text-sm ${status === 'success' ? 'text-success-fg' : 'text-danger-fg'}`}>
            {status === 'success' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={status === 'saving'}
          className={buttonClass('primary', 'md', 'cursor-pointer')}
        >
          <Save className="h-4 w-4" aria-hidden />
          {status === 'saving' ? 'กำลังบันทึก...' : 'เปลี่ยนรหัสผ่าน'}
        </button>
      </form>
    </section>
  );
}
