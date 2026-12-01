'use client';

import { useState } from 'react';
import { Lock, Pencil, Plus, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { FIELD_LIMITS } from '@/lib/field-limits';
import { toContentWarning, type ContentWarning } from '@/components/ui/content-warning-modal';
import { PostImagePicker } from './post-image-picker';

export interface EditablePost {
  id: number;
  title: string;
  body: string;
  category?: string;
  images?: string[];
  poll?: { question: string; options: { text: string; votes: number }[] };
}

export interface PostEditResult {
  title: string;
  body: string;
  category: string;
  images: string[];
  editedAt: string;
  pollChanged: boolean;
}

const NORMAL_CATEGORIES = ['ทั่วไป', 'กิจกรรม', 'ประชาสัมพันธ์', 'ประกาศ', 'ถาม-ตอบ'];
const POLL_CATEGORIES = ['โพลสำรวจความเห็น', 'กิจกรรม', 'ถาม-ตอบ', 'ทั่วไป'];
const MAX_POLL_OPTIONS = 6;

/**
 * แก้ไขโพสต์ของตัวเอง — ข้อความ หมวด รูป แก้ได้เสมอ
 * คำถาม/ตัวเลือกโพลแก้ได้เฉพาะตอนยังไม่มีใครโหวต (server ตรวจซ้ำ)
 */
export function PostEditDialog({
  post,
  onClose,
  onSaved,
  onContentWarning,
  adminLimits = false,
}: {
  post: EditablePost;
  /** ประกาศของแอดมินยาวได้มากกว่าโพสต์ของสมาชิก (ตรงกับตอนสร้าง) */
  adminLimits?: boolean;
  onClose: () => void;
  onSaved: (result: PostEditResult) => void;
  onContentWarning: (warning: ContentWarning) => void;
}) {
  const isPoll = Boolean(post.poll);
  const pollLocked = (post.poll?.options ?? []).some((o) => o.votes > 0);
  const [title, setTitle] = useState(post.title);
  const [body, setBody] = useState(isPoll && post.body === post.poll?.question ? '' : post.body);
  const [category, setCategory] = useState(post.category || (isPoll ? 'โพลสำรวจความเห็น' : 'ทั่วไป'));
  const [images, setImages] = useState<string[]>(post.images ?? []);
  const [question, setQuestion] = useState(post.poll?.question ?? '');
  const [options, setOptions] = useState<string[]>(post.poll?.options.map((o) => o.text) ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const titleMax = adminLimits ? FIELD_LIMITS.postTitle : FIELD_LIMITS.memberPostTitle;
  const bodyMax = adminLimits ? FIELD_LIMITS.postContent : FIELD_LIMITS.memberPostContent;
  const baseCategories = isPoll ? POLL_CATEGORIES : NORMAL_CATEGORIES;
  // หมวดเดิมที่ไม่อยู่ในรายการ (เช่น "ประกาศทางการ" ของแอดมิน) ต้องยังเลือกค้างไว้ได้
  const categories = post.category && !baseCategories.includes(post.category) ? [post.category, ...baseCategories] : baseCategories;
  const canSave = title.trim() && (isPoll ? question.trim() && options.filter((o) => o.trim()).length >= 2 : body.trim());

  async function handleSave() {
    if (!canSave || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/feed/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId: post.id,
          title,
          content: body,
          category,
          // รูปเดิมเป็น URL ของระบบ รูปที่เพิ่มใหม่เป็น data URL (ย่อแล้วใน PostImagePicker)
          keepImages: images.filter((src) => !src.startsWith('data:')),
          newImages: images.filter((src) => src.startsWith('data:')),
          poll: isPoll ? { question, options } : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        onSaved({
          title: data.post.title,
          body: data.post.body,
          category: data.post.category,
          images: data.post.images,
          editedAt: data.post.editedAt,
          pollChanged: data.post.pollChanged,
        });
        return;
      }
      const warning = toContentWarning(data);
      if (warning) onContentWarning(warning);
      else setError(data?.error || 'บันทึกไม่สำเร็จ กรุณาลองใหม่');
    } catch {
      setError('บันทึกไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ');
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    'w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50 disabled:text-slate-500';

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/40 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="post-edit-title"
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] bg-white shadow-xl animate-slide-up sm:rounded-[28px]"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 id="post-edit-title" className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Pencil className="h-4 w-4 text-indigo-500" /> แก้ไขโพสต์
            </h2>
            <button onClick={onClose} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="ปิด">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <label className="block">
              <span className="mb-1.5 flex justify-between text-xs font-bold text-slate-600">
                หัวข้อ <span className="font-normal text-slate-400">{title.length}/{titleMax}</span>
              </span>
              <input value={title} maxLength={titleMax} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
            </label>

            {isPoll && (
              <div className="space-y-2 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-bold text-indigo-700">
                  โพล
                  {pollLocked && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                      <Lock className="h-3 w-3" /> มีคนโหวตแล้ว แก้คำถามและตัวเลือกไม่ได้
                    </span>
                  )}
                </p>
                <input
                  value={question}
                  disabled={pollLocked}
                  maxLength={FIELD_LIMITS.pollQuestion}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="คำถามของโพล"
                  className={inputClass}
                />
                {options.map((opt, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      value={opt}
                      disabled={pollLocked}
                      maxLength={FIELD_LIMITS.pollOption}
                      onChange={(e) => setOptions((prev) => prev.map((o, j) => (j === i ? e.target.value : o)))}
                      placeholder={`ตัวเลือกที่ ${i + 1}`}
                      className={inputClass}
                    />
                    {!pollLocked && options.length > 2 && (
                      <button
                        onClick={() => setOptions((prev) => prev.filter((_, j) => j !== i))}
                        className="shrink-0 rounded-full p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                        aria-label={`ลบตัวเลือกที่ ${i + 1}`}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
                {!pollLocked && options.length < MAX_POLL_OPTIONS && (
                  <button
                    onClick={() => setOptions((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-700"
                  >
                    <Plus className="h-3.5 w-3.5" /> เพิ่มตัวเลือก
                  </button>
                )}
              </div>
            )}

            <label className="block">
              <span className="mb-1.5 flex justify-between text-xs font-bold text-slate-600">
                {isPoll ? 'รายละเอียดเพิ่มเติม (ไม่บังคับ)' : 'เนื้อหา'}
                <span className="font-normal text-slate-400">{body.length}/{bodyMax}</span>
              </span>
              <textarea
                value={body}
                rows={4}
                maxLength={bodyMax}
                onChange={(e) => setBody(e.target.value)}
                className={`${inputClass} resize-none`}
              />
            </label>

            <div>
              <p className="mb-1.5 text-xs font-bold text-slate-600">หมวดหมู่</p>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setCategory(cat)}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                      category === cat ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <PostImagePicker images={images} onChange={setImages} disabled={saving} />

            {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">{error}</p>}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3.5">
            <button onClick={onClose} className="rounded-full px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100">
              ยกเลิก
            </button>
            <button
              onClick={handleSave}
              disabled={!canSave || saving}
              className="rounded-full bg-indigo-600 px-5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-40"
            >
              {saving ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข'}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
