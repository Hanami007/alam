'use client';

import { SelectMenu } from '@/components/ui/select-menu';
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Eraser, KeyRound, Lightbulb, Loader2, Plus, Save, Shuffle, TriangleAlert, X } from 'lucide-react';
import { ContentWarningModal, toContentWarning, type ContentWarning } from '@/components/ui/content-warning-modal';
import { IconTile, buttonClass, cardClass, cx, inputClass } from '@/components/ui/primitives';

/**
 * ตั้งคำถามปลดล็อกคลังภาพเก่าของรุ่น (/api/generation/unlock-question) — รุ่นละไม่เกิน 5 ข้อ
 * สมาชิกแต่ละคนได้สุ่ม 1 ข้อ (คนเดิมได้ข้อเดิม) ต้องตอบถูกก่อนดูภาพของรุ่น
 * - หัวหน้ารุ่น: รุ่นของตัวเอง · แอดมิน: เลือกรุ่นได้ (generations) หรือกำหนดรุ่นตายตัว (fixedGenerationLabel)
 * ใช้ทั้งในหน้าจัดการรุ่น และหน้าคลังภาพเก่า (กล่องในหน้าต่าง)
 * คำตอบที่ยอมรับใส่ได้หลายแบบ ระบบตรวจแบบไม่สนช่องว่าง ตัวพิมพ์ และจุด
 */

const SLOTS = 5;
type Draft = { question: string; answers: string[] };
const emptySlots = (): Draft[] => Array.from({ length: SLOTS }, () => ({ question: '', answers: [''] }));

