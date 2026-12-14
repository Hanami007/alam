'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Eraser, KeyRound, Lightbulb, Loader2, Plus, Save, Shuffle, TriangleAlert, X } from 'lucide-react';
import { ContentWarningModal, toContentWarning, type ContentWarning } from '@/components/ui/content-warning-modal';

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

  const inputClass =
    'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100';

  return (
    <div className={bare ? 'space-y-5' : 'rounded-[32px] border border-slate-200/80 bg-white p-6 sm:p-8 shadow-xs space-y-5'}>
      <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
          <KeyRound className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900">คำถามปลดล็อกคลังภาพเก่า{label ? ` · ${label}` : ''}</h2>
          <p className="text-xs text-slate-500">ตั้งได้ {SLOTS} ข้อ สมาชิกแต่ละคนจะได้สุ่ม 1 ข้อ ต้องตอบถูกก่อนดูภาพของรุ่น</p>
        </div>
      </div>

      {isAdmin && !fixedGenerationLabel && (
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">รุ่น</span>
          <select
            value={generationId ?? ''}
            onChange={(e) => setGenerationId(e.target.value ? Number(e.target.value) : null)}
            className={inputClass}
          >
            <option value="">เลือกรุ่น</option>
            {generations.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
      )}

      {isAdmin && !fixedGenerationLabel && !generationId ? (
        <p className="rounded-2xl bg-slate-50 py-6 text-center text-xs text-slate-400">เลือกรุ่นเพื่อดูหรือตั้งคำถาม</p>
      ) : loading ? (
        <p className="flex items-center justify-center gap-2 py-6 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> กำลังโหลด...
        </p>
      ) : (
        <div className="space-y-4">
          {savedCount === 0 ? (
            <p className="flex items-start gap-1.5 rounded-xl border border-amber-100 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
              รุ่นนี้ยังไม่มีคำถาม — สมาชิกยังเปิดดูคลังภาพของรุ่นนี้ไม่ได้ จนกว่าจะตั้งคำถามและคำตอบ
            </p>
          ) : (
            <div className="flex items-start gap-1.5 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5 text-xs text-indigo-800">
              <Shuffle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                ใช้งานอยู่ {savedCount}/{SLOTS} ข้อ — แต่ละคนได้ข้อเดิมเสมอ ถ้าเปลี่ยนจำนวนข้อ บางคนจะได้ข้อใหม่
                {savedCount < SLOTS && ' · ตั้งให้ครบ 5 ข้อ คนในรุ่นจะได้คำถามต่างกัน บอกคำตอบกันยากขึ้น'}
              </span>
            </div>
          )}

          {slots.map((slot, i) => (
            <fieldset key={i} className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <legend className="text-xs font-bold text-slate-700">
                  ข้อ {i + 1}
                  {!slot.question.trim() && <span className="ml-1.5 font-normal text-slate-400">ยังว่าง</span>}
                </legend>
                {(slot.question || slot.answers.some(Boolean)) && (
                  <button
                    type="button"
                    onClick={() => update(i, () => ({ question: '', answers: [''] }))}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-rose-500"
                  >
                    <Eraser className="h-3 w-3" /> ล้างข้อนี้
                  </button>
                )}
              </div>
              <span className="block text-[11px] font-semibold text-slate-500">คำถาม</span>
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
                <span className="block text-[11px] font-semibold text-emerald-700">คำตอบที่ถูกต้อง (ใส่ได้หลายแบบ)</span>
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
                        className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 text-slate-400 hover:bg-slate-50 hover:text-rose-500"
                        title="ลบคำตอบนี้"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
                {slot.answers.length < 10 && (
                  <button
                    type="button"
                    onClick={() => update(i, (d) => ({ ...d, answers: [...d.answers, ''] }))}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    <Plus className="h-3.5 w-3.5" /> เพิ่มคำตอบแบบอื่น
                  </button>
                )}
              </div>
            </fieldset>
          ))}

          <p className="flex items-start gap-1.5 text-[11px] text-slate-500">
            <Lightbulb className="mt-px h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
            ระบบตรวจคำตอบแบบไม่สนช่องว่าง ตัวพิมพ์เล็ก-ใหญ่ และจุด — ใส่คำตอบได้หลายแบบ เช่น &quot;อ.สมชาย&quot; กับ &quot;สมชาย&quot;
          </p>

          {message && (
            <p className={`flex items-start gap-1.5 text-xs font-medium ${message.type === 'success' ? 'text-emerald-600' : 'text-rose-600'}`}>
              {message.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
              {message.text}
            </p>
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || filled === 0}
            className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            บันทึกคำถาม ({filled}/{SLOTS} ข้อ)
          </button>
        </div>
      )}

      <ContentWarningModal warning={contentWarning} onClose={() => setContentWarning(null)} />
    </div>
  );
}
