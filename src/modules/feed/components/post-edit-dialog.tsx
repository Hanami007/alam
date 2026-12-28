'use client';

import { useState } from 'react';
import { Lock, Pencil, Plus, X } from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { FIELD_LIMITS } from '@/lib/field-limits';
import { toContentWarning, type ContentWarning } from '@/components/ui/content-warning-modal';
import { PostImagePicker } from './post-image-picker';
import { POST_AUDIENCES, type PostAudience } from '../audience';
import { Badge, Button, IconTile, cx, inputClass, type BadgeTone } from '@/components/ui/primitives';

/* ── หมวดโพสต์: สีป้าย (ใช้ร่วมกับ feed-list) ── */
// ตกแต่งเท่านั้น — ชื่อหมวดยังเป็นข้อความกำกับเสมอ (สีไม่ใช่สัญญาณเดียว) · หมวดที่ไม่รู้จักใช้ป้ายสีกลาง
// ไม่ใส่อีโมจิหน้าชื่อหมวด — เจ้าของเว็บบอกว่าดูเหมือน AI เจน
const CATEGORY_STYLE: Record<string, { tone: BadgeTone }> = {
  ทั่วไป: { tone: 'neutral' },
  กิจกรรม: { tone: 'success' },
  ประชาสัมพันธ์: { tone: 'accent' },
  ประกาศ: { tone: 'warning' },
  ประกาศทางการ: { tone: 'warning' },
  กิจกรรมศิษย์เก่า: { tone: 'success' },
  รับสมัครงาน: { tone: 'accent' },
  ทุนการศึกษา: { tone: 'primary' },
  'ถาม-ตอบ': { tone: 'primary' },
  ฝึกงาน: { tone: 'accent' },
  โพลสำรวจความเห็น: { tone: 'primary' },
};

export function categoryStyle(category: string): { tone: BadgeTone } {
  return CATEGORY_STYLE[category] ?? { tone: 'neutral' };
}

/** ชิปตัวเลือกในฟอร์ม (หมวดหมู่, แต้มต่อโหวต) — อันที่เลือกใช้สถานะแบบเบา primary-soft ไม่แย่งความเด่นจากปุ่มหลัก */
export function choiceChipClass(active: boolean, extra?: string) {
  return cx(
    'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors',
    active
      ? 'border-primary bg-primary-soft font-semibold text-primary-soft-fg'
      : 'border-line font-medium text-fg-muted hover:bg-surface-2 hover:text-fg',
    extra,
  );
}

export interface EditablePost {
  /** โพสต์หรือโพล (คนละตาราง) — ส่ง postId / pollId ให้ถูกชนิด */
  kind?: 'post' | 'poll';
  id: number;
  title: string;
  body: string;
  category?: string;
  images?: string[];
  poll?: { question: string; options: { text: string; votes: number }[] };
  audience?: PostAudience;
}

export interface PostEditResult {
  title: string;
  body: string;
  category: string;
  images: string[];
  editedAt: string;
  audience: PostAudience;
  pollChanged: boolean;
}

// ต้องตรงกับ ms_post_categories (FK) — "ฝึกงาน" มาจาก migration 1750000065000
const NORMAL_CATEGORIES = ['ทั่วไป', 'กิจกรรม', 'ประชาสัมพันธ์', 'ประกาศ', 'ถาม-ตอบ', 'ฝึกงาน'];
const POLL_CATEGORIES = ['โพลสำรวจความเห็น', 'กิจกรรม', 'ถาม-ตอบ', 'ฝึกงาน', 'ทั่วไป'];
// หมวดเฉพาะแอดมิน (ms_post_categories.admin_only) — แอดมินโพสต์/แก้ประกาศจากหน้าวอลล์ได้เลย
const ADMIN_CATEGORIES = ['ประกาศทางการ', 'กิจกรรมศิษย์เก่า', 'รับสมัครงาน', 'ทุนการศึกษา'];
const MAX_POLL_OPTIONS = 6;