export function UnlockQuestionEditor({
  isAdmin,
  leaderGeneration,
  generations = [],
  fixedGenerationLabel,
  onSaved,
  bare = false,
}: {
  isAdmin: boolean;
  leaderGeneration: { id: number; label: string } | null;
  generations?: { id: number; label: string }[];
  /** ล็อกรุ่น (ใช้ในหน้าคลังภาพ) — ไม่แสดงตัวเลือกรุ่น */
  fixedGenerationLabel?: string;
  onSaved?: (count: number) => void;
  /** ไม่มีกรอบการ์ด (วางในหน้าต่างที่มีกรอบอยู่แล้ว) */
  bare?: boolean;
}) {
  const [generationId, setGenerationId] = useState<number | null>(leaderGeneration?.id ?? null);
  const [slots, setSlots] = useState<Draft[]>(emptySlots);
  const [savedCount, setSavedCount] = useState(0);
  const [label, setLabel] = useState(fixedGenerationLabel ?? leaderGeneration?.label ?? '');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [contentWarning, setContentWarning] = useState<ContentWarning | null>(null);

  const scope = fixedGenerationLabel
    ? `generation=${encodeURIComponent(fixedGenerationLabel)}`
    : isAdmin && generationId
      ? `generationId=${generationId}`
      : '';

  const load = useCallback(async () => {
    if (isAdmin && !fixedGenerationLabel && !generationId) return;
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/generation/unlock-question${scope ? `?${scope}` : ''}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'โหลดคำถามไม่สำเร็จ');
      const qs: { question: string; acceptedAnswers: string[] }[] = data.questions ?? [];
      setSlots(emptySlots().map((empty, i) => (qs[i] ? { question: qs[i].question, answers: qs[i].acceptedAnswers.length ? qs[i].acceptedAnswers : [''] } : empty)));
      setSavedCount(qs.length);
      if (data.generationLabel) setLabel(data.generationLabel);
    } catch (err) {
      setMessage({ type: 'error', text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, [isAdmin, fixedGenerationLabel, generationId, scope]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดคำถามของรุ่นที่เลือก
    load();
  }, [load]);

  const update = (i: number, fn: (d: Draft) => Draft) => setSlots((prev) => prev.map((d, j) => (j === i ? fn(d) : d)));
  const filled = slots.filter((s) => s.question.trim()).length;

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/generation/unlock-question', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          generationId: isAdmin && !fixedGenerationLabel ? generationId : undefined,
          generation: fixedGenerationLabel,
          questions: slots.filter((s) => s.question.trim() || s.answers.some((a) => a.trim())),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const warning = toContentWarning(data);
        if (warning) {
          setContentWarning(warning);
          return;
        }
        throw new Error(data?.error || 'บันทึกไม่สำเร็จ');
      }
      const count = data.questions?.length ?? filled;
      setSavedCount(count);
      setMessage({ type: 'success', text: `บันทึก ${count} ข้อแล้ว — สมาชิกแต่ละคนจะได้สุ่ม 1 ข้อตอนปลดล็อกคลังภาพของรุ่น` });
      onSaved?.(count);
    } catch (err) {
      setMessage({ type: 'error', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={bare ? 'space-y-5' : cx(cardClass, 'space-y-5 p-4 sm:p-5')}>
      <div className="flex items-center gap-3 border-b border-line pb-4">
        <IconTile icon={KeyRound} tone="emerald" />
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-fg">คำถามปลดล็อกคลังภาพเก่า{label ? ` · ${label}` : ''}</h2>
          <p className="text-sm text-fg-muted">ตั้งได้ {SLOTS} ข้อ สมาชิกแต่ละคนจะได้สุ่ม 1 ข้อ ต้องตอบถูกก่อนดูภาพของรุ่น</p>
        </div>
      </div>

      {isAdmin && !fixedGenerationLabel && (
        <div>
          <span id="unlock-gen-label" className="mb-1.5 block text-sm font-medium text-fg">รุ่น</span>
          <SelectMenu
            aria-labelledby="unlock-gen-label"
            value={generationId != null ? String(generationId) : ''}
            onChange={(v) => setGenerationId(v ? Number(v) : null)}
            placeholder="เลือกรุ่น"
            options={generations.map((g) => ({ value: String(g.id), label: g.label }))}
          />
        </div>
      )}

      {isAdmin && !fixedGenerationLabel && !generationId ? (
        <p className="rounded-control bg-surface-2 py-6 text-center text-sm text-fg-muted">เลือกรุ่นเพื่อดูหรือตั้งคำถาม</p>
      ) : loading ? (
        <p className="flex items-center justify-center gap-2 py-6 text-sm text-fg-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> กำลังโหลด...
        </p>
      ) : (
        <div className="space-y-4">
          {savedCount === 0 ? (
            <p className="flex items-start gap-2 rounded-control bg-warning-soft px-3 py-2.5 text-sm text-warning-fg">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              รุ่นนี้ยังไม่มีคำถาม — สมาชิกยังเปิดดูคลังภาพของรุ่นนี้ไม่ได้ จนกว่าจะตั้งคำถามและคำตอบ
            </p>
          ) : (
            <div className="flex items-start gap-2 rounded-control bg-primary-soft px-3 py-2.5 text-sm text-primary-soft-fg">
              <Shuffle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                ใช้งานอยู่ {savedCount}/{SLOTS} ข้อ — แต่ละคนได้ข้อเดิมเสมอ ถ้าเปลี่ยนจำนวนข้อ บางคนจะได้ข้อใหม่
                {savedCount < SLOTS && ' · ตั้งให้ครบ 5 ข้อ คนในรุ่นจะได้คำถามต่างกัน บอกคำตอบกันยากขึ้น'}
              </span>
            </div>
          )}

          {slots.map((slot, i) => (
            <fieldset key={i} className="space-y-2.5 rounded-control bg-surface-2 p-3 sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <legend className="text-sm font-semibold text-fg">
                  ข้อ {i + 1}
                  {!slot.question.trim() && <span className="ml-1.5 font-normal text-fg-muted">ยังว่าง</span>}
                </legend>
                {(slot.question || slot.answers.some(Boolean)) && (
                  <button
                    type="button"
                    onClick={() => update(i, () => ({ question: '', answers: [''] }))}
                    className={buttonClass('ghost', 'sm', 'cursor-pointer')}
                  >
                    <Eraser className="h-3.5 w-3.5" aria-hidden /> ล้างข้อนี้
                  </button>
                )}
              </div>
              <span className="block text-xs font-medium text-fg-muted">คำถาม</span>
              <input
                type="text"
                maxLength={200}
                value={slot.question}
                onChange={(e) => update(i, (d) => ({ ...d, question: e.target.value }))}
                placeholder={i === 0 ? 'เช่น อาจารย์ที่ปรึกษาของรุ่นเราชื่ออะไร?' : 'คำถามที่คนในรุ่นเท่านั้นตอบได้'}
                aria-label={`คำถามข้อ ${i + 1}`}
                className={inputClass}
              />
              <div className="space-y-2">
                <span className="block text-xs font-medium text-fg-muted">คำตอบที่ถูกต้อง (ใส่ได้หลายแบบ)</span>
                {slot.answers.map((answer, j) => (
                  <div key={j} className="flex gap-2">
                    <input
                      type="text"
                      maxLength={100}
                      value={answer}
                      onChange={(e) => update(i, (d) => ({ ...d, answers: d.answers.map((a, k) => (k === j ? e.target.value : a)) }))}
                      placeholder={j === 0 ? 'คำตอบที่ถูกต้อง' : 'คำตอบแบบอื่นที่ยอมรับ'}
                      aria-label={`คำตอบข้อ ${i + 1} แบบที่ ${j + 1}`}
                      className={inputClass}
                    />
                    {slot.answers.length > 1 && (
                      <button
                        type="button"
                        onClick={() => update(i, (d) => ({ ...d, answers: d.answers.filter((_, k) => k !== j) }))}
                        className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-control bg-surface text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
                        title="ลบคำตอบนี้"
                        aria-label="ลบคำตอบนี้"
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </div>
                ))}
                {slot.answers.length < 10 && (
                  <button
                    type="button"
                    onClick={() => update(i, (d) => ({ ...d, answers: [...d.answers, ''] }))}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 text-sm font-medium text-link hover:underline"
                  >
                    <Plus className="h-4 w-4" aria-hidden /> เพิ่มคำตอบแบบอื่น
                  </button>
                )}
              </div>
            </fieldset>
          ))}

          <p className="flex items-start gap-1.5 text-xs text-fg-muted">
            <Lightbulb className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            ระบบตรวจคำตอบแบบไม่สนช่องว่าง ตัวพิมพ์เล็ก-ใหญ่ และจุด — ใส่คำตอบได้หลายแบบ เช่น &quot;อ.สมชาย&quot; กับ &quot;สมชาย&quot;
          </p>

          {message && (
            <p className={`flex items-start gap-1.5 text-sm ${message.type === 'success' ? 'text-success-fg' : 'text-danger-fg'}`}>
              {message.type === 'success' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
              {message.text}
            </p>
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || filled === 0}
            className={buttonClass('primary', 'md', 'cursor-pointer')}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
            บันทึกคำถาม ({filled}/{SLOTS} ข้อ)
          </button>
        </div>
      )}

      <ContentWarningModal warning={contentWarning} onClose={() => setContentWarning(null)} />
    </div>
  );
}