/**
 * แก้ไขโพสต์/โพลของตัวเอง — ข้อความ หมวด รูป แก้ได้เสมอ
 * โพล: หัวข้อคือคำถาม (ช่องเดียว) คำถาม/ตัวเลือกแก้ได้เฉพาะตอนยังไม่มีใครโหวต (server ตรวจซ้ำ)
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
  const isPoll = post.kind === 'poll' || Boolean(post.poll);
  const pollLocked = (post.poll?.options ?? []).some((o) => o.votes > 0);
  const [title, setTitle] = useState(post.title);
  const [body, setBody] = useState(isPoll && post.body === post.poll?.question ? '' : post.body);
  const [category, setCategory] = useState(post.category || (isPoll ? 'โพลสำรวจความเห็น' : 'ทั่วไป'));
  const [audience, setAudience] = useState<PostAudience>(post.audience ?? 'all');
  const [images, setImages] = useState<string[]>(post.images ?? []);
  const [options, setOptions] = useState<string[]>(post.poll?.options.map((o) => o.text) ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const titleMax = adminLimits ? FIELD_LIMITS.postTitle : FIELD_LIMITS.memberPostTitle;
  const bodyMax = adminLimits ? FIELD_LIMITS.postContent : FIELD_LIMITS.memberPostContent;
  const baseCategories = isPoll ? POLL_CATEGORIES : adminLimits ? [...NORMAL_CATEGORIES, ...ADMIN_CATEGORIES] : NORMAL_CATEGORIES;
  // หมวดเดิมที่ไม่อยู่ในรายการ (เช่น "ประกาศทางการ" ของแอดมิน) ต้องยังเลือกค้างไว้ได้
  const categories = post.category && !baseCategories.includes(post.category) ? [post.category, ...baseCategories] : baseCategories;
  const canSave = title.trim() && (isPoll ? options.filter((o) => o.trim()).length >= 2 : body.trim());

  async function handleSave() {
    if (!canSave || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/feed/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isPoll ? { pollId: post.id } : { postId: post.id }),
          title,
          content: body,
          category,
          // รูปเดิมเป็น URL ของระบบ รูปที่เพิ่มใหม่เป็น data URL (ย่อแล้วใน PostImagePicker)
          keepImages: images.filter((src) => !src.startsWith('data:')),
          newImages: images.filter((src) => src.startsWith('data:')),
          poll: isPoll ? { question: title, options } : undefined,
          // กลุ่มผู้อ่านแก้ได้เฉพาะโพสต์ของแอดมิน — สมาชิกไม่ส่ง (= คงเดิม)
          ...(adminLimits ? { audience } : {}),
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
          audience: data.post.audience ?? 'all',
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

  return (
    <ModalPortal onClose={onClose}>
      <div className="fixed inset-0 z-[60] flex items-end justify-center bg-overlay sm:items-center sm:p-4" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="post-edit-title"
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-pop animate-slide-up sm:rounded-2xl"
        >
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 id="post-edit-title" className="flex items-center gap-2.5 text-lg font-bold text-fg">
              <IconTile icon={Pencil} tone="brand" size="sm" /> {isPoll ? 'แก้ไขโพล' : 'แก้ไขโพสต์'}
            </h2>
            <button onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg" aria-label="ปิด">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <label className="block">
              <span className="mb-1.5 flex justify-between text-sm font-medium text-fg">
                {isPoll ? 'คำถามของโพล' : 'หัวข้อ'} <span className="text-xs font-normal tabular-nums text-fg-muted">{title.length}/{titleMax}</span>
              </span>
              <input
                value={title}
                maxLength={titleMax}
                disabled={isPoll && pollLocked}
                onChange={(e) => setTitle(e.target.value)}
                className={inputClass}
              />
            </label>

            {isPoll && (
              <div className="space-y-2">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg">
                  ตัวเลือกโพล
                  {pollLocked && (
                    <Badge>
                      <Lock className="h-3 w-3" aria-hidden /> มีคนโหวตแล้ว แก้คำถามและตัวเลือกไม่ได้
                    </Badge>
                  )}
                </p>
                {options.map((opt, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      value={opt}
                      disabled={pollLocked}
                      maxLength={FIELD_LIMITS.pollOption}
                      onChange={(e) => setOptions((prev) => prev.map((o, j) => (j === i ? e.target.value : o)))}
                      placeholder={`ตัวเลือกที่ ${i + 1}`}
                      aria-label={`ตัวเลือกที่ ${i + 1}`}
                      className={inputClass}
                    />
                    {!pollLocked && options.length > 2 && (
                      <button
                        onClick={() => setOptions((prev) => prev.filter((_, j) => j !== i))}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-fg-muted hover:bg-surface-2 hover:text-danger-fg"
                        aria-label={`ลบตัวเลือกที่ ${i + 1}`}
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </div>
                ))}
                {!pollLocked && options.length < MAX_POLL_OPTIONS && (
                  <Button variant="ghost" size="sm" onClick={() => setOptions((prev) => [...prev, ''])} className="text-link hover:text-link">
                    <Plus className="h-4 w-4" aria-hidden /> เพิ่มตัวเลือก
                  </Button>
                )}
              </div>
            )}

            <label className="block">
              <span className="mb-1.5 flex justify-between text-sm font-medium text-fg">
                {isPoll ? 'รายละเอียดเพิ่มเติม (ไม่บังคับ)' : 'เนื้อหา'}
                <span className="text-xs font-normal tabular-nums text-fg-muted">{body.length}/{bodyMax}</span>
              </span>
              <textarea
                value={body}
                rows={6}
                maxLength={bodyMax}
                onChange={(e) => setBody(e.target.value)}
                className={cx(inputClass, 'resize-y py-2.5')}
              />
            </label>

            <div>
              <p className="mb-1.5 text-sm font-medium text-fg">หมวดหมู่</p>
              <div className="flex flex-wrap gap-2">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setCategory(cat)}
                    aria-pressed={category === cat}
                    className={choiceChipClass(category === cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {adminLimits && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-fg">ใครเห็นโพสต์นี้</p>
                <div className="flex flex-wrap gap-2">
                  {POST_AUDIENCES.map(({ value, label }) => (
                    <button
                      key={value}
                      onClick={() => setAudience(value)}
                      aria-pressed={audience === value}
                      className={choiceChipClass(audience === value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <PostImagePicker images={images} onChange={setImages} disabled={saving} />

            {error && (
              <p className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">{error}</p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
            <Button variant="secondary" onClick={onClose}>
              ยกเลิก
            </Button>
            <Button onClick={handleSave} disabled={!canSave || saving}>
              {saving ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข'}
            </Button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
