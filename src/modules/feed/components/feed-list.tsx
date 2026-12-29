'use client';

import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { sizedSrc } from '@/lib/image-src';
import { notifyPointsUpdated, notifyNewNotification } from '@/lib/events';
import { FortuneWidget } from './widgets/fortune-widget';
import { StatsWidget } from './widgets/stats-widget';
import { GalleryWidget } from './widgets/gallery-widget';
import { BirthdayWidget } from './widgets/birthday-widget';
import { LeaderboardWidget } from './widgets/leaderboard-widget';
import { WeeklyTopWidget, type WeeklyTopBoard } from './widgets/weekly-top-widget';
import { useRouter } from 'next/navigation';
import { ContentWarningModal, toContentWarning, type ContentWarning } from '@/components/ui/content-warning-modal';
import { ReportContentDialog, type ReportTarget } from '@/components/ui/report-content-dialog';
import { COMMENT_REACTION_EMOJIS, DEFAULT_COMMENT_EMOJI } from '@/lib/reactions';
import { FIELD_LIMITS } from '@/lib/field-limits';

function formatPostDateTime(dateStr: string) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;

  const dateFormatted = d.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const timeFormatted = d.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return `${dateFormatted} เวลา ${timeFormatted} น.`;
}
import {
  Heart,
  MessageCircle,
  Share2,
  Send,
  Pin,
  Sparkles,
  Globe,
  MoreHorizontal,
  CheckCircle2,
  Tag,
  Megaphone,
  HelpCircle,
  FileText,
  Smile,
  Zap,
  Crown,
  Gift,
  Medal,
  Award,
  Sparkle,
  Flame,
  Volume2,
  Trash2,
  AlertTriangle,
  Shield,
  ShieldAlert,
  Check,
  X,
  UserCheck,
  Edit3,
  Flag,
  ChevronDown,
  ChevronUp,
  Reply,
  PenLine,
  Users
} from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { LikersDialog } from './likers-dialog';
import { ProfilePeekDialog } from '@/modules/profile/components/profile-peek';
import { PollVotersDialog } from './poll-voters-dialog';
import { PostImagePicker } from './post-image-picker';
import { PostImageGrid } from './post-image-grid';
import { PostEditDialog, categoryStyle, choiceChipClass, type PostEditResult } from './post-edit-dialog';
import { CommentTextarea } from './comment-textarea';
import { ExpandableText } from './expandable-text';
import { StickerFace } from '@/modules/shop/components/shop-parts';
import { RaritySticker } from '@/modules/shop/components/rarity-sticker';
import type { StickerRarity } from '@/modules/shop/types';
import { POST_AUDIENCES, audienceBadge, type PostAudience } from '../audience';
import { Badge, Button, IconTile, buttonClass, cardClass, cx, inputClass } from '@/components/ui/primitives';

interface Comment {
  id: number;
  content: string;
  created_at: string;
  author: string;
  userAvatar?: string;
  isAvailableForMentorship?: boolean;
  /** ผู้เขียนความคิดเห็น (ใช้ตรวจสิทธิ์แก้ไข/ลบฝั่งหน้าเว็บ — server ตรวจซ้ำ) */
  userId?: number;
  /** ความคิดเห็นหลักที่คำตอบนี้อยู่ใต้ (ไม่มี = ความคิดเห็นหลัก) */
  parentId?: number | null;
  replyToName?: string;
  /** คอมเมนต์ที่ตอบ — โชว์กล่องอ้างข้อความเมื่อตอบ "คำตอบ" ในเธรด (ไม่ใช่ความคิดเห็นหลัก) */
  replyTo?: { commentId: number; name: string; snippet: string; hidden?: boolean };
  editedAt?: string;
  /** ความคิดเห็นชั่วคราวที่กำลังส่ง ยังไม่มี id จริงใน DB */
  pending?: boolean;
  /** สติกเกอร์จากเมนูละลายแต้ม */
  sticker?: FeedSticker;
  likeCount?: number;
  likedByMe?: boolean;
  myEmoji?: string;
  topEmoji?: string;
}

interface FeedSticker {
  id: number;
  name: string;
  imageUrl: string | null;
  emoji: string | null;
  /** ระดับความหายาก — กำหนดสีและจำนวนดาววิบวับรอบสติกเกอร์ในคอมเมนต์ */
  rarity?: StickerRarity;
  /** ชิ้นที่เหลือใช้ได้ (ใช้แล้วหมดไป — มีเฉพาะในรายการกล่องเลือก) */
  quantity?: number;
}

interface CommentLikeState {
  count: number;
  likedByMe: boolean;
  emoji: string;
}

/** สถานะถูกใจของความคิดเห็นตามข้อมูลจาก server (ก่อนผู้ใช้กดอะไรในหน้านี้) */
function commentLikeFromServer(comment: Comment): CommentLikeState {
  return {
    count: comment.likeCount ?? 0,
    likedByMe: Boolean(comment.likedByMe),
    emoji: comment.myEmoji || comment.topEmoji || DEFAULT_COMMENT_EMOJI,
  };
}

interface PollOption {
  id: number;
  text: string;
  votes: number;
  voteCount?: number;
}

interface PollData {
  id: number;
  question: string;
  pointsPerVote?: number;
  options: PollOption[];
  hasVoted?: boolean;
  userVotedOptionId?: number;
  votedUserIds?: number[];
  userVotes?: { user_id: number; option_id: number }[];
}

interface Post {
  /** โพสต์ (tr_posts) หรือโพล (tr_polls) — คนละตาราง id ชนกันได้ */
  kind?: 'post' | 'poll';
  id: number;
  title: string;
  body: string;
  author: string;
  authorAvatar?: string;
  pinned?: boolean;
  category?: string;
  created_at: string;
  likes: number;
  comments: number;
  commentsList?: Comment[];
  /** ฉันถูกใจโพสต์นี้แล้วหรือยัง (มาจาก server: FeedPostItem.isLiked) */
  isLiked?: boolean;
  selectedEmoji?: string;
  isAvailableForMentorship?: boolean;
  poll?: PollData;
  images?: string[];
  authorId?: number;
  authorRole?: string;
  editedAt?: string;
  /** กลุ่มผู้อ่านที่แอดมินเจาะจง (ไม่มี/'all' = ทุกคน) */
  audience?: PostAudience;
}

/** ค่าเริ่มต้นฟอร์มโพสต์ — ใช้ทั้งตอนเริ่ม ตอนโพสต์สำเร็จ และตอนกดยกเลิก */
const EMPTY_REQUEST_FORM = {
  postType: 'normal' as 'normal' | 'poll',
  title: '',
  content: '',
  category: 'ทั่วไป',
  pollQuestion: '',
  pollOptions: ['', ''],
  pointsPerVote: 5,
  images: [] as string[],
  audience: 'all' as PostAudience,
};


/** ตัวระบุรายการในฟีดที่ไม่ซ้ำ (post-12 / poll-12) — ใช้เป็น key ของ state, element id และลิงก์ #post-N / #poll-N */
const uidOf = (p: Pick<Post, 'kind' | 'id'>) => `${p.kind ?? 'post'}-${p.id}`;
/** ฟีดโหลดทีละ 20 รายการ (ปุ่ม "โหลดเพิ่ม" ท้ายฟีด) — หน้า /feed ขอหน้าแรกด้วยค่านี้ */
export const FEED_PAGE = 20;
/** URL ของ /api/feed ตามหมวด + ช่วงที่ต้องการ (API รับ limit สูงสุด 100) */
const feedApiUrl = (category: string | null, limit: number, offset = 0) => {
  const qs = new URLSearchParams({ limit: String(Math.min(Math.max(limit, FEED_PAGE), 100)) });
  if (offset > 0) qs.set('offset', String(offset));
  if (category) qs.set('category', category);
  return `/api/feed?${qs}`;
};

/** ข้อความสั้นของคอมเมนต์ไว้อ้างตอนตอบกลับ — คอมเมนต์สติกเกอร์อย่างเดียวบอกชื่อสติกเกอร์ */
const commentSnippet = (c: Pick<Comment, 'content' | 'sticker'>) =>
  c.content?.trim() || (c.sticker ? `[สติกเกอร์ ${c.sticker.name}]` : '');
/** body ของ API ฟีด: { postId } หรือ { pollId } ตามชนิด */
const targetBody = (p: Pick<Post, 'kind' | 'id'>) => (p.kind === 'poll' ? { pollId: p.id } : { postId: p.id });

/** "คุณ และอีก 2 คนส่งความรัก" — likes นับรวมตัวเราแล้ว จึงลบ 1 ตอนบอกจำนวนคนอื่น */
function likeSummaryText(likes: number, isLiked: boolean): string {
  if (!isLiked) return `${likes} คนส่งความรัก`;
  const others = likes - 1;
  return others > 0 ? `คุณ และอีก ${others} คนส่งความรัก` : 'คุณส่งความรัก';
}

interface WallFortune {
  id: number;
  message: string;
}

interface WallBirthday {
  id: number;
  name: string;
  generation: string | null;
  birthLabel: string;
  avatar: string | null;
  avatarUrl?: string | null;
  /** ผู้ใช้คนนี้อวยพรคนนี้ไปแล้ววันนี้ (จาก server — คงอยู่หลังรีเฟรช) */
  wished?: boolean;
  /** แถวนี้คือวันเกิดของผู้ใช้เอง */
  isSelf?: boolean;
}

interface WallLeaderboardEntry {
  id: number;
  name: string;
  generation: string | null;
  points: number;
  avatar: string | null;
}

interface FeedListProps {
  posts: Post[];
  stats: any;
  /** รุ่นที่ปลดล็อกคลังภาพแล้ว + รุ่นของผู้ใช้ (วิดเจ็ตคลังภาพ) */
  unlockedGenerations?: string[];
  userGeneration?: string | null;
  featuredAlumni?: any[];
  fortunes?: WallFortune[];
  birthdays?: WallBirthday[];
  leaderboard?: WallLeaderboardEntry[];
  currentUserId: number;
  currentUserRole?: string;
  currentUserName?: string;
  currentUserMentorship?: boolean;
}

const DEFAULT_FORTUNE = 'ยังไม่มีข้อความเซียมซีในระบบ ให้แอดมินเพิ่มได้ที่หน้าจัดการระบบ';

/** จำนวนความคิดเห็นหลัก (ล่าสุด) ที่โชว์ก่อนกด "ดูความคิดเห็นทั้งหมด" */
const VISIBLE_COMMENT_THREADS = 3;

/** textarea ที่สูงตามเนื้อหา (rows = minRows ขั้นต่ำ) เกิน maxRows แล้วค่อยเลื่อนในกล่อง — ค่าว่าง (หลังส่ง) หดกลับเอง */
function AutoGrowTextarea({
  minRows = 1,
  maxRows,
  value,
  ref,
  ...props
}: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'rows'> & {
  minRows?: number;
  maxRows: number;
  value: string;
  ref?: (el: HTMLTextAreaElement | null) => void;
}) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const cs = getComputedStyle(el);
    const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5 || 20;
    const border = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    const chrome = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + border;
    const max = line * maxRows + chrome;
    const wanted = el.scrollHeight + border;
    el.style.height = `${Math.min(wanted, max)}px`;
    el.style.overflowY = wanted > max ? 'auto' : 'hidden';
  }, [value, maxRows]);
  return (
    <textarea
      {...props}
      ref={(el) => {
        innerRef.current = el;
        ref?.(el);
      }}
      rows={minRows}
      value={value}
    />
  );
}

/** ตัวนับตัวอักษร — เหลืองเมื่อใกล้เต็ม แดงเมื่อเต็ม */
function charCounterClass(length: number, limit: number) {
  if (length >= limit) return 'font-semibold text-danger-fg';
  if (length >= limit * 0.9) return 'font-medium text-warning-fg';
  return 'text-fg-muted';
}

const EMOJI_REACTIONS = [
  { emoji: '💖', label: 'ส่งหัวใจ' },
  { emoji: '🥳', label: 'ยินดีด้วย' },
  { emoji: '💡', label: 'ไอเดียดี' },
  { emoji: '👏', label: 'สุดยอด' },
  { emoji: '😂', label: 'ฮ่าๆ' },
  { emoji: '🥺', label: 'ซาบซึ้ง' },
];

/* ── คลาสที่ใช้ซ้ำในการ์ดโพสต์ (ระบบดีไซน์ v2) ── */
/** แถวในเมนูสามจุดของโพสต์ — สีตัวหนังสือ/พื้นตอนชี้ใส่แยก (MENU_ITEM = แถวปกติ) */
const MENU_ITEM_BASE = 'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors';
const MENU_ITEM = `${MENU_ITEM_BASE} text-fg hover:bg-surface-2`;
/** ปุ่มส่งหัวใจ/คอมเมนต์/แชร์ใต้โพสต์: แคปซูลโปร่ง ชี้แล้วมีสีอ่อนประจำปุ่ม (ชมพู/ม่วง/ฟ้า แบบเว็บเดิม) */
const POST_ACTION = 'group flex min-h-10 items-center justify-center gap-1.5 rounded-full text-sm transition-colors';
/** ปุ่มตัวหนังสือเล็กใต้ความคิดเห็น (ถูกใจ · ตอบกลับ · แก้ไข · ลบ · รายงาน) — สูง 36px แตะง่ายบนมือถือ (ตัวหนังสือยังเล็กเท่าเดิม) */
const COMMENT_ACTION = 'inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-xs font-semibold transition-colors disabled:opacity-50';

interface BurstParticle {
  id: number;
  originX: number;
  originY: number;
  burstX: number;
  burstY: number;
  emoji: string;
  sizeRem: number;
  rotDeg: number;
  durationSec: number;
  delaySec: number;
}

export function FeedList({
  posts = [],
  stats,
  unlockedGenerations = [],
  userGeneration = null,
  featuredAlumni = [],
  fortunes = [],
  birthdays = [],
  leaderboard = [],
  currentUserId,
  currentUserRole = 'alumni',
  currentUserName = 'ผู้ใช้งาน',
  currentUserMentorship = false,
}: FeedListProps) {
  // Current Role (from authenticated session)
  const activeRole: 'admin' | 'alumni' = (currentUserRole as 'admin' | 'alumni') || 'alumni';

  const fortuneMessages = fortunes.length > 0 ? fortunes.map((f) => f.message) : [DEFAULT_FORTUNE];
  const birthdayAlumni = birthdays.map((b) => ({
    id: b.id,
    name: b.name,
    gen: b.generation || 'ไม่ระบุรุ่น',
    date: b.birthLabel,
    avatar: b.avatar || b.name.slice(0, 2),
    avatarUrl: b.avatarUrl ?? null,
    wished: Boolean(b.wished),
    isSelf: Boolean(b.isSelf),
  }));

  // Feed State
  const [feedPosts, setFeedPosts] = useState<Post[]>(posts);
  // หน้าล่าสุดที่โหลดได้เต็ม FEED_PAGE = น่าจะยังมีโพสต์เก่ากว่านี้ → โชว์ปุ่ม "โหลดเพิ่ม"
  const [hasMore, setHasMore] = useState<boolean>(posts.length >= FEED_PAGE);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);

  useEffect(() => {
    setFeedPosts(posts);
    setHasMore(posts.length >= FEED_PAGE);
  }, [posts]);

  // เรียงฟีดตามวันเวลาที่โพสต์ (ล่าสุดอยู่บนสุด, ปักหมุดไว้บนสุดถ้ามี)
  const sortedFeedPosts = useMemo(() => {
    return [...feedPosts].sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      const timeA = new Date(a.created_at || (a as any).createdAt || 0).getTime();
      const timeB = new Date(b.created_at || (b as any).createdAt || 0).getTime();
      return timeB - timeA;
    });
  }, [feedPosts]);
  // ความคิดเห็นเปิดเป็นป๊อปอัปทีละโพสต์ (แบบ Facebook) — เดิมกางกล่องความคิดเห็นใต้การ์ดโพสต์
  const [commentModalUid, setCommentModalUid] = useState<string | null>(null);
  const commentModalScrollRef = useRef<HTMLDivElement | null>(null);
  // ปุ่มที่กดเปิดป๊อปอัป — ปิดแล้วคืนโฟกัสให้ปุ่มเดิม (ผู้ใช้คีย์บอร์ด/โปรแกรมอ่านหน้าจอไม่หลงตำแหน่ง)
  const commentModalOpenerRef = useRef<HTMLElement | null>(null);
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [submittingComment, setSubmittingComment] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // เปิดจากการแจ้งเตือน (/feed#post-12 หรือ /feed#poll-3) — โพสต์โหลดทีหลังหน้า เบราว์เซอร์จึงเลื่อนไปเองไม่ได้
  // รอให้โพสต์นั้นมาถึงแล้วเปิดกล่องความคิดเห็นและเลื่อนไปหา (ทำครั้งเดียวต่อ hash)
  const handledHashRef = useRef<string | null>(null);
  useEffect(() => {
    const match = window.location.hash.match(/^#((?:post|poll)-\d+)$/);
    if (!match || handledHashRef.current === window.location.hash) return;
    const uid = match[1];
    const hash = window.location.hash;
    if (!posts.some((p) => uidOf(p) === uid)) {
      // FeedList แสดงหลังโหลดฟีดเสร็จ — ไม่เจอ = ถูกลบ/ซ่อน หรือเป็นลิงก์เก่า (เช่นโพลที่เคยเป็นโพสต์ก่อน migration 040)
      handledHashRef.current = hash;
      showFeedToast('ไม่พบโพสต์นี้ในฟีด อาจถูกลบไปแล้ว หรือเก่ากว่ารายการที่ฟีดแสดง', 'error');
      return;
    }
    // ทำเครื่องหมายว่าจัดการแล้วตอน timer ทำงานจริงเท่านั้น — เดิมตั้งก่อน ถ้า effect ถูก cleanup
    // (React Strict Mode รัน effect ซ้ำ หรือ posts เปลี่ยนติดกัน) timer ถูกยกเลิกแต่รอบถัดไปข้ามไปหมด กล่องจึงไม่เปิด
    const timer = setTimeout(() => {
      handledHashRef.current = hash;
      setCommentModalUid(uid);
      document.getElementById(uid)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
    return () => clearTimeout(timer);
  }, [posts]);

  // Reaction Picker Popover State
  const [activeReactionPicker, setActiveReactionPicker] = useState<string | null>(null);
  // หน่วงการปิดไว้ให้เลื่อนเมาส์จากปุ่มขึ้นไปที่แถบอีโมจิทัน (ระหว่างนั้นเมาส์อยู่นอกทั้งสองชิ้น)
  const pickerCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openReactionPicker = (uid: string) => {
    if (pickerCloseTimer.current) clearTimeout(pickerCloseTimer.current);
    setActiveReactionPicker(uid);
  };
  const scheduleReactionPickerClose = () => {
    if (pickerCloseTimer.current) clearTimeout(pickerCloseTimer.current);
    pickerCloseTimer.current = setTimeout(() => setActiveReactionPicker(null), 300);
  };

  // มือถือไม่มี hover: กดค้างที่ปุ่มถูกใจ (~0.45 วิ) เพื่อเปิดแถบอีโมจิ — แตะปกติยังเป็นถูกใจ/ยกเลิกเหมือนเดิม
  // (เดิมแถบเปิดได้จาก mouseenter อย่างเดียว บนมือถือแตะทีเดียวเลยทั้งกดถูกใจและเด้งแถบค้างไว้พร้อมกัน)
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFired = useRef(false);
  const cancelLongPress = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  };
  /** props สำหรับปุ่มถูกใจ: hover เปิดแถบ (เมาส์เท่านั้น) + กดค้างเปิดแถบ (นิ้ว/ปากกา) */
  const reactionTriggerProps = (open: () => void, scheduleClose: () => void) => ({
    onPointerEnter: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse') open();
    },
    onPointerLeave: (e: React.PointerEvent) => {
      cancelLongPress();
      if (e.pointerType === 'mouse') scheduleClose();
    },
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      longPressFired.current = false;
      cancelLongPress();
      longPressTimer.current = setTimeout(() => {
        longPressFired.current = true;
        open();
        navigator.vibrate?.(10);
      }, 450);
    },
    onPointerUp: cancelLongPress,
    onPointerCancel: cancelLongPress,
    // กันเมนู "คัดลอก/เลือกข้อความ" ของมือถือเด้งตอนกดค้าง
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  /** ใช้ต้น onClick ของปุ่มถูกใจ: ถ้าเพิ่งกดค้างเปิดแถบอีโมจิ ไม่ต้องนับเป็นการแตะถูกใจ */
  const consumeLongPress = () => {
    if (!longPressFired.current) return false;
    longPressFired.current = false;
    return true;
  };
  useEffect(() => () => {
    if (pickerCloseTimer.current) clearTimeout(pickerCloseTimer.current);
  }, []);

  // Birthday Wishes State
  const [wishedIds, setWishedIds] = useState<Record<number, boolean>>({});

  // Fun Widgets State
  const [fortuneIndex, setFortuneIndex] = useState<number>(0);
  const [isSpinningFortune, setIsSpinningFortune] = useState<boolean>(false);


  // Radial Burst Particle State
  const [floatingHearts, setFloatingHearts] = useState<BurstParticle[]>([]);
  // โพสต์ที่เปิดดูรายชื่อคนส่งความรักอยู่ (null = ปิด)
  const [likersPost, setLikersPost] = useState<Post | null>(null);
  // โปรไฟล์ฉบับย่อของคนคอมเมนต์ (กดรูป/ชื่อในคอมเมนต์)
  const [peekUserId, setPeekUserId] = useState<number | null>(null);
  // โพลที่แอดมินเปิดดูรายชื่อผู้โหวตอยู่ (null = ปิด)
  const [votersPoll, setVotersPoll] = useState<{ pollId: number; title: string } | null>(null);

  // ─── Comment Like & Reply State ───────────────────────────────────
  // ค่าที่ผู้ใช้กดในหน้านี้ (ทับค่าจาก server) — ค่าตั้งต้นมาจาก commentLikeFromServer
  const [commentLikes, setCommentLikes] = useState<Record<number, CommentLikeState>>({});
  const [activeCommentReactionPicker, setActiveCommentReactionPicker] = useState<number | null>(null);
  // แตะที่อื่นนอกแถบอีโมจิ = ปิดแถบ (มือถือไม่มี mouseleave ให้ปิดเอง)
  useEffect(() => {
    if (activeReactionPicker === null && activeCommentReactionPicker === null) return;
    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.('[data-reaction-picker]')) return;
      setActiveReactionPicker(null);
      setActiveCommentReactionPicker(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [activeReactionPicker, activeCommentReactionPicker]);
  const [replyTargets, setReplyTargets] = useState<
    Record<string, { commentId: number; threadId: number; authorName: string; snippet: string } | null>
  >({});
  // เธรดที่กางคำตอบอยู่ (ค่าเริ่มต้นพับทุกเธรด โชว์แค่ความคิดเห็นหลัก) และคอมเมนต์ที่กำลังกระพริบหลังกดกล่องอ้างข้อความ
  const [expandedThreads, setExpandedThreads] = useState<Record<number, boolean>>({});
  const [flashCommentId, setFlashCommentId] = useState<number | null>(null);
  const commentInputRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  // โพสต์ที่กางความคิดเห็นเก่าทั้งหมดแล้ว (ค่าเริ่มต้นโชว์แค่ล่าสุด 3 กระทู้)
  const [showAllComments, setShowAllComments] = useState<Record<string, boolean>>({});
  // มือถือ: การ์ด "กิจกรรมวันนี้" (วิดเจ็ตคอลัมน์ขวา) พับไว้เป็นค่าเริ่มต้น
  const [showMobileWidgets, setShowMobileWidgets] = useState(false);
  // id ชั่วคราวของความคิดเห็นที่กำลังส่ง — ติดลบไว้ ไม่ชนกับ id จริงใน DB
  const nextTempCommentId = useRef(-1);
  const [editingComment, setEditingComment] = useState<{ id: number; text: string } | null>(null);
  const [savingCommentEdit, setSavingCommentEdit] = useState(false);
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<number | null>(null);
  const [editingPost, setEditingPost] = useState<Post | null>(null);
  // สติกเกอร์ในคอมเมนต์ — โหลดคลังของฉันครั้งแรกที่เปิดกล่องเลือก
  const [stickerPickerPostId, setStickerPickerPostId] = useState<string | null>(null);
  const [myStickers, setMyStickers] = useState<FeedSticker[] | null>(null);
  const [pendingStickers, setPendingStickers] = useState<Record<string, FeedSticker | null>>({});

  // ─── Post Request Form State (Supports Normal & Poll) ─────────────
  const [showRequestForm, setShowRequestForm] = useState<boolean>(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  // โพสต์ยอดนิยมประจำสัปดาห์ + สิทธิ์โบนัสโพสต์แรก (GET /api/feed/weekly-top)
  const [weeklyBoard, setWeeklyBoard] = useState<WeeklyTopBoard | null>(null);
  const loadWeeklyBoard = () =>
    fetch('/api/feed/weekly-top')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => data && setWeeklyBoard(data))
      .catch(() => {});
  useEffect(() => {
    loadWeeklyBoard();
  }, []);

  /** เปิดฟอร์มโพสต์จากช่องพิมพ์ แล้วโฟกัสช่องหัวข้อ */
  function openComposer() {
    setShowRequestForm(true);
    setTimeout(() => titleInputRef.current?.focus(), 50);
  }
  const [requestForm, setRequestForm] = useState<typeof EMPTY_REQUEST_FORM>(EMPTY_REQUEST_FORM);
  const [requestStatus, setRequestStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');

  // Dynamic Poll Options helpers
  function handleAddPollOption() {
    if (requestForm.pollOptions.length < 6) {
      setRequestForm((prev) => ({
        ...prev,
        pollOptions: [...prev.pollOptions, ''],
      }));
    }
  }

  function handleRemovePollOption(index: number) {
    if (requestForm.pollOptions.length > 2) {
      setRequestForm((prev) => ({
        ...prev,
        pollOptions: prev.pollOptions.filter((_, i) => i !== index),
      }));
    }
  }

  function handlePollOptionChange(index: number, value: string) {
    setRequestForm((prev) => {
      const updated = [...prev.pollOptions];
      updated[index] = value;
      return { ...prev, pollOptions: updated };
    });
  }


  // ─── Post Delete & Options Menu State (Admin Only) ────────────────
  const [activePostMenuId, setActivePostMenuId] = useState<string | null>(null);
  const [postToDelete, setPostToDelete] = useState<Post | null>(null);
  const [isDeletingPost, setIsDeletingPost] = useState<boolean>(false);
  const [deleteToast, setDeleteToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // ตัวกรองหมวดหมู่ (null = ทั้งหมด) — กรองฝั่ง server เพราะ /api/feed ดึงแค่ 50 โพสต์ล่าสุด
  const [categories, setCategories] = useState<{ category: string; count: number }[]>([]);
  // หมวดหมู่ที่เลือกได้ตอนสร้างโพสต์ ดึงจาก ms_post_categories
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);
  // เพดานความยาวตรงกับฝั่ง server (submitPostRequest) — แอดมินโพสต์ปกติยาวได้เท่าประกาศ, โพลใช้เพดานเดียวกับสมาชิก
  const composerLongForm = activeRole === 'admin' && requestForm.postType !== 'poll';
  const composerTitleMax = composerLongForm ? FIELD_LIMITS.postTitle : FIELD_LIMITS.memberPostTitle;
  const composerContentMax = composerLongForm ? FIELD_LIMITS.postContent : FIELD_LIMITS.memberPostContent;
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [isFilteringFeed, setIsFilteringFeed] = useState<boolean>(false);
  // โหลดใหม่ทั้งฟีด (หลังโหวต/แก้โพล) ให้ได้จำนวนเท่าที่โหลดไว้แล้ว ไม่หดกลับเหลือหน้าแรก
  const feedUrl = feedApiUrl(selectedCategory, feedPosts.length);
  // เปิด/ปิดแถบหมวดหมู่ จำค่าไว้ในเบราว์เซอร์ (อ่าน storage ไม่ได้ = เปิดไว้)
  const [showCategoryFilter, setShowCategoryFilter] = useState<boolean>(() => {
    try {
      return typeof window === 'undefined' || localStorage.getItem('feed.showCategoryFilter') !== '0';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    fetch('/api/feed/categories')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setCategories(data);
      })
      .catch(() => {});
    // แอดมินโพสต์ประกาศจากที่นี่ได้เลย — ได้หมวดเฉพาะแอดมิน (ประกาศทางการ ฯลฯ) ต่อท้ายหมวดปกติ
    const loadOptions = (kind: 'member' | 'admin') =>
      fetch(`/api/feed/categories?options=${kind}`)
        .then((r) => r.json())
        .then((data: unknown) => (Array.isArray(data) ? (data as string[]) : []))
        .catch(() => [] as string[]);
    Promise.all([loadOptions('member'), activeRole === 'admin' ? loadOptions('admin') : Promise.resolve([] as string[])]).then(
      ([member, admin]) => setCategoryOptions([...member, ...admin])
    );
  }, [activeRole]);

  function toggleCategoryFilter() {
    setShowCategoryFilter((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('feed.showCategoryFilter', next ? '1' : '0');
      } catch {}
      return next;
    });
  }

  async function handleSelectCategory(category: string | null) {
    if (category === selectedCategory) return;
    setSelectedCategory(category);
    if (category === null) {
      setFeedPosts(posts);
      setHasMore(posts.length >= FEED_PAGE);
      return;
    }
    setIsFilteringFeed(true);
    try {
      const res = await fetch(feedApiUrl(category, FEED_PAGE));
      const data = await res.json();
      if (Array.isArray(data)) {
        setFeedPosts(data);
        setHasMore(data.length >= FEED_PAGE);
      }
    } catch {
      setDeleteToast({ message: 'ไม่สามารถโหลดโพสต์ในหมวดหมู่นี้ได้', type: 'error' });
      setTimeout(() => setDeleteToast(null), 3500);
    } finally {
      setIsFilteringFeed(false);
    }
  }
  /** ปุ่ม "โหลดเพิ่ม": ขอหน้าถัดไปต่อท้าย (ตัดตัวที่ซ้ำออก เผื่อมีโพสต์ใหม่แทรกระหว่างโหลด) */
  async function handleLoadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(feedApiUrl(selectedCategory, FEED_PAGE, feedPosts.length));
      const data = await res.json();
      if (!res.ok || !Array.isArray(data)) throw new Error(data?.error);
      setFeedPosts((prev) => {
        const seen = new Set(prev.map(uidOf));
        return [...prev, ...data.filter((p: Post) => !seen.has(uidOf(p)))];
      });
      setHasMore(data.length >= FEED_PAGE);
    } catch {
      setDeleteToast({ message: 'โหลดโพสต์เพิ่มไม่สำเร็จ ลองใหม่อีกครั้ง', type: 'error' });
      setTimeout(() => setDeleteToast(null), 3500);
    } finally {
      setLoadingMore(false);
    }
  }

  // pop-up กลางจอเมื่อโพสต์/โพล/ความคิดเห็นมีคำไม่เหมาะสม และกล่องรายงานเนื้อหาที่หลุดตัวกรอง
  const [contentWarning, setContentWarning] = useState<ContentWarning | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  // Close menus on click outside
  useEffect(() => {
    function handleClickOutside() {
      setActivePostMenuId(null);
    }
    window.addEventListener('click', handleClickOutside);
    return () => window.removeEventListener('click', handleClickOutside);
  }, []);

  // Handle Post Deletion (Admin Only)
  async function confirmDeletePost() {
    if (!postToDelete) return;
    setIsDeletingPost(true);
    try {
      // สิทธิ์ตรวจจาก session ที่ server (ไม่ส่ง adminId — เดิมส่ง 1 ตายตัว)
      const res = await fetch('/api/feed/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(targetBody(postToDelete)),
      });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setFeedPosts((prev) => prev.filter((p) => uidOf(p) !== uidOf(postToDelete)));
        setPostToDelete(null);
        setDeleteToast({ message: 'ลบโพสต์ข่าวเรียบร้อยแล้ว', type: 'success' });
        setTimeout(() => setDeleteToast(null), 3500);
      } else {
        setDeleteToast({ message: data?.error || 'เกิดข้อผิดพลาดในการลบโพสต์', type: 'error' });
        setTimeout(() => setDeleteToast(null), 4000);
      }
    } catch (err: any) {
      setDeleteToast({ message: err.message || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้', type: 'error' });
      setTimeout(() => setDeleteToast(null), 4000);
    } finally {
      setIsDeletingPost(false);
    }
  }

  // Handle Voting in Poll
  async function handleVotePoll(uid: string, pollId: number, optionId: number, e?: React.MouseEvent) {
    if (e) {
      const rect = e.currentTarget.getBoundingClientRect();
      triggerFloatingHeart(rect.left + rect.width / 2, rect.top + rect.height / 2);
    } else {
      triggerFloatingHeart();
    }

    const targetPost = feedPosts.find((p) => uidOf(p) === uid);
    if (!targetPost || !targetPost.poll) return;

    const currentPoll = targetPost.poll;
    const isAlreadyVoted =
      currentPoll.votedUserIds?.includes(currentUserId) ||
      currentPoll.userVotes?.some((v) => v.user_id === currentUserId) ||
      Boolean(currentPoll.hasVoted);

    if (isAlreadyVoted) {
      setDeleteToast({ message: 'คุณได้ร่วมลงคะแนนโหวตในโพลนี้เรียบร้อยแล้ว', type: 'error' });
      setTimeout(() => setDeleteToast(null), 3000);
      return;
    }

    // Optimistic UI update
    setFeedPosts((prev) =>
      prev.map((post) => {
        if (uidOf(post) !== uid || !post.poll) return post;
        const updatedOptions = post.poll.options.map((opt) =>
          opt.id === optionId
            ? { ...opt, votes: (opt.votes ?? (opt as any).voteCount ?? 0) + 1, voteCount: ((opt as any).voteCount ?? opt.votes ?? 0) + 1 }
            : opt
        );
        return {
          ...post,
          poll: {
            ...post.poll,
            options: updatedOptions,
            hasVoted: true,
            userVotedOptionId: optionId,
            votedUserIds: [...(post.poll.votedUserIds || []), currentUserId],
            userVotes: [...(post.poll.userVotes || []), { user_id: currentUserId, option_id: optionId }],
          },
        };
      })
    );

    try {
      const res = await fetch('/api/feed/poll/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pollId, optionId, userId: currentUserId }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        const pts = data.pointsAwarded || currentPoll.pointsPerVote || 5;
        notifyPointsUpdated(pts);
        setDeleteToast({
          message: `โหวตสำเร็จ! ได้รับ +${pts} คะแนนสะสม`,
          type: 'success',
        });
        setTimeout(() => setDeleteToast(null), 3500);
      } else {
        setDeleteToast({ message: data?.error || 'ไม่สามารถบันทึกการโหวตได้', type: 'error' });
        setTimeout(() => setDeleteToast(null), 3500);
        // Refresh feed posts to sync accurate state from server (คงหมวดหมู่ที่เลือกไว้)
        fetch(feedUrl)
          .then((r) => r.json())
          .then((fresh) => {
            if (Array.isArray(fresh)) setFeedPosts(fresh);
          })
          .catch(() => {});
      }
    } catch (err: any) {
      // เดิม catch นี้แค่โชว์ toast error แต่ไม่ย้อน optimistic update ที่ทำไปก่อนหน้า —
      // ถ้า fetch ล้มเหลว (เน็ตหลุด) โพลจะค้างสถานะ "โหวตแล้ว" ในหน้าจอ ทั้งที่ฝั่ง server
      // ไม่มีการบันทึกโหวตจริง ต้องย้อน state กลับให้ตรงกับ DB เหมือน handleVote ใน
      // hall-of-fame-grid.tsx
      setFeedPosts((prev) =>
        prev.map((post) => {
          if (uidOf(post) !== uid || !post.poll) return post;
          const revertedOptions = post.poll.options.map((opt) =>
            opt.id === optionId
              ? {
                  ...opt,
                  votes: Math.max((opt.votes ?? (opt as any).voteCount ?? 1) - 1, 0),
                  voteCount: Math.max(((opt as any).voteCount ?? opt.votes ?? 1) - 1, 0),
                }
              : opt
          );
          return {
            ...post,
            poll: {
              ...post.poll,
              options: revertedOptions,
              hasVoted: false,
              userVotedOptionId: undefined,
              votedUserIds: (post.poll.votedUserIds || []).filter((id) => id !== currentUserId),
              userVotes: (post.poll.userVotes || []).filter((v) => v.user_id !== currentUserId),
            },
          };
        })
      );
      setDeleteToast({ message: err.message || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้', type: 'error' });
      setTimeout(() => setDeleteToast(null), 3500);
    }
  }



  async function handleSubmitPostRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!requestForm.title.trim()) return;

    const isPoll = requestForm.postType === 'poll';
    if (!isPoll && !requestForm.content.trim()) return;

    if (isPoll) {
      const validOptions = requestForm.pollOptions.filter((o) => o.trim().length > 0);
      if (validOptions.length < 2) {
        setDeleteToast({ message: 'โพลต้องมีตัวเลือกคำตอบอย่างน้อย 2 ข้อ', type: 'error' });
        setTimeout(() => setDeleteToast(null), 3000);
        return;
      }
    }

    setRequestStatus('submitting');
    try {
      const res = await fetch('/api/feed/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestedBy: currentUserId,
          title: requestForm.title.trim(),
          content: isPoll
            ? (requestForm.content.trim() || requestForm.pollQuestion.trim() || requestForm.title.trim())
            : requestForm.content.trim(),
          category: requestForm.category.trim() || (isPoll ? 'โพลสำรวจความเห็น' : 'ทั่วไป'),
          postType: requestForm.postType,
          poll: isPoll
            ? {
                question: (requestForm.pollQuestion.trim() || requestForm.title.trim()),
                options: requestForm.pollOptions.filter((o) => o.trim().length > 0),
                pointsPerVote: requestForm.pointsPerVote || 5,
              }
            : undefined,
          images: requestForm.images,
          // กลุ่มผู้อ่าน — เฉพาะแอดมิน (server ปฏิเสธถ้าสมาชิกส่งค่าอื่นที่ไม่ใช่ 'all')
          audience: activeRole === 'admin' ? requestForm.audience : 'all',
        }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setRequestStatus('success');
        setRequestForm(EMPTY_REQUEST_FORM);
        const bonus = Number(data.post?.firstPostPoints) || 0;
        setDeleteToast({
          message: bonus > 0
            ? `${isPoll ? 'สร้างโพลแล้ว' : 'โพสต์แล้ว'}! ได้โบนัสโพสต์แรก +${bonus} แต้ม`
            : isPoll ? 'สร้างโพลเรียบร้อยแล้ว!' : 'โพสต์เรียบร้อยแล้ว!',
          type: 'success',
        });
        setTimeout(() => setDeleteToast(null), 3500);
        if (bonus > 0) notifyPointsUpdated(bonus);
        // ให้โพสต์ใหม่ขึ้นในฟีดทันที (posts มาจาก server component) และอัปเดตสิทธิ์โบนัส/อันดับ
        router.refresh();
        loadWeeklyBoard();
        setTimeout(() => {
          setRequestStatus('idle');
          setShowRequestForm(false);
        }, 2000);
      } else if (toContentWarning(data)) {
        // คงฟอร์มไว้ให้แก้คำแล้วส่งใหม่ได้เลย
        setRequestStatus('idle');
        setContentWarning(toContentWarning(data));
      } else {
        setRequestStatus('error');
        setDeleteToast({ message: data?.error || 'เกิดข้อผิดพลาดในการส่งคำขอ', type: 'error' });
        setTimeout(() => {
          setRequestStatus('idle');
          setDeleteToast(null);
        }, 3500);
      }
    } catch {
      setRequestStatus('error');
      setTimeout(() => setRequestStatus('idle'), 3000);
    }
  }

  // Spin Fortune Wheel
  function handleSpinFortune() {
    if (fortuneMessages.length <= 1) return;
    setIsSpinningFortune(true);
    setTimeout(() => {
      setFortuneIndex((prev) => (prev + 1) % fortuneMessages.length);
      setIsSpinningFortune(false);
    }, 400);
  }



  // Handle Birthday Wish Click
  // เดิม +1 แต้มที่โชว์ตรงนี้เป็นของปลอม — ยิง PUT /api/user/profile ด้วย pointsAdded ซึ่งฝั่ง
  // server ไม่เคยอ่านฟิลด์นี้เลย พอรีเฟรช/ล็อกอินใหม่แต้มจะหายไป ตอนนี้เปลี่ยนไปเรียก endpoint
  // เฉพาะที่ให้แต้มจริงใน DB (feedDbService.sendBirthdayWish) กันสแปมด้วยการจำกัด 1 แต้ม/คน/วัน
  // และตัด "การจำลองว่ามีคนอวยพรกลับ" ออกทั้งหมด เพราะเป็นการแจ้งเตือนปลอมที่ไม่มีคนจริงส่งมาจริงๆ
  // (ยิงทุกครั้งหลัง 2.8 วิ ไม่ว่าจะอวยพรใครก็ตาม) ให้แต้มปลอมซ้ำอีกชั้นหนึ่งด้วย
  async function handleSendWish(id: number, e?: React.MouseEvent) {
    if (e) {
      const rect = e.currentTarget.getBoundingClientRect();
      triggerFloatingHeart(rect.left + rect.width / 2, rect.top + rect.height / 2);
    } else {
      triggerFloatingHeart();
    }
    setWishedIds((prev) => ({ ...prev, [id]: true }));

    const target = birthdayAlumni.find((a) => a.id === id);
    const targetName = target ? target.name : 'เพื่อนศิษย์เก่า';
    const targetGen = target ? target.gen : 'CSMJU';

    try {
      const res = await fetch('/api/feed/birthday-wish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipientId: id }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setWishedIds((prev) => ({ ...prev, [id]: false }));
        setDeleteToast({ message: data?.error || 'ส่งคำอวยพรไม่สำเร็จ ลองใหม่อีกครั้ง', type: 'error' });
        setTimeout(() => setDeleteToast(null), 3000);
        return;
      }

      if (data.alreadySent) {
        notifyNewNotification({
          type: 'birthday',
          title: 'อวยพรไปแล้ววันนี้!',
          description: `คุณได้ส่งคำอวยพรวันเกิดให้ ${targetName} (${targetGen}) ไปแล้วในวันนี้`,
        });
        return;
      }

      notifyPointsUpdated(1);
      notifyNewNotification({
        type: 'birthday',
        title: 'ส่งคำอวยพรวันเกิดสำเร็จ!',
        description: `คุณได้ส่งคำอวยพรวันเกิดให้ ${targetName} (${targetGen}) แล้ว (+1 แต้ม)`,
      });
    } catch {
      setWishedIds((prev) => ({ ...prev, [id]: false }));
      setDeleteToast({ message: 'ส่งคำอวยพรไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่', type: 'error' });
      setTimeout(() => setDeleteToast(null), 3000);
    }
  }

  // Handle Emoji Selection for Post — อีโมจิแสดงเฉพาะบนหน้าจอ ฝั่ง server เก็บแค่ "ถูกใจ"
  // ถูกใจอยู่แล้ว = เปลี่ยนอีโมจิอย่างเดียว ไม่ยิง API (เดิมยิง toggle ไปยกเลิกไลก์ ทั้งที่หน้าจอยังขึ้นว่าถูกใจ)
  async function handleSelectEmojiReaction(uid: string, emojiObj: { emoji: string; label: string }, e?: React.MouseEvent) {
    setActiveReactionPicker(null);
    const post = feedPosts.find((p) => uidOf(p) === uid);
    if (post?.isLiked) {
      setFeedPosts((prev) => prev.map((p) => (uidOf(p) === uid ? { ...p, selectedEmoji: emojiObj.emoji } : p)));
      return;
    }
    await handleToggleLike(uid, e, emojiObj.emoji);
  }

  // ถูกใจความคิดเห็น — อัปเดตหน้าจอทันที แล้วบันทึกที่ /api/feed/comment/like (ไม่สำเร็จ = ย้อนกลับ)
  // emoji ไม่ส่ง = กดปุ่มถูกใจ (สลับ), ส่ง = เลือกจากแถบอีโมจิ
  async function handleCommentReaction(comment: Comment, emoji?: string) {
    const before = commentLikes[comment.id] ?? commentLikeFromServer(comment);
    const optimistic: CommentLikeState = emoji
      ? { count: before.likedByMe ? before.count : before.count + 1, likedByMe: true, emoji }
      : {
          count: before.likedByMe ? Math.max(0, before.count - 1) : before.count + 1,
          likedByMe: !before.likedByMe,
          emoji: before.likedByMe ? before.emoji : DEFAULT_COMMENT_EMOJI,
        };
    setCommentLikes((prev) => ({ ...prev, [comment.id]: optimistic }));

    try {
      const res = await fetch('/api/feed/comment/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commentId: comment.id, emoji }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'บันทึกการถูกใจไม่สำเร็จ');
      }
      setCommentLikes((prev) => ({
        ...prev,
        [comment.id]: { count: data.count, likedByMe: data.liked, emoji: data.emoji },
      }));
    } catch (err: any) {
      setCommentLikes((prev) => ({ ...prev, [comment.id]: before }));
      setDeleteToast({ message: err.message || 'บันทึกการถูกใจไม่สำเร็จ', type: 'error' });
      setTimeout(() => setDeleteToast(null), 3000);
    }
  }

  // แอดมินปักหมุด / เลิกปักหมุด — อัปเดตหน้าจอทันที (sortedFeedPosts ย้ายโพสต์ขึ้น/ลงเอง) ไม่สำเร็จ = ย้อนกลับ
  async function handleTogglePin(post: Post) {
    const next = !post.pinned;
    const setPinned = (pinned: boolean) =>
      setFeedPosts((prev) => prev.map((p) => (uidOf(p) === uidOf(post) ? { ...p, pinned } : p)));

    setPinned(next);
    try {
      const res = await fetch('/api/feed/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...targetBody(post), pinned: next }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'ปักหมุดไม่สำเร็จ');
      setDeleteToast({ message: next ? 'ปักหมุดโพสต์ไว้บนสุดแล้ว' : 'เลิกปักหมุดโพสต์แล้ว', type: 'success' });
    } catch (err: any) {
      setPinned(!next);
      setDeleteToast({ message: err.message || 'ปักหมุดไม่สำเร็จ', type: 'error' });
    }
    setTimeout(() => setDeleteToast(null), 3000);
  }

  // Handle Default Like Toggle — อัปเดตหน้าจอทันที แล้วใช้ผลจาก server (ไม่สำเร็จ = ย้อนกลับ)
  // เดิมอ่านสถานะจาก likedUserIds ซึ่ง API ไม่เคยส่งมา หลังรีโหลดหัวใจจึงไม่เคยขึ้นว่าถูกใจแล้ว
  // และกดอีกครั้งจะไปยกเลิกไลก์ที่ server ทั้งที่หน้าจอนับเพิ่ม
  async function handleToggleLike(uid: string, e?: React.MouseEvent, emoji = '💖') {
    const before = feedPosts.find((p) => uidOf(p) === uid);
    if (!before) return;
    const wasLiked = Boolean(before.isLiked);
    if (!wasLiked) {
      if (e) {
        const rect = e.currentTarget.getBoundingClientRect();
        triggerFloatingHeart(rect.left + rect.width / 2, rect.top + rect.height / 2);
      } else {
        triggerFloatingHeart();
      }
    }

    const apply = (liked: boolean, likes: number, selectedEmoji?: string) =>
      setFeedPosts((prev) => prev.map((p) => (uidOf(p) === uid ? { ...p, isLiked: liked, likes, selectedEmoji } : p)));
    apply(!wasLiked, wasLiked ? Math.max(0, before.likes - 1) : before.likes + 1, wasLiked ? undefined : emoji);

    try {
      const res = await fetch('/api/feed/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(targetBody(before)),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'บันทึกการถูกใจไม่สำเร็จ');
      if (data.liked !== !wasLiked) {
        // server ตอบสถานะต่างจากที่คาด (เช่น กดจากอีกแท็บไปแล้ว) — ใช้ของ server
        apply(data.liked, data.liked ? before.likes + (wasLiked ? 0 : 1) : Math.max(0, before.likes - (wasLiked ? 1 : 0)), data.liked ? emoji : undefined);
      }
      if (data.liked && data.pointsAwarded) {
        notifyPointsUpdated(data.pointsAwarded);
        setDeleteToast({ message: `${emoji} ถูกใจโพสต์สำเร็จ! คุณได้รับ +${data.pointsAwarded} แต้มกิจกรรม`, type: 'success' });
        setTimeout(() => setDeleteToast(null), 3000);
      }
    } catch (err: any) {
      apply(wasLiked, before.likes, before.selectedEmoji);
      setDeleteToast({ message: err.message || 'บันทึกการถูกใจไม่สำเร็จ', type: 'error' });
      setTimeout(() => setDeleteToast(null), 3000);
    }
  }


  // 360-degree Smooth Explosion & Fall Particle Burst
  function triggerFloatingHeart(x?: number, y?: number) {
    const originX = x && x > 0 ? x : window.innerWidth / 2;
    const originY = y && y > 0 ? y : window.innerHeight / 2;
    const emojis = ['💖', '✨', '💕', '🌸', '🥳', '💗', '🎉', '🌟', '🎀', '🎂', '💌', '🎊'];
    const count = 16;

    const newParticles: BurstParticle[] = Array.from({ length: count }).map((_, i) => {
      const angleRad = (Math.random() * 360) * (Math.PI / 180);
      const distance = Math.random() * 110 + 50;

      return {
        id: Date.now() + i + Math.random(),
        originX,
        originY,
        burstX: Math.cos(angleRad) * distance,
        burstY: Math.sin(angleRad) * distance,
        emoji: emojis[Math.floor(Math.random() * emojis.length)],
        sizeRem: Math.random() * 0.8 + 1.3,
        rotDeg: (Math.random() - 0.5) * 60,
        durationSec: Math.random() * 0.4 + 1.3,
        delaySec: 0,
      };
    });

    setFloatingHearts((prev) => [...prev, ...newParticles]);
    setTimeout(() => {
      setFloatingHearts((prev) => prev.filter((p) => !newParticles.some((np) => np.id === p.id)));
    }, 2000);
  }

  // ป๊อปอัปความคิดเห็น — เปิดแล้วเคอร์เซอร์อยู่ในช่องพิมพ์ทันที (autoFocus ใน renderCommentComposer)
  function openCommentModal(uid: string) {
    commentModalOpenerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setCommentModalUid(uid);
  }

  function closeCommentModal() {
    setCommentModalUid(null);
    setStickerPickerPostId(null);
    setEditingComment(null);
    setConfirmDeleteCommentId(null);
    commentModalOpenerRef.current?.focus({ preventScroll: true });
    commentModalOpenerRef.current = null;
  }

  function commentCountOf(post: Post): number {
    if (typeof post.comments === 'number') return post.comments;
    return Array.isArray((post as any).comments) ? (post as any).comments.length : (post.commentsList?.length ?? 0);
  }

  function revertTempComment(uid: string, tempId: number, text: string) {
    const failed = feedPosts.find((p) => uidOf(p) === uid)?.commentsList?.find((c) => c.id === tempId);
    if (failed?.sticker) setPendingStickers((prev) => ({ ...prev, [uid]: failed.sticker ?? null }));
    setFeedPosts((prev) =>
      prev.map((post) =>
        uidOf(post) !== uid
          ? post
          : {
              ...post,
              comments: Math.max(0, post.comments - 1),
              commentsList: (post.commentsList || []).filter((c) => c.id !== tempId),
            }
      )
    );
    setCommentInputs((prev) => ({ ...prev, [uid]: text }));
  }

  // Handle Add Comment
  async function toggleStickerPicker(uid: string) {
    setStickerPickerPostId((cur) => (cur === uid ? null : uid));
    if (myStickers !== null) return;
    try {
      const res = await fetch('/api/shop/sticker');
      const data = await res.json();
      setMyStickers(Array.isArray(data?.stickers) ? data.stickers : []);
    } catch {
      setMyStickers([]);
    }
  }

  async function handleAddComment(uid: string) {
    const target = feedPosts.find((p) => uidOf(p) === uid);
    if (!target) return;
    const text = commentInputs[uid]?.trim() ?? '';
    const sticker = pendingStickers[uid] ?? null;
    if (!text && !sticker) return;

    setSubmittingComment((prev) => ({ ...prev, [uid]: true }));

    const replyTarget = replyTargets[uid] ?? null;
    const parentCommentId = replyTarget?.commentId ?? null;

    const tempComment: Comment = {
      id: nextTempCommentId.current--,
      content: text,
      created_at: new Date().toISOString(),
      author: currentUserName || 'ศิษย์เก่า',
      isAvailableForMentorship: currentUserMentorship,
      userId: currentUserId,
      // ตอบกลับ → แสดงใต้ความคิดเห็นหลักของเธรดทันที (server คำนวณ parent จริงอีกครั้ง)
      parentId: replyTarget?.threadId ?? null,
      replyToName: replyTarget?.authorName,
      replyTo: replyTarget
        ? { commentId: replyTarget.commentId, name: replyTarget.authorName, snippet: replyTarget.snippet }
        : undefined,
      sticker: sticker ?? undefined,
      pending: true,
    };
    // ตอบในเธรดที่พับอยู่ → กางให้เห็นคำตอบของตัวเองทันที (คำตอบใหม่อยู่ท้ายเธรด)
    if (replyTarget) setExpandedThreads((prev) => ({ ...prev, [replyTarget.threadId]: true }));

    setFeedPosts((prev) =>
      prev.map((post) => {
        if (uidOf(post) !== uid) return post;
        return {
          ...post,
          comments: post.comments + 1,
          commentsList: [...(post.commentsList || []), tempComment],
        };
      })
    );
    setCommentInputs((prev) => ({ ...prev, [uid]: '' }));
    setPendingStickers((prev) => ({ ...prev, [uid]: null }));
    // ความคิดเห็นใหม่ต่อท้ายรายการ — เลื่อนป๊อปอัปลงไปให้เห็น (คำตอบในเธรดอยู่กลางรายการ ไม่เลื่อน)
    if (!replyTarget) {
      requestAnimationFrame(() => {
        const el = commentModalScrollRef.current;
        el?.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      });
    }

    try {
      const res = await fetch('/api/feed/comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...targetBody(target), content: text, parentCommentId, stickerId: sticker?.id }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success && data?.comment) {
        const saved = data.comment;
        setFeedPosts((prev) =>
          prev.map((post) => {
            if (uidOf(post) !== uid) return post;
            const updatedList = (post.commentsList || []).map((c) =>
              c.id === tempComment.id
                ? {
                    ...tempComment,
                    id: saved.id,
                    content: saved.content,
                    created_at: saved.created_at,
                    userAvatar: saved.avatar_url || undefined,
                    parentId: saved.parentId ?? null,
                    replyToName: saved.replyToName ?? undefined,
                    replyTo: saved.replyTo ?? undefined,
                    sticker: saved.sticker ?? undefined,
                    pending: false,
                  }
                : c
            );
            return { ...post, commentsList: updatedList };
          })
        );
        // ส่งพร้อมสติกเกอร์ = ใช้ไป 1 ชิ้น — หักในกล่องเลือกด้วย หมดแล้วเอาออกจากรายการ (server หักจริงแล้ว)
        if (sticker) {
          setMyStickers((prev) =>
            prev
              ? prev
                  .map((st) => (st.id === sticker.id ? { ...st, quantity: (st.quantity ?? 1) - 1 } : st))
                  .filter((st) => (st.quantity ?? 1) > 0)
              : prev
          );
        }
        // แต้มได้เฉพาะความคิดเห็นแรกของโพสต์ — เดิมขึ้น "+1 แต้ม" ทุกครั้งทั้งที่ไม่ได้จริง
        if (data.pointsAwarded > 0) {
          notifyPointsUpdated(data.pointsAwarded);
          showFeedToast('ส่งความคิดเห็นสำเร็จ! คุณได้รับ +1 แต้มกิจกรรม', 'success');
        }
      } else {
        // ส่งไม่ผ่าน — ถอนความคิดเห็นชั่วคราวออก แล้วคืนข้อความให้แก้ไขต่อ
        // (เดิมความคิดเห็นที่ถูกปฏิเสธยังค้างโชว์อยู่ในฟีดจนกว่าจะรีเฟรช)
        revertTempComment(uid, tempComment.id, text);
        const warning = toContentWarning(data);
        if (warning) {
          setContentWarning(warning);
        } else if (data?.code === 'reply_target_missing' && replyTarget) {
          // ความคิดเห็นที่จะตอบถูกลบไประหว่างที่เปิดหน้าค้างไว้ — เอาออกจากจอให้ตรงกับ server
          // (ถ้าเป็นความคิดเห็นหลัก คำตอบในเธรดถูกลบตามไปด้วย) ข้อความที่พิมพ์ยังอยู่ในช่อง ส่งเป็นความคิดเห็นใหม่ได้
          const gone = replyTarget.commentId;
          const goneIsRoot = replyTarget.threadId === gone;
          const removeIds = (feedPosts.find((p) => uidOf(p) === uid)?.commentsList ?? [])
            .filter((c) => !c.pending && (c.id === gone || (goneIsRoot && c.parentId === gone)))
            .map((c) => c.id);
          patchComments(uid, (list) => list.filter((c) => !removeIds.includes(c.id)), -removeIds.length);
          showFeedToast('ความคิดเห็นที่จะตอบถูกลบไปแล้ว เอาออกจากหน้าจอให้แล้ว (ข้อความของคุณยังอยู่ในช่องพิมพ์)', 'error');
        } else {
          setDeleteToast({ message: data?.error || 'ส่งความคิดเห็นไม่สำเร็จ', type: 'error' });
          setTimeout(() => setDeleteToast(null), 3500);
        }
      }
    } catch (err) {
      console.error('Failed to add comment:', err);
      revertTempComment(uid, tempComment.id, text);
    } finally {
      setSubmittingComment((prev) => ({ ...prev, [uid]: false }));
    }
  }

  // ─── แก้ไข / ลบความคิดเห็น ─────────────────────────────────────────
  function patchComments(uid: string, update: (list: Comment[]) => Comment[], countDelta = 0) {
    setFeedPosts((prev) =>
      prev.map((post) =>
        uidOf(post) !== uid
          ? post
          : {
              ...post,
              comments: Math.max(0, post.comments + countDelta),
              commentsList: update(post.commentsList || []),
            }
      )
    );
  }

  async function handleSaveCommentEdit(uid: string) {
    if (!editingComment) return;
    const text = editingComment.text.trim();
    if (!text) return;
    setSavingCommentEdit(true);
    try {
      const res = await fetch('/api/feed/comment', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commentId: editingComment.id, content: text }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        patchComments(uid, (list) =>
          list.map((c) => (c.id === editingComment.id ? { ...c, content: data.comment.content, editedAt: data.comment.editedAt } : c))
        );
        setEditingComment(null);
      } else {
        const warning = toContentWarning(data);
        if (warning) setContentWarning(warning);
        else showFeedToast(data?.error || 'แก้ไขความคิดเห็นไม่สำเร็จ', 'error');
      }
    } catch {
      showFeedToast('แก้ไขความคิดเห็นไม่สำเร็จ', 'error');
    } finally {
      setSavingCommentEdit(false);
    }
  }

  async function handleDeleteComment(uid: string, commentId: number) {
    setConfirmDeleteCommentId(null);
    try {
      const res = await fetch('/api/feed/comment', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commentId }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        const removed: number[] = data.removedIds ?? [commentId];
        // คำตอบที่อ้างข้อความที่ถูกลบ: เอากล่องอ้างออก เหลือ @ชื่อ (ตรงกับ DB ที่ตั้ง reply_to_comment_id เป็น NULL)
        patchComments(
          uid,
          (list) =>
            list
              .filter((c) => !removed.includes(c.id))
              .map((c) => (c.replyTo && removed.includes(c.replyTo.commentId) ? { ...c, replyTo: undefined } : c)),
          -removed.length
        );
        showFeedToast('ลบความคิดเห็นแล้ว', 'success');
      } else {
        showFeedToast(data?.error || 'ลบความคิดเห็นไม่สำเร็จ', 'error');
      }
    } catch {
      showFeedToast('ลบความคิดเห็นไม่สำเร็จ', 'error');
    }
  }

  function showFeedToast(message: string, type: 'success' | 'error') {
    setDeleteToast({ message, type });
    setTimeout(() => setDeleteToast(null), 3500);
  }

  /** ความคิดเห็น 1 อัน (ใช้ทั้งความคิดเห็นหลักและคำตอบ — คำตอบรูปโปรไฟล์เล็กกว่า) */
  function renderCommentItem(post: Post, comment: Comment, isReply: boolean) {
    const cLike = commentLikes[comment.id] ?? commentLikeFromServer(comment);
    const isCommentPickerOpen = activeCommentReactionPicker === comment.id;
    const isMine = comment.userId === currentUserId;
    const isPending = Boolean(comment.pending);
    const canDelete = isMine || post.authorId === currentUserId || activeRole === 'admin';
    const isEditing = editingComment?.id === comment.id;
    const avatarSize = isReply ? 'h-7 w-7 text-xs' : 'h-8 w-8 text-xs';
    // เปิดโปรไฟล์ย่อได้เมื่อรู้ว่าใครเขียน (คอมเมนต์ที่กำลังส่งยังเป็นของชั่วคราว)
    const canPeek = typeof comment.userId === 'number' && !isPending;
    // ตอบ "คำตอบ" ในเธรด (ไม่ใช่ความคิดเห็นหลักที่อยู่ข้างบนอยู่แล้ว) → โชว์กล่องอ้างข้อความแทน @ชื่อ
    const quote = isReply && comment.replyTo && comment.replyTo.commentId !== comment.parentId ? comment.replyTo : null;
    const flashing = flashCommentId === comment.id;

    return (
      <div key={comment.id} data-comment-id={comment.id} className="flex scroll-mt-24 items-start gap-2.5">
        {/* รูปคนคอมเมนต์ — กดแล้วเปิดโปรไฟล์ฉบับย่อ (ชื่อในฟองข้อความก็กดได้ · ปุ่มนี้ซ่อนจากโปรแกรมอ่านหน้าจอให้เหลือปุ่มเดียว) */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          disabled={!canPeek}
          onClick={() => canPeek && setPeekUserId(comment.userId!)}
          className="mt-0.5 shrink-0 rounded-full transition-[filter] enabled:cursor-pointer enabled:hover:brightness-95"
        >
          {comment.userAvatar ? (
            <img
              src={sizedSrc(comment.userAvatar, 32)}
              width={32}
              height={32}
              loading="lazy"
              decoding="async"
              alt=""
              className={`${avatarSize} rounded-full object-cover`}
            />
          ) : (
            <span className={`flex ${avatarSize} items-center justify-center rounded-full bg-primary-soft font-semibold text-primary-soft-fg`}>
              {comment.author ? comment.author.substring(0, 2) : 'CS'}
            </span>
          )}
        </button>
        <div className="flex-1 min-w-0">
          <div className="relative inline-block max-w-full">
            {isCommentPickerOpen && (
              <div
                data-reaction-picker
                className="absolute left-0 -top-12 z-30 flex items-center gap-0.5 rounded-full border border-line bg-surface px-1.5 py-0.5 shadow-pop animate-slide-up"
                onClick={(e) => e.stopPropagation()}
              >
                {COMMENT_REACTION_EMOJIS.map((item) => (
                  <button
                    key={item.emoji}
                    type="button"
                    title={item.label}
                    aria-label={item.label}
                    onClick={() => {
                      setActiveCommentReactionPicker(null);
                      handleCommentReaction(comment, item.emoji);
                    }}
                    className="flex h-9 w-9 items-center justify-center text-lg transition-transform hover:-translate-y-0.5 hover:scale-125"
                  >
                    {item.emoji}
                  </button>
                ))}
              </div>
            )}
            {/* ฟองข้อความ (พื้นอ่อน ไม่มีขอบ — ไม่ใช่กล่องซ้อนในการ์ด) มุมซ้ายบนแหลมแบบแชท */}
            <div
              className={`rounded-2xl rounded-tl-md px-3.5 py-2.5 transition-[background-color,box-shadow] duration-500 ${
                flashing ? 'bg-primary-soft ring-2 ring-primary/40' : 'bg-surface-2'
              }`}
            >
              <div className="flex items-center gap-1.5 flex-wrap">
                {canPeek ? (
                  <button
                    type="button"
                    onClick={() => setPeekUserId(comment.userId!)}
                    aria-label={`ดูโปรไฟล์ย่อของ ${comment.author}`}
                    className="text-left text-sm font-semibold text-fg underline-offset-2 hover:text-link hover:underline"
                  >
                    {comment.author}
                  </button>
                ) : (
                  <p className="text-sm font-semibold text-fg">{comment.author}</p>
                )}
                {comment.isAvailableForMentorship && (
                  <Badge tone="success">
                    <MessageCircle className="h-3 w-3" aria-hidden /> ยินดีให้คำแนะนำ
                  </Badge>
                )}
              </div>
              {isEditing ? (
                <div className="mt-1.5 w-[min(28rem,70vw)] max-w-full">
                  <CommentTextarea
                    autoFocus
                    value={editingComment.text}
                    onChange={(text) => setEditingComment({ id: comment.id, text })}
                    onSubmit={() => handleSaveCommentEdit(uidOf(post))}
                    onCancel={() => setEditingComment(null)}
                    ariaLabel="แก้ไขความคิดเห็น"
                    className={cx(inputClass, 'py-2')}
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => handleSaveCommentEdit(uidOf(post))}
                      disabled={savingCommentEdit || !editingComment.text.trim()}
                    >
                      {savingCommentEdit ? 'กำลังบันทึก…' : 'บันทึก'}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setEditingComment(null)}>
                      ยกเลิก
                    </Button>
                    <span className="hidden text-xs text-fg-muted sm:inline">กด Esc เพื่อยกเลิก</span>
                    <span className={`ml-auto text-xs tabular-nums ${charCounterClass(editingComment.text.length, FIELD_LIMITS.comment)}`}>
                      {editingComment.text.length}/{FIELD_LIMITS.comment}
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  {quote && (
                    // กล่องอ้างข้อความที่ตอบ — แตะแล้วเลื่อนไปหา (กางเธรดให้ถ้าพับอยู่)
                    <button
                      type="button"
                      onClick={() => jumpToComment(post, quote.commentId)}
                      title="ไปที่ข้อความที่ตอบ"
                      className="mt-1 flex w-fit max-w-[min(20rem,100%)] items-center gap-1.5 border-l-2 border-control py-0.5 pl-2 text-left text-xs text-fg-muted transition-colors hover:text-fg"
                    >
                      <Reply className="h-3 w-3 shrink-0" aria-hidden />
                      <span className="shrink-0 font-medium">{quote.name}</span>
                      <span className="min-w-0 truncate">{quote.hidden ? 'ข้อความนี้ถูกซ่อนแล้ว' : quote.snippet}</span>
                    </button>
                  )}
                  <p className="text-sm text-fg mt-0.5 whitespace-pre-line break-words">
                    {isReply && !quote && comment.replyToName && (
                      <span className="mr-1 font-medium text-link">@{comment.replyToName}</span>
                    )}
                    {comment.content}
                  </p>
                </>
              )}
              {comment.sticker && !isEditing && (
                // เว้นขอบให้ดาวที่ลอยเลยกรอบสติกเกอร์ออกไปนิดหน่อย
                <div className="mb-1 ml-1 mr-2 mt-2">
                  <RaritySticker sticker={comment.sticker} size={72} />
                </div>
              )}
              {cLike.count > 0 && !isEditing && (
                <span className="mt-1 inline-flex items-center gap-1 text-xs text-fg-muted tabular-nums">
                  {cLike.emoji} {cLike.count}
                </span>
              )}
            </div>
          </div>

          {/* แถวปุ่ม: เวลา · ถูกใจ · ตอบกลับ · แก้ไข · ลบ · รายงาน */}
          {!isEditing && (
            // ปุ่มแต่ละอันสูง 36px (COMMENT_ACTION min-h-9) — แตะง่ายบนมือถือ ตัวหนังสือขนาดเท่าเดิม
            <div className="flex flex-wrap items-center gap-x-0.5">
              <span className="px-2 text-xs text-fg-muted">
                {isPending
                  ? 'กำลังส่ง…'
                  : new Date(comment.created_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}
                {comment.editedAt && ' · แก้ไขแล้ว'}
              </span>

              <div className="relative">
                <button
                  type="button"
                  {...reactionTriggerProps(
                    () => setActiveCommentReactionPicker(comment.id),
                    () => setTimeout(() => setActiveCommentReactionPicker((cur) => (cur === comment.id ? null : cur)), 300)
                  )}
                  // ความคิดเห็นที่ยังส่งไม่เสร็จยังไม่มี id จริงใน DB
                  disabled={isPending}
                  onClick={() => {
                    if (consumeLongPress()) return;
                    handleCommentReaction(comment);
                  }}
                  className={cx(
                    COMMENT_ACTION,
                    cLike.likedByMe ? 'bg-[#DB2777]/10 text-link' : 'text-fg-muted hover:bg-[#DB2777]/10 hover:text-fg',
                  )}
                >
                  {cLike.likedByMe ? `${cLike.emoji} ถูกใจแล้ว` : <><Heart className="h-3.5 w-3.5" aria-hidden /> ถูกใจ</>}
                </button>
              </div>

              <button
                disabled={isPending}
                onClick={() => {
                  setReplyTargets((prev) => ({
                    ...prev,
                    [uidOf(post)]: {
                      commentId: comment.id,
                      threadId: comment.parentId ?? comment.id,
                      authorName: comment.author,
                      snippet: commentSnippet(comment),
                    },
                  }));
                  commentInputRefs.current[uidOf(post)]?.focus();
                }}
                className={cx(COMMENT_ACTION, 'text-fg-muted hover:bg-primary-soft hover:text-primary-soft-fg')}
              >
                <Reply className="h-3.5 w-3.5" aria-hidden /> ตอบกลับ
              </button>

              {isMine && !isPending && (
                <button
                  onClick={() => {
                    setConfirmDeleteCommentId(null);
                    setEditingComment({ id: comment.id, text: comment.content });
                  }}
                  className={cx(COMMENT_ACTION, 'text-fg-muted hover:bg-surface-2 hover:text-fg')}
                >
                  แก้ไข
                </button>
              )}

              {canDelete && !isPending &&
                (confirmDeleteCommentId === comment.id ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5 px-1 text-xs">
                    <span className="font-medium text-danger-fg">
                      {comment.parentId ? 'ลบคำตอบนี้?' : 'ลบความคิดเห็นนี้และคำตอบทั้งหมด?'}
                    </span>
                    <Button size="sm" variant="danger" onClick={() => handleDeleteComment(uidOf(post), comment.id)}>
                      ลบ
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setConfirmDeleteCommentId(null)}>
                      ยกเลิก
                    </Button>
                  </span>
                ) : (
                  <button
                    onClick={() => setConfirmDeleteCommentId(comment.id)}
                    className={cx(COMMENT_ACTION, 'text-fg-muted hover:bg-danger-soft hover:text-danger-fg')}
                  >
                    ลบ
                  </button>
                ))}

              {/* รายงาน (ซ่อนกับความคิดเห็นของตัวเอง และความคิดเห็นชั่วคราวที่ยังส่งไม่เสร็จ) */}
              {!isMine && !isPending && activeRole !== 'admin' && (
                <button
                  onClick={() =>
                    setReportTarget({
                      targetType: 'comment',
                      targetId: comment.id,
                      preview: comment.content,
                    })
                  }
                  // มือถือเหลือแค่ไอคอนธง (ข้อความเต็มทำให้ปุ่มตกบรรทัดเดี่ยวที่จอ 360px) — ชื่อปุ่มยังอยู่ใน aria-label
                  className={cx(COMMENT_ACTION, 'min-w-9 justify-center text-fg-muted hover:bg-surface-2 hover:text-fg')}
                  title="รายงานความคิดเห็นไม่เหมาะสม"
                  aria-label="รายงานความคิดเห็นไม่เหมาะสม"
                >
                  <Flag className="h-3.5 w-3.5 sm:h-3 sm:w-3" aria-hidden />
                  <span className="hidden sm:inline">รายงาน</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  /** ความคิดเห็นหลัก + คำตอบเยื้องอยู่ใต้ (ซ้อน 1 ชั้นแบบ Facebook) */
  function renderCommentThreads(post: Post) {
    const list = post.commentsList || [];
    if (list.length === 0) {
      return (
        <p className="py-3 text-center text-sm text-fg-muted">
          ยังไม่มีคอมเมนต์ มาส่งความคิดเห็นคนแรกกันเถอะ
        </p>
      );
    }
    const ids = new Set(list.map((c) => c.id));
    // คำตอบที่ความคิดเห็นหลักหายไป (ไม่ควรเกิด เพราะลบแบบ CASCADE) แสดงเป็นความคิดเห็นหลักแทนการซ่อนเงียบ
    const roots = list.filter((c) => !c.parentId || !ids.has(c.parentId));
    // ความคิดเห็นใหม่ต่อท้ายรายการ → โชว์ VISIBLE_COMMENT_THREADS เธรดท้ายสุด (ล่าสุด ติดช่องพิมพ์)
    // ที่เหลือพับไว้ใต้ปุ่ม "ดูความคิดเห็นทั้งหมด" แทนกล่องเลื่อนในกล่อง (มือถือเลื่อนแล้วติด/ตัดขอบ)
    const uid = uidOf(post);
    const showAll = showAllComments[uid] ?? false;
    const hiddenCount = showAll ? 0 : Math.max(0, roots.length - VISIBLE_COMMENT_THREADS);
    const toggleAll = roots.length > VISIBLE_COMMENT_THREADS && (
      <button
        type="button"
        onClick={() => setShowAllComments((prev) => ({ ...prev, [uid]: !showAll }))}
        aria-expanded={showAll}
        className={buttonClass('secondary', 'md', 'w-full')}
      >
        {showAll ? (
          <><ChevronUp className="h-4 w-4" aria-hidden /> ย่อความคิดเห็น</>
        ) : (
          <><ChevronDown className="h-4 w-4" aria-hidden /> ดูความคิดเห็นทั้งหมด ({list.length})</>
        )}
      </button>
    );
    return (
      <>
        {toggleAll}
        {roots.slice(hiddenCount).map((root) => renderCommentThread(post, root, list))}
      </>
    );
  }

  /** ความคิดเห็นหลัก 1 อัน + คำตอบในเธรด */
  function renderCommentThread(post: Post, root: Comment, list: Comment[]) {
    const replies = list.filter((c) => c.parentId === root.id);
    // ค่าเริ่มต้นโชว์แค่ความคิดเห็นหลัก คำตอบพับไว้ทั้งหมด (ผู้ใช้เลือก 15 ธ.ค. 2569)
    // กดดู / ตอบในเธรดนี้ / กดกล่องอ้างข้อความ จะกางให้เอง
    const expanded = expandedThreads[root.id] ?? false;
    // คนที่ตอบในเธรด (ไม่ซ้ำ สูงสุด 3) โชว์รูปเล็กบนปุ่ม ให้รู้ว่าใครคุยอยู่
    const repliers = [...new Map(replies.map((r) => [r.userId ?? r.author, r])).values()].slice(0, 3);
    return (
      <div key={root.id} className="space-y-2">
        {renderCommentItem(post, root, false)}
        {replies.length > 0 &&
          (expanded ? (
            <div className="ml-5 space-y-2 border-l-2 border-line pl-2 sm:ml-10 sm:pl-3">
              {replies.map((reply) => renderCommentItem(post, reply, true))}
              <button
                type="button"
                onClick={() => setExpandedThreads((prev) => ({ ...prev, [root.id]: false }))}
                className={cx(COMMENT_ACTION, 'text-fg-muted hover:bg-surface-2 hover:text-fg')}
              >
                <ChevronUp className="h-3.5 w-3.5" aria-hidden /> ซ่อนการตอบกลับ
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setExpandedThreads((prev) => ({ ...prev, [root.id]: true }))}
              aria-expanded={false}
              className="ml-5 inline-flex min-h-9 items-center gap-2 rounded-full py-1 pl-1 pr-2.5 text-xs font-semibold text-link transition-colors hover:bg-primary-soft sm:ml-10"
            >
              <span className="flex -space-x-1.5" aria-hidden>
                {repliers.map((r) =>
                  r.userAvatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={r.id} src={sizedSrc(r.userAvatar, 20)} width={20} height={20} loading="lazy" decoding="async" alt="" className="h-5 w-5 rounded-full object-cover ring-2 ring-surface" />
                  ) : (
                    <span
                      key={r.id}
                      className="flex h-5 w-5 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-fg ring-2 ring-surface"
                    >
                      {(r.author || 'CS').substring(0, 1)}
                    </span>
                  )
                )}
              </span>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden /> ดูการตอบกลับ {replies.length} รายการ
            </button>
          ))}
      </div>
    );
  }

  /** กดกล่องอ้างข้อความ → กางเธรดที่ข้อความนั้นอยู่ เลื่อนไปหา แล้วกระพริบให้เห็นว่าอันไหน */
  function jumpToComment(post: Post, targetId: number) {
    const target = (post.commentsList || []).find((c) => c.id === targetId);
    if (!target) {
      showFeedToast('ไม่พบข้อความนี้แล้ว อาจถูกลบไป', 'error');
      return;
    }
    const threadId = target.parentId ?? target.id;
    setExpandedThreads((prev) => ({ ...prev, [threadId]: true }));
    // ข้อความอาจอยู่ในความคิดเห็นเก่าที่พับไว้ใต้ "ดูความคิดเห็นทั้งหมด"
    setShowAllComments((prev) => ({ ...prev, [uidOf(post)]: true }));
    setFlashCommentId(targetId);
    // รอเธรดกางเสร็จ (เฟรมถัดไป) ค่อยเลื่อน
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document.querySelector(`[data-comment-id="${targetId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      )
    );
    setTimeout(() => setFlashCommentId((cur) => (cur === targetId ? null : cur)), 1800);
  }

  /** แถบ "กำลังตอบกลับ" + ช่องพิมพ์ความคิดเห็น (สติกเกอร์/ส่ง) — อยู่ล่างสุดของป๊อปอัป เปิดแล้วพร้อมพิมพ์ทันที */
  function renderCommentComposer(post: Post) {
    const uid = uidOf(post);
    const replyTarget = replyTargets[uid];
    const pendingSticker = pendingStickers[uid];
    const submit = () => {
      handleAddComment(uid);
      setReplyTargets((prev) => ({ ...prev, [uid]: null }));
    };
    return (
      <>
        {replyTarget && (
          <div className="flex items-center justify-between gap-2 rounded-full bg-primary-soft py-1.5 pl-3.5 pr-1.5 animate-fade-in">
            <span className="flex min-w-0 items-center gap-1 text-xs text-primary-soft-fg">
              <Reply className="h-3.5 w-3.5 shrink-0" aria-hidden /> <span className="shrink-0">กำลังตอบกลับ</span>
              <span className="shrink-0 font-semibold">{replyTarget.authorName}</span>
              {replyTarget.snippet && <span className="min-w-0 truncate">: {replyTarget.snippet}</span>}
            </span>
            <button
              type="button"
              onClick={() => setReplyTargets((prev) => ({ ...prev, [uid]: null }))}
              className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-primary-soft-fg transition-colors hover:bg-surface"
            >
              <X className="h-3.5 w-3.5" aria-hidden /> ยกเลิก
            </button>
          </div>
        )}

        <div className="flex items-end gap-2">
          <div className="mb-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold text-on-primary" aria-hidden>
            CS
          </div>
          <div className="relative min-w-0 flex-1">
            {pendingSticker && (
              <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-primary-soft py-1 pl-1.5 pr-1.5 text-xs font-medium text-primary-soft-fg">
                <StickerFace sticker={pendingSticker} size={28} />
                {pendingSticker.name}
                <button
                  type="button"
                  onClick={() => setPendingStickers((prev) => ({ ...prev, [uid]: null }))}
                  className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-surface"
                  aria-label="เอาสติกเกอร์ออก"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
            )}
            {stickerPickerPostId === uid && (
              // มือถือจอแคบ: เลื่อนกล่องไปชิดรูปโปรไฟล์ (-left-10) และจำกัดกว้างตามจอ — เดิมกว้าง 288px ตายตัว ล้นขอบขวาที่จอ 320–360px
              <div className="absolute bottom-full -left-10 z-30 mb-2 w-[min(18rem,calc(100vw-3.5rem))] rounded-2xl border border-line bg-surface p-3 shadow-pop animate-slide-up sm:left-0 sm:w-72">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-semibold text-fg">สติกเกอร์ของฉัน</p>
                  <a href="/shop" className="-my-1 inline-flex min-h-8 items-center rounded-full px-2.5 text-xs font-semibold text-link transition-colors hover:bg-primary-soft">
                    สุ่มเพิ่ม →
                  </a>
                </div>
                {myStickers === null ? (
                  <p className="py-4 text-center text-sm text-fg-muted">กำลังโหลด…</p>
                ) : myStickers.length === 0 ? (
                  <p className="py-4 text-center text-sm text-fg-muted">ยังไม่มีสติกเกอร์ ไปสุ่มที่เมนูละลายแต้มได้เลย</p>
                ) : (
                  <div className="grid max-h-48 grid-cols-4 gap-1.5 overflow-y-auto">
                    {myStickers.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        title={`${st.name} · เหลือ ${st.quantity ?? 0} ชิ้น`}
                        onClick={() => {
                          setPendingStickers((prev) => ({ ...prev, [uid]: st }));
                          setStickerPickerPostId(null);
                          commentInputRefs.current[uid]?.focus();
                        }}
                        className="relative flex items-center justify-center rounded-xl p-1 transition-[background-color,transform] hover:scale-105 hover:bg-surface-2"
                      >
                        <StickerFace sticker={st} size={48} />
                        <span className="absolute bottom-0 right-0 rounded-full bg-fg px-1 text-xs font-medium leading-4 text-surface tabular-nums">
                          ×{st.quantity ?? 0}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <p className="mt-2 text-xs text-fg-muted">ส่ง 1 ครั้งใช้ 1 ชิ้น ใช้แล้วหมดไป</p>
              </div>
            )}
            <CommentTextarea
              autoFocus
              textareaRef={(el) => {
                commentInputRefs.current[uid] = el;
              }}
              value={commentInputs[uid] || ''}
              onChange={(text) => setCommentInputs((prev) => ({ ...prev, [uid]: text }))}
              onSubmit={submit}
              placeholder={replyTarget ? `ตอบกลับ ${replyTarget.authorName}...` : 'เขียนความคิดเห็น...'}
              ariaLabel={replyTarget ? `ตอบกลับ ${replyTarget.authorName}` : 'เขียนความคิดเห็น'}
              className={cx(inputClass, 'rounded-2xl py-2 pl-4 pr-20')}
            >
              <button
                type="button"
                aria-label="เลือกสติกเกอร์"
                title="สติกเกอร์ (จากเมนูละลายแต้ม)"
                onClick={() => toggleStickerPicker(uid)}
                className={`absolute bottom-1 right-10 flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                  stickerPickerPostId === uid ? 'bg-primary-soft text-primary-soft-fg' : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
                }`}
              >
                <Smile className="h-4 w-4" aria-hidden />
              </button>
              {/* ปุ่มส่ง = ปุ่มหลักของช่องความคิดเห็น: วงกลมไล่สีแบรนด์ (ตัวหนังสือ/ไอคอนขาวบน bg-brand ผ่านทุกจุด) */}
              <button
                type="button"
                aria-label="ส่งความคิดเห็น"
                onClick={submit}
                disabled={submittingComment[uid] || (!commentInputs[uid]?.trim() && !pendingSticker)}
                className="absolute bottom-1 right-1 flex h-8 w-8 items-center justify-center rounded-full bg-brand text-on-primary shadow-glow-sm transition-[box-shadow,opacity,transform] hover:shadow-glow active:scale-95 disabled:opacity-40 disabled:shadow-none"
              >
                <Send className="h-4 w-4" aria-hidden />
              </button>
            </CommentTextarea>
          </div>
        </div>
      </>
    );
  }

  /**
   * ป๊อปอัปความคิดเห็นแบบ Facebook: หัว = โพสต์ของใคร, กลาง = เนื้อโพสต์ + ความคิดเห็นทั้งหมด (เลื่อนได้),
   * ล่าง = ช่องพิมพ์ติดขอบล่างเสมอ — มือถือขึ้นเป็นแผ่นจากขอบล่าง จอใหญ่อยู่กลางจอ
   */
  function renderCommentModal() {
    const post = commentModalUid ? feedPosts.find((p) => uidOf(p) === commentModalUid) : undefined;
    if (!post) return null;
    const author = post.author || 'แอดมินระบบ';
    // โพล: หัวเรื่อง = title หรือคำถาม แสดงรายละเอียดเฉพาะที่ไม่ซ้ำ (ตรรกะเดียวกับการ์ดโพลในฟีด)
    const question = post.poll?.question?.trim() ?? '';
    const heading = post.title?.trim() || question;
    const body = post.body?.trim() ?? '';
    const showBody = Boolean(body) && body !== heading && body !== question;

    return (
      <ModalPortal>
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-overlay p-0 sm:items-center sm:p-4" onClick={closeCommentModal}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="comment-modal-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') closeCommentModal();
            }}
            className="flex h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-pop animate-slide-up sm:h-auto sm:max-h-[90dvh] sm:min-h-112 sm:rounded-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
              <h2 id="comment-modal-title" className="min-w-0 truncate text-base font-semibold text-fg">
                โพสต์ของ {author}
              </h2>
              <button
                type="button"
                onClick={closeCommentModal}
                aria-label="ปิด"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <div ref={commentModalScrollRef} className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
              <div className="flex items-center gap-3">
                {/* รูป/ชื่อคนโพสต์ = โปรไฟล์ฉบับย่อ เหมือนบนการ์ดโพสต์ (ปุ่มรูปซ่อนจากโปรแกรมอ่านหน้าจอ เหลือปุ่มชื่อปุ่มเดียว) */}
                <button
                  type="button"
                  tabIndex={-1}
                  aria-hidden
                  disabled={typeof post.authorId !== 'number'}
                  onClick={() => typeof post.authorId === 'number' && setPeekUserId(post.authorId)}
                  className="shrink-0 rounded-full transition-[filter] enabled:cursor-pointer enabled:hover:brightness-95"
                >
                  {post.authorAvatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={sizedSrc(post.authorAvatar, 40)}
                      width={40}
                      height={40}
                      decoding="async"
                      alt=""
                      className="h-10 w-10 rounded-full object-cover ring-2 ring-surface shadow-sm"
                    />
                  ) : (
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary-soft-fg">
                      {post.author ? post.author.substring(0, 2) : 'CS'}
                    </span>
                  )}
                </button>
                <div className="min-w-0">
                  {typeof post.authorId === 'number' ? (
                    <button
                      type="button"
                      onClick={() => setPeekUserId(post.authorId!)}
                      aria-label={`ดูโปรไฟล์ย่อของ ${author}`}
                      className="block max-w-full truncate text-left text-sm font-semibold text-fg underline-offset-2 hover:text-link hover:underline"
                    >
                      {author}
                    </button>
                  ) : (
                    <p className="truncate text-sm font-semibold text-fg">{author}</p>
                  )}
                  <p className="text-xs text-fg-muted">
                    {formatPostDateTime(post.created_at)}
                    {post.category ? ` · ${post.category}` : ''}
                  </p>
                </div>
              </div>

              {heading && <h3 className="mt-3 text-lg font-bold leading-snug text-fg break-words">{heading}</h3>}
              {showBody && (
                <p className="mt-1.5 whitespace-pre-line break-words text-base leading-relaxed text-fg">{body}</p>
              )}
              {post.images && post.images.length > 0 && <PostImageGrid images={post.images} title={heading} />}

              <div className="mt-4 flex items-center justify-between gap-3 border-b border-line pb-3 text-sm text-fg-muted">
                {post.likes > 0 ? (
                  <button
                    type="button"
                    onClick={() => setLikersPost(post)}
                    aria-haspopup="dialog"
                    className="-ml-2 flex min-h-9 min-w-0 items-center gap-2 rounded-full px-2 py-1 text-left transition-colors hover:bg-surface-2 hover:text-fg"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#DB2777]/10 text-[#DB2777]" aria-hidden>
                      <Heart className="h-3.5 w-3.5 fill-current" />
                    </span>
                    <span className="line-clamp-2 min-w-0 leading-snug">
                      {likeSummaryText(post.likes, Boolean(post.isLiked))}
                      <span className="sr-only"> — ดูรายชื่อ</span>
                    </span>
                  </button>
                ) : (
                  <span>ยังไม่มีคนส่งความรัก</span>
                )}
                <span className="shrink-0">{commentCountOf(post)} ความคิดเห็น</span>
              </div>

              <div className="space-y-3 pt-4">{renderCommentThreads(post)}</div>
            </div>

            <div className="space-y-2 border-t border-line bg-surface px-4 py-3 sm:px-5">{renderCommentComposer(post)}</div>
          </div>
        </div>
      </ModalPortal>
    );
  }

  async function handlePostEdited(uid: string, result: PostEditResult) {
    setEditingPost(null);
    setFeedPosts((prev) =>
      prev.map((p) =>
        uidOf(p) === uid
          ? {
              ...p,
              title: result.title,
              body: result.body,
              category: result.category,
              images: result.images,
              editedAt: result.editedAt,
              audience: result.audience,
            }
          : p
      )
    );
    showFeedToast('บันทึกการแก้ไขโพสต์แล้ว', 'success');
    // ตัวเลือกโพลถูกสร้างใหม่ (id เปลี่ยน) — โหลดฟีดใหม่ให้ปุ่มโหวตชี้ตัวเลือกที่ถูกต้อง
    if (result.pollChanged) {
      try {
        const res = await fetch(feedUrl);
        const data = await res.json();
        if (Array.isArray(data?.posts)) setFeedPosts(data.posts);
        else if (Array.isArray(data)) setFeedPosts(data);
      } catch {
        // โหลดใหม่ไม่ได้ก็ยังแสดงข้อความที่แก้แล้ว
      }
    }
  }

  /** วิดเจ็ตคอลัมน์ขวา — ใช้ทั้ง aside (จอใหญ่) และการ์ด "กิจกรรมวันนี้" (มือถือ) ข้อมูลมาจาก props ไม่ได้โหลดเอง */
  function renderSideWidgets() {
    return (
      <>
        <FortuneWidget
          fortuneText={fortuneMessages[fortuneIndex % fortuneMessages.length]}
          isSpinning={isSpinningFortune}
          onSpin={handleSpinFortune}
        />
        <WeeklyTopWidget board={weeklyBoard} />
        <StatsWidget
          totalAlumni={stats?.totalAlumni ?? stats?.approvedUsers ?? 0}
          outstandingAlumni={stats?.outstandingAlumni ?? 0}
        />
        <GalleryWidget unlockedGenerations={unlockedGenerations} userGeneration={userGeneration} />
        <BirthdayWidget alumni={birthdayAlumni} wishedIds={wishedIds} onSendWish={handleSendWish} />
        <LeaderboardWidget entries={leaderboard} />
      </>
    );
  }

  // Share button link copy
  function handleShare(uid: string) {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(`${window.location.origin}/feed#${uid}`);
      setCopiedId(uid);
      setTimeout(() => setCopiedId(null), 2500);
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 xl:gap-x-16 xl:grid-cols-[minmax(0,1fr)_minmax(340px,30%)] mx-auto font-sans items-start px-2 sm:px-4 lg:pl-7 lg:pr-8 relative">

      {/* 360 Explosion & Gravity Fall Particle Overlay */}
      {likersPost && (
        <LikersDialog
          target={targetBody(likersPost)}
          title={likersPost.title || likersPost.poll?.question || likersPost.body?.slice(0, 80) || ''}
          currentUserId={currentUserId}
          onClose={() => setLikersPost(null)}
        />
      )}
      {peekUserId !== null && <ProfilePeekDialog userId={peekUserId} onClose={() => setPeekUserId(null)} />}
      {votersPoll && (
        <PollVotersDialog pollId={votersPoll.pollId} title={votersPoll.title} onClose={() => setVotersPoll(null)} />
      )}

      {floatingHearts.map((particle) => (
        <div
          key={particle.id}
          style={{
            left: `${particle.originX}px`,
            top: `${particle.originY}px`,
            fontSize: `${particle.sizeRem}rem`,
            '--burst-x': `${particle.burstX}px`,
            '--burst-y': `${particle.burstY}px`,
            '--rot': `${particle.rotDeg}deg`,
            '--dur': `${particle.durationSec}s`,
            '--delay': `${particle.delaySec}s`,
          } as React.CSSProperties}
          className="fixed z-50 pointer-events-none animate-pop-fall drop-shadow-xl select-none -translate-x-1/2 -translate-y-1/2"
        >
          {particle.emoji}
        </div>
      ))}

      {/* ===== LEFT COLUMN: ENLARGED & SPACIOUS CUTE FEED ===== */}
      <div className="space-y-4 min-w-0">

        {/* ===== POST REQUEST FORM CARD ===== */}
        {/* กรอบ sticky (จอใหญ่ lg ขึ้นไป): ช่องเหนือการ์ดเป็นกระจกฝ้า (glass บน ::before) ปิดโพสต์ที่เลื่อนผ่านไม่ให้โผล่ชัด แต่ยังเห็นแสงออโรร่าด้านหลัง
            (เดิมพื้นทึบ bg-canvas + เงาไล่สีด้านล่าง กลายเป็นแถบสีเรียบตัดแสงออโรร่าเป็นเส้น)
            ::before สูงแค่ช่องบน + มุมบนของการ์ด · ไล่จางจากขอบบน (mask) ตอนอยู่กับที่จึงไม่เห็นเป็นแถบ */}
        {/* มือถือ/แท็บเล็ต (< lg) ไม่ค้าง: header + แถบเมนูล่างกินจอมากอยู่แล้ว — ฟอร์มไหลไปกับหน้า ไม่มีกล่องเลื่อนซ้อน */}
        <div className="relative z-20 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:-z-10 before:hidden before:h-10 before:glass lg:sticky lg:top-0 lg:-mt-4 lg:pt-4 lg:before:block lg:before:[mask-image:linear-gradient(to_bottom,transparent,#000_14px)]">
        <div className={cx(cardClass, 'lg:max-h-[calc(100dvh-32px)] lg:overflow-y-auto')}>
          {/* ช่องพิมพ์โพสต์ — เดิมเป็นปุ่ม "ร้องขอสร้างโพสต์ / แอดมินจะรีวิว" ทั้งที่โพสต์ขึ้นทันที คนเลยไม่กล้าโพสต์ */}
          <div className="p-4">
            <div className="flex items-center gap-3">
              <IconTile icon={PenLine} tone="brand" size="md" />
              <button
                type="button"
                onClick={() => (showRequestForm ? titleInputRef.current?.focus() : openComposer())}
                className="min-h-11 min-w-0 flex-1 truncate rounded-full border border-control bg-field px-4 text-left text-base text-fg-subtle transition-[border-color,box-shadow] hover:border-primary hover:ring-4 hover:ring-primary/10"
              >
                คิดอะไรอยู่ {currentUserName.split(' ')[0]} เล่าให้เพื่อนๆ ฟังหน่อย…
              </button>
              {showRequestForm ? (
                <button
                  type="button"
                  aria-label="ย่อฟอร์มโพสต์"
                  onClick={() => setShowRequestForm(false)}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
                >
                  <ChevronUp className="h-5 w-5" aria-hidden />
                </button>
              ) : (
                // ปุ่มลัดเปิดฟอร์มเดียวกับช่องพิมพ์ (จอเล็กซ่อนไว้ ให้ช่องพิมพ์กว้างพอ)
                // max-sm:hidden (ไม่ใช่ hidden sm:inline-flex — คลาส hidden แพ้ inline-flex ของ buttonClass ในลำดับ CSS)
                <button type="button" onClick={openComposer} className={buttonClass('primary', 'md', 'shrink-0 max-sm:hidden')}>
                  <Send className="h-4 w-4" aria-hidden /> โพสต์
                </button>
              )}
            </div>
            {!showRequestForm && weeklyBoard && (
              <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-fg-muted sm:pl-[52px]">
                {weeklyBoard.firstPostBonus ? (
                  <Badge tone="brand">
                    <Gift className="h-3.5 w-3.5" aria-hidden /> โพสต์แรกรับ +{weeklyBoard.firstPostBonus} แต้ม
                  </Badge>
                ) : null}
                <span>โพสต์ที่ได้ถูกใจมากสุดประจำสัปดาห์รับสูงสุด {weeklyBoard.prizes[0]} แต้ม</span>
              </p>
            )}
          </div>

          {showRequestForm && (
            <form
              onSubmit={handleSubmitPostRequest}
              className="border-t border-line p-4 sm:p-5 space-y-5"
            >
              {/* Type Switcher: Normal Post vs Poll Survey (segmented control: อันที่เลือก = แคปซูลไล่สีแบรนด์) */}
              <div>
                <p className="mb-1.5 text-sm font-medium text-fg">รูปแบบโพสต์</p>
                <div className="grid grid-cols-2 gap-1 rounded-full bg-surface-2 p-1">
                  {([
                    { type: 'normal', category: 'ทั่วไป', label: 'โพสต์ทั่วไป', Icon: FileText },
                    { type: 'poll', category: 'โพลสำรวจความเห็น', label: 'โพลสำรวจ', Icon: Zap },
                  ] as const).map(({ type, category, label, Icon }) => {
                    const active = requestForm.postType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setRequestForm((f) => ({ ...f, postType: type, category }))}
                        className={cx(
                          'flex min-h-9 items-center justify-center gap-2 rounded-full text-sm transition-[background-color,color,box-shadow]',
                          active ? 'bg-brand font-semibold text-on-primary shadow-glow-sm' : 'font-medium text-fg-muted hover:text-fg',
                        )}
                      >
                        <Icon className="h-4 w-4" aria-hidden />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Category (ตัวเลือกในฟอร์ม = สถานะเลือกแบบเบา primary-soft ไม่แย่งความเด่นจากปุ่มโพสต์) */}
              <div>
                <p className="mb-1.5 text-sm font-medium text-fg">หมวดหมู่</p>
                <div className="flex flex-wrap gap-2">
                  {(requestForm.postType === 'poll'
                    ? ['โพลสำรวจความเห็น', ...categoryOptions.filter((c) => c !== 'โพลสำรวจความเห็น')]
                    : categoryOptions.filter((c) => c !== 'โพลสำรวจความเห็น')
                  ).map((cat) => {
                    const active = requestForm.category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setRequestForm((f) => ({ ...f, category: cat }))}
                        className={choiceChipClass(active)}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* กลุ่มผู้อ่าน — เฉพาะแอดมิน (เจ้าของเว็บขอ 28 ธ.ค. 2569): ประกาศเฉพาะศิษย์เก่า หรือเฉพาะศิษย์ปัจจุบัน
                  คนนอกกลุ่มจะไม่เห็นโพสต์นี้ในฟีดเลย (กรองที่ server) · แอดมิน/อาจารย์ และเจ้าของโพสต์เห็นเสมอ */}
              {activeRole === 'admin' && (
                <div>
                  <p className="mb-1.5 text-sm font-medium text-fg">ใครเห็นโพสต์นี้</p>
                  <div className="flex flex-wrap gap-2">
                    {POST_AUDIENCES.map(({ value, label }) => {
                      const active = requestForm.audience === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setRequestForm((f) => ({ ...f, audience: value }))}
                          className={choiceChipClass(active)}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  {requestForm.audience !== 'all' && (
                    <p className="mt-1.5 text-xs text-fg-muted">
                      สมาชิกนอกกลุ่มนี้จะไม่เห็นโพสต์ในฟีด
                    </p>
                  )}
                </div>
              )}

              {/* Title / Question */}
              <div>
                <label htmlFor="composer-title" className="mb-1.5 block text-sm font-medium text-fg">
                  {requestForm.postType === 'poll' ? 'คำถามโพล' : 'หัวข้อโพสต์'} <span className="text-danger-fg" aria-hidden>*</span>
                </label>
                <input
                  id="composer-title"
                  ref={titleInputRef}
                  type="text"
                  required
                  maxLength={composerTitleMax}
                  value={requestForm.title}
                  onChange={(e) =>
                    setRequestForm((f) => ({
                      ...f,
                      title: e.target.value,
                      pollQuestion: f.postType === 'poll' ? e.target.value : f.pollQuestion,
                    }))
                  }
                  placeholder={
                    requestForm.postType === 'poll'
                      ? 'เช่น อยากให้จัดกิจกรรมคืนสู่เหย้าในธีมแบบไหน?'
                      : 'ใส่หัวข้อโพสต์...'
                  }
                  className={inputClass}
                />
                <p className="mt-1 text-right text-xs tabular-nums text-fg-muted">
                  {requestForm.title.length}/{composerTitleMax}
                </p>
              </div>

              {/* Poll Specific: Dynamic Options List */}
              {requestForm.postType === 'poll' && (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    {/* ดอกจันติดท้ายข้อความ (nbsp) ไม่หลุดไปลอยข้างตัวนับเมื่อขึ้นบรรทัดใหม่ */}
                    <p className="min-w-0 text-sm font-medium text-fg">
                      ตัวเลือกคำตอบ (อย่างน้อย&nbsp;2&nbsp;ตัวเลือก)&nbsp;<span className="text-danger-fg" aria-hidden>*</span>
                    </p>
                    <span className="shrink-0 text-xs tabular-nums text-fg-muted" title="จำนวนตัวเลือก (สูงสุด 6)">
                      {requestForm.pollOptions.length}/6
                    </span>
                  </div>

                  <div className="space-y-2">
                    {requestForm.pollOptions.map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold tabular-nums text-primary-soft-fg" aria-hidden>
                          {idx + 1}
                        </span>
                        <input
                          type="text"
                          required
                          maxLength={60}
                          value={opt}
                          aria-label={`ตัวเลือกที่ ${idx + 1}`}
                          onChange={(e) => handlePollOptionChange(idx, e.target.value)}
                          placeholder={`ตัวเลือกที่ ${idx + 1}...`}
                          className={`${inputClass} min-w-0 flex-1`}
                        />
                        {requestForm.pollOptions.length > 2 && (
                          <button aria-label="ลบตัวเลือกนี้"
                            type="button"
                            onClick={() => handleRemovePollOption(idx)}
                            className="-mr-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-danger-fg"
                            title="ลบตัวเลือกนี้"
                          >
                            <X className="h-4 w-4" aria-hidden />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {requestForm.pollOptions.length < 6 && (
                    <button
                      type="button"
                      onClick={handleAddPollOption}
                      className={buttonClass('secondary', 'md', 'w-full border-dashed')}
                    >
                      + เพิ่มตัวเลือก
                    </button>
                  )}

                  {/* Points per vote reward */}
                  {/* มือถือ: หัวข้ออยู่บรรทัดบน ปุ่ม 3 อันแบ่งความกว้างเท่ากันบรรทัดล่าง */}
                  <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-sm text-fg-muted">แต้มที่คนโหวตได้รับ</span>
                    <div className="flex gap-1.5">
                      {[3, 5, 10].map((pts) => {
                        const active = requestForm.pointsPerVote === pts;
                        return (
                          <button
                            key={pts}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setRequestForm((f) => ({ ...f, pointsPerVote: pts }))}
                            className={choiceChipClass(active, 'flex-1 justify-center whitespace-nowrap tabular-nums sm:flex-none')}
                          >
                            +{pts}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Content / Additional Details */}
              <div>
                <label htmlFor="composer-content" className="mb-1.5 block text-sm font-medium text-fg">
                  {requestForm.postType === 'poll' ? 'รายละเอียดเพิ่มเติม (ไม่บังคับ)' : 'เนื้อหาโพสต์'}{' '}
                  {requestForm.postType === 'normal' && <span className="text-danger-fg" aria-hidden>*</span>}
                </label>
                <AutoGrowTextarea
                  id="composer-content"
                  required={requestForm.postType === 'normal'}
                  minRows={requestForm.postType === 'poll' ? 3 : 6}
                  maxRows={12}
                  maxLength={composerContentMax}
                  value={requestForm.content}
                  onChange={(e) => setRequestForm((f) => ({ ...f, content: e.target.value }))}
                  placeholder={
                    requestForm.postType === 'poll'
                      ? 'อธิบายรายละเอียดของโพลนี้เพิ่มเติม...'
                      : 'เล่าให้เพื่อนๆ ฟังหน่อย...'
                  }
                  className={cx(inputClass, 'block resize-none py-2.5')}
                />
                <p className="mt-1 text-right text-xs tabular-nums text-fg-muted">
                  {requestForm.content.length}/{composerContentMax}
                </p>
              </div>

              <PostImagePicker
                images={requestForm.images}
                onChange={(images) => setRequestForm((f) => ({ ...f, images }))}
                disabled={requestStatus === 'submitting'}
              />

              {/* Submit Button */}
              <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setShowRequestForm(false);
                    setRequestForm(EMPTY_REQUEST_FORM);
                    setRequestStatus('idle');
                  }}
                >
                  ยกเลิก
                </Button>

                <button
                  type="submit"
                  disabled={
                    requestStatus === 'submitting' ||
                    !requestForm.title.trim() ||
                    (requestForm.postType === 'normal' && !requestForm.content.trim()) ||
                    (requestForm.postType === 'poll' &&
                      requestForm.pollOptions.filter((o) => o.trim().length > 0).length < 2)
                  }
                  // ปุ่มหลักเป็นพื้นไล่สี (background-image) — สถานะสำเร็จ/ผิดพลาดต้องปิดภาพไล่สีด้วย ไม่งั้นสีเขียว/แดงถูกทับมองไม่เห็น
                  className={buttonClass(
                    'primary',
                    'md',
                    cx(
                      'min-w-32',
                      requestStatus === 'success' && 'bg-none! bg-success! shadow-none!',
                      requestStatus === 'error' && 'bg-none! bg-danger! shadow-none!',
                    ),
                  )}
                >
                  {requestStatus === 'submitting' ? (
                    <><span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white animate-spin" aria-hidden /> กำลังโพสต์...</>
                  ) : requestStatus === 'success' ? (
                    <><CheckCircle2 className="h-4 w-4" aria-hidden /> โพสต์แล้ว</>
                  ) : requestStatus === 'error' ? (
                    <><AlertTriangle className="h-4 w-4" aria-hidden /> เกิดข้อผิดพลาด ลองใหม่</>
                  ) : requestForm.postType === 'poll' ? (
                    <><Zap className="h-4 w-4" aria-hidden /> สร้างโพล</>
                  ) : (
                    <><Send className="h-4 w-4" aria-hidden /> โพสต์</>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
        </div>

        {/* ===== CATEGORY FILTER ===== */}
        {/* การ์ดชั้นเดียว: หัวเป็นปุ่มซ่อน/แสดง · ชิปเว้นระยะต่อจากหัวเลย ไม่มีกรอบ/เส้นซ้อนข้างใน */}
        {categories.length > 0 && (
          <div className={cx(cardClass, 'px-4 py-3')}>
            <button
              type="button"
              aria-expanded={showCategoryFilter}
              onClick={toggleCategoryFilter}
              className="group flex min-h-9 w-full items-center justify-between gap-3 text-left"
            >
              <span className="flex min-w-0 items-center gap-2.5 text-sm font-semibold text-fg">
                <IconTile icon={Tag} tone="cyan" size="sm" />
                <span className="shrink-0">หมวดหมู่</span>
                {selectedCategory && <span className="min-w-0 truncate font-normal text-fg-muted">· {selectedCategory}</span>}
              </span>
              <span className="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-sm text-fg-muted transition-colors group-hover:bg-surface-2 group-hover:text-fg">
                {showCategoryFilter ? 'ซ่อน' : 'แสดง'}
                <ChevronDown className={`h-4 w-4 transition-transform ${showCategoryFilter ? 'rotate-180' : ''}`} aria-hidden />
              </span>
            </button>

            {showCategoryFilter && (
              // ตัดบรรทัดทุกขนาดจอ — เดิมมือถือเป็นแถวเดียวปัดซ้ายขวา หมวดท้ายๆ ถูกซ่อนจนไม่มีใครเห็น
              <div className="mt-3 flex flex-wrap gap-2">
                {[{ category: null as string | null, count: categories.reduce((sum, c) => sum + c.count, 0) }, ...categories].map(
                  ({ category, count }) => {
                    const isActive = selectedCategory === category;
                    return (
                      <button
                        key={category ?? '__all__'}
                        type="button"
                        aria-pressed={isActive}
                        disabled={isFilteringFeed}
                        onClick={() => handleSelectCategory(category)}
                        className={cx(
                          'inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm transition-[background-color,color,box-shadow] disabled:opacity-50',
                          isActive
                            ? 'border-transparent bg-brand font-semibold text-on-primary shadow-glow-sm'
                            : 'border-line font-medium text-fg-muted hover:bg-surface-2 hover:text-fg',
                        )}
                      >
                        {category ?? 'ทั้งหมด'}
                        {/* ตัวเลขในชิปที่เลือก: พื้นเข้มลงบนไล่สี ตัวหนังสือขาวยังอ่านได้ ≥4.5:1 (พื้นขาวโปร่งแสงไม่ผ่าน) */}
                        <span
                          className={cx(
                            'min-w-5 rounded-full px-1.5 text-center text-xs leading-5 tabular-nums',
                            isActive ? 'bg-black/20 text-on-primary' : 'bg-surface-2 text-fg-muted',
                          )}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  }
                )}
              </div>
            )}
          </div>
        )}

        {/* ===== มือถือ/แท็บเล็ต (< lg): วิดเจ็ตคอลัมน์ขวาพับรวมไว้ใต้ปุ่มเดียว (เดิมไปอยู่ท้ายโพสต์ทั้งหมด ไม่มีใครเลื่อนถึง)
            การ์ดชั้นเดียว: ปุ่มหัวเป็นการ์ด วิดเจ็ตที่กางออกเป็นการ์ดของตัวเองต่อลงมา ไม่ซ้อนการ์ดในการ์ด ===== */}
        <div className="space-y-3 lg:hidden">
          <button
            type="button"
            aria-expanded={showMobileWidgets}
            aria-controls="feed-mobile-widgets"
            onClick={() => setShowMobileWidgets((v) => !v)}
            className={cx(cardClass, 'flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left')}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <IconTile icon={Sparkles} size="sm" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-fg">กิจกรรมวันนี้</span>
                <span className="block truncate text-xs text-fg-muted">
                  {birthdayAlumni.length > 0 ? `วันเกิด ${birthdayAlumni.length} คน · ` : ''}เซียมซี · โพสต์ยอดนิยม · คลังภาพ · ศิษย์เก่าดีเด่น
                </span>
              </span>
            </span>
            <ChevronDown
              className={`h-5 w-5 shrink-0 text-fg-muted transition-transform duration-200 ${showMobileWidgets ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>
          {/* render เฉพาะตอนกาง — ไม่สร้างวิดเจ็ตซ้ำกับ aside โดยไม่จำเป็น */}
          {showMobileWidgets && (
            <div id="feed-mobile-widgets" className="space-y-3">
              {renderSideWidgets()}
            </div>
          )}
        </div>

        {/* ===== POST CARDS ===== */}
        {isFilteringFeed ? (
          <p className="flex items-center justify-center gap-2 py-16 text-center text-sm text-fg-muted" aria-busy="true">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-primary" aria-hidden />
            กำลังโหลด...
          </p>
        ) : sortedFeedPosts.length === 0 ? (
          <div className={cx(cardClass, 'px-6 py-14 text-center')}>
            <IconTile icon={Sparkles} tone="pink" size="lg" className="mx-auto" />
            <p className="mt-4 text-base font-semibold text-fg">
              {selectedCategory ? `ยังไม่มีโพสต์ในหมวด ${selectedCategory}` : 'ยังไม่มีโพสต์บนวอลล์ในขณะนี้'}
            </p>
            {selectedCategory && (
              <button
                type="button"
                onClick={() => handleSelectCategory(null)}
                className={buttonClass('secondary', 'sm', 'mt-4')}
              >
                ดูโพสต์ทั้งหมด
              </button>
            )}
          </div>
        ) : (
          sortedFeedPosts.map((post) => {
            const isLiked = Boolean(post.isLiked);
            const currentEmoji = post.selectedEmoji || (isLiked ? '💖' : '💖');
            const isMenuOpen = activePostMenuId === uidOf(post);

            return (
              <article
                id={uidOf(post)}
                key={uidOf(post)}
                // โพสต์ปักหมุด = การ์ดเด่นขอบไล่สี (border-brand ตั้งพื้น surface เอง ห้ามใส่ bg-* ซ้ำ) + ป้าย "ปักหมุด" เป็นข้อความกำกับ
                className={cx('relative', post.pinned ? 'rounded-card border-brand shadow-card' : cardClass)}
              >
                <div className="p-4 sm:p-5">
                  {/* Post Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {/* รูป/ชื่อคนโพสต์ กดแล้วเปิดโปรไฟล์ฉบับย่อ — ป๊อปอัปเดียวกับคนกดถูกใจ/คอมเมนต์ (เจ้าของเว็บขอ 28 ธ.ค. 2569)
                          ปุ่มรูปซ่อนจากโปรแกรมอ่านหน้าจอ ให้เหลือปุ่มชื่อปุ่มเดียว */}
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-hidden
                        disabled={typeof post.authorId !== 'number'}
                        onClick={() => typeof post.authorId === 'number' && setPeekUserId(post.authorId)}
                        className="shrink-0 rounded-full transition-[filter] enabled:cursor-pointer enabled:hover:brightness-95"
                      >
                        {post.authorAvatar ? (
                          <img
                            src={sizedSrc(post.authorAvatar, 44)}
                            width={44}
                            height={44}
                            loading="lazy"
                            decoding="async"
                            alt=""
                            className="h-10 w-10 sm:h-11 sm:w-11 shrink-0 aspect-square rounded-full object-cover ring-2 ring-surface shadow-sm"
                          />
                        ) : (
                          <span className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 aspect-square items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary-soft-fg">
                            {post.author ? post.author.substring(0, 2) : 'CS'}
                          </span>
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h4 className="min-w-0 break-words text-sm sm:text-base font-semibold text-fg">
                            {typeof post.authorId === 'number' ? (
                              <button
                                type="button"
                                onClick={() => setPeekUserId(post.authorId!)}
                                aria-label={`ดูโปรไฟล์ย่อของ ${post.author || 'ผู้โพสต์'}`}
                                className="cursor-pointer text-left underline-offset-2 hover:text-link hover:underline"
                              >
                                {post.author || 'แอดมินระบบ'}
                              </button>
                            ) : (
                              post.author || 'แอดมินระบบ'
                            )}
                          </h4>
                          {post.isAvailableForMentorship && (
                            <Badge tone="success" className="shrink-0 whitespace-nowrap">
                              <MessageCircle className="h-3 w-3" aria-hidden /> ยินดีให้คำแนะนำ
                            </Badge>
                          )}
                          {post.pinned && (
                            <Badge tone="brand" className="shrink-0 whitespace-nowrap">
                              <Pin className="h-3 w-3" aria-hidden /> ปักหมุด
                            </Badge>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-fg-muted">
                          <span className="whitespace-nowrap">{formatPostDateTime(post.created_at)}</span>
                          {post.editedAt && <span className="whitespace-nowrap">· แก้ไขแล้ว</span>}
                          {audienceBadge(post.audience) && (
                            <>
                              <span aria-hidden>·</span>
                              <Badge tone="neutral" className="shrink-0 whitespace-nowrap" title="โพสต์นี้แสดงเฉพาะกลุ่มที่ผู้ดูแลระบบเลือก">
                                <Users className="h-3 w-3" aria-hidden /> {audienceBadge(post.audience)}
                              </Badge>
                            </>
                          )}
                          {post.category && (
                            <>
                              <span aria-hidden>·</span>
                              <Badge tone={categoryStyle(post.category).tone} className="shrink-0 whitespace-nowrap">
                                {post.poll && post.category === 'โพลสำรวจความเห็น' && <Zap className="h-3 w-3" aria-hidden />}
                                {post.category}
                              </Badge>
                            </>
                          )}
                          {/* ป้ายโพล + แต้มต่อโหวต อยู่ข้างหมวด (เดิมเป็นแถวแยกเหนือคำถาม ดันเนื้อหาโพสต์ลง — เจ้าของเว็บขอย้าย 28 ธ.ค. 2569) */}
                          {post.poll && (
                            <>
                              {post.category !== 'โพลสำรวจความเห็น' && (
                                <Badge tone="primary" className="shrink-0 whitespace-nowrap">
                                  <Zap className="h-3 w-3" aria-hidden /> โพล
                                </Badge>
                              )}
                              <Badge tone="brand" className="shrink-0 whitespace-nowrap tabular-nums" title="แต้มที่ได้ต่อการโหวต 1 ครั้ง">
                                +{post.poll.pointsPerVote ?? 5} แต้ม
                              </Badge>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Post Header Right: Admin Quick Action & Dropdown Menu */}
                    <div className="relative flex shrink-0 items-center gap-1">
                      {/* ลบด่วนของแอดมิน (เดสก์ท็อป — มือถืออยู่ในเมนูสามจุด) เปิดกล่องยืนยันก่อนเสมอ */}
                      {activeRole === 'admin' && (
                        // สีแดงต้องใส่ ! เพราะสีของ ghost (text-fg-muted / hover:bg-surface-2) มาทีหลังในลำดับ CSS
                        // ซ่อนบนมือถือด้วย max-sm:hidden (คลาส hidden แพ้ inline-flex ของ buttonClass)
                        <button
                          onClick={() => setPostToDelete(post)}
                          className={buttonClass('ghost', 'sm', 'max-sm:hidden text-danger-fg! hover:bg-danger-soft! hover:text-danger-fg!')}
                          title="ลบโพสต์ข่าวนี้ (เฉพาะแอดมิน)"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                          <span>ลบโพสต์</span>
                        </button>
                      )}

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setActivePostMenuId(isMenuOpen ? null : uidOf(post));
                        }}
                        className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                          isMenuOpen ? 'bg-surface-2 text-fg' : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
                        }`}
                        title="ตัวเลือกเพิ่มเติม"
                        aria-label="ตัวเลือกเพิ่มเติม"
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                      >
                        <MoreHorizontal className="h-5 w-5" aria-hidden />
                      </button>

                      {isMenuOpen && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 top-11 z-30 w-60 origin-top-right rounded-2xl border border-line bg-surface p-1.5 text-sm shadow-pop animate-popover-down"
                        >
                          <button
                            onClick={() => {
                              handleShare(uidOf(post));
                              setActivePostMenuId(null);
                            }}
                            className={MENU_ITEM}
                          >
                            <Share2 className="h-4 w-4 text-accent" aria-hidden />
                            <span>คัดลอกลิงก์โพสต์</span>
                          </button>

                          {/* แก้ไขโพสต์ — เฉพาะเจ้าของโพสต์ (server ตรวจซ้ำ) */}
                          {post.authorId === currentUserId && (
                            <button
                              onClick={() => {
                                setActivePostMenuId(null);
                                setEditingPost(post);
                              }}
                              className={MENU_ITEM}
                            >
                              <Edit3 className="h-4 w-4 text-link" aria-hidden />
                              <span>แก้ไขโพสต์</span>
                            </button>
                          )}

                          {activeRole !== 'admin' && (
                            <button
                              onClick={() => {
                                setActivePostMenuId(null);
                                setReportTarget({
                                  targetType: post.kind === 'poll' ? 'poll' : 'post',
                                  targetId: post.id,
                                  preview: `${post.title}${post.body ? ` — ${post.body}` : ''}`,
                                });
                              }}
                              className={MENU_ITEM}
                            >
                              <Flag className="h-4 w-4 text-warning-fg" aria-hidden />
                              <span>รายงานโพสต์ไม่เหมาะสม</span>
                            </button>
                          )}

                          {activeRole === 'admin' ? (
                            <>
                              <div className="mx-2 my-1 border-t border-line" />
                              <button
                                onClick={() => {
                                  setActivePostMenuId(null);
                                  handleTogglePin(post);
                                }}
                                className={MENU_ITEM}
                              >
                                <Pin className={`h-4 w-4 text-link ${post.pinned ? 'fill-current' : ''}`} aria-hidden />
                                <span>{post.pinned ? 'เลิกปักหมุด' : 'ปักหมุดไว้บนสุด'}</span>
                              </button>
                              <button
                                onClick={() => {
                                  setActivePostMenuId(null);
                                  setPostToDelete(post);
                                }}
                                className={cx(MENU_ITEM_BASE, 'text-danger-fg hover:bg-danger-soft')}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden />
                                <span>ลบโพสต์นี้ (Admin)</span>
                              </button>
                            </>
                          ) : (
                            <p className="mx-1 mt-1 border-t border-line px-2 pb-1 pt-2 text-xs text-fg-muted">
                              เฉพาะแอดมินสามารถลบโพสต์ได้
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* เนื้อหาโพสต์ — อยู่บนการ์ดตรงๆ ไม่มีกรอบซ้อน (โพสต์โพลรวมหัวข้อ/เนื้อหา/รูปไว้ในส่วนโพลด้านล่าง) */}
                  {!post.poll && (
                    <div className="mt-3 space-y-1.5">
                      {post.title && (
                        <h3 className="text-lg font-bold leading-snug text-fg break-words">{post.title}</h3>
                      )}
                      <ExpandableText text={post.body} className="text-base leading-relaxed text-fg" />
                      {post.images && post.images.length > 0 && <PostImageGrid images={post.images} title={post.title} />}
                    </div>
                  )}

                  {/* Poll (Interactive Real Voting) */}
                  {post.poll && (() => {
                    const poll = post.poll;
                    const totalVotes = poll.options.reduce((sum, o) => sum + (o.votes ?? (o as any).voteCount ?? 0), 0);
                    const userVote = poll.userVotes?.find((v) => v.user_id === currentUserId) ||
                      (poll.hasVoted && poll.userVotedOptionId ? { user_id: currentUserId, option_id: poll.userVotedOptionId } : undefined);
                    const hasVoted = Boolean(
                      poll.hasVoted || poll.votedUserIds?.includes(currentUserId) || userVote
                    );
                    // ฟอร์มสร้างโพลเติม title/content ด้วยคำถามเมื่อผู้ใช้เว้นว่าง — แสดงเฉพาะข้อความที่ไม่ซ้ำกัน
                    const question = poll.question.trim();
                    const heading = post.title?.trim() || question;
                    const subQuestion = question && question !== heading ? question : '';
                    const details = post.body?.trim();
                    const showDetails = Boolean(details) && details !== heading && details !== question;

                    return (
                      <div className="mt-3">
                        <h3 className="text-lg font-bold leading-snug text-fg break-words">{heading}</h3>
                        {subQuestion && <p className="mt-1 text-base font-medium text-fg break-words">{subQuestion}</p>}
                        {showDetails && (
                          <ExpandableText text={details ?? ''} className="mt-1.5 text-base leading-relaxed text-fg" />
                        )}
                        {post.images && post.images.length > 0 && <PostImageGrid images={post.images} title={heading} />}

                        <div className="mt-4 space-y-2">
                          {poll.options.map((opt) => {
                            const optVotes = opt.votes ?? (opt as any).voteCount ?? 0;
                            const percent = totalVotes > 0 ? Math.round((optVotes / totalVotes) * 100) : 0;
                            const isMyChoice = userVote?.option_id === opt.id || poll.userVotedOptionId === opt.id;

                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={hasVoted}
                                aria-pressed={isMyChoice}
                                onClick={(e) => handleVotePoll(uidOf(post), poll.id, opt.id, e)}
                                // ตัวเลือกโพลเป็นปุ่มควบคุม จึงมีขอบได้ · ข้อที่ฉันเลือก = ขอบไล่สีแบรนด์ (border-brand ตั้งพื้น surface เอง)
                                className={cx(
                                  'group relative w-full overflow-hidden rounded-control px-3.5 py-3 text-left transition-[border-color,box-shadow]',
                                  isMyChoice
                                    ? 'border-brand'
                                    : hasVoted
                                      ? 'border border-line bg-surface'
                                      : 'border border-line bg-surface hover:border-primary/60 hover:shadow-card',
                                )}
                              >
                                {/* แถบสัดส่วนคะแนน (มีคนโหวตแล้วจึงแสดง) — ข้อที่ฉันเลือกเป็นไล่สีสดจางๆ ตัวหนังสือบนแถบยังผ่าน 4.5:1 ทั้งสองธีม */}
                                {totalVotes > 0 && (
                                  <span
                                    className={cx(
                                      'absolute inset-y-0 left-0 transition-[width] duration-700 ease-out',
                                      isMyChoice ? 'bg-vivid opacity-15 dark:opacity-20' : 'bg-surface-2',
                                    )}
                                    style={{ width: `${percent}%` }}
                                    aria-hidden
                                  />
                                )}

                                {/* ข้อความตัวเลือกแสดงเต็ม (ตัดบรรทัดได้) — % และจำนวนโหวตกินที่น้อยสุดทางขวา */}
                                <div className="relative flex items-start justify-between gap-2 sm:gap-3">
                                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                                    <span
                                      className={cx(
                                        'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors',
                                        isMyChoice
                                          ? 'bg-brand text-on-primary'
                                          : hasVoted
                                            ? 'border border-control bg-surface'
                                            : 'border border-control bg-surface group-hover:border-primary',
                                      )}
                                      aria-hidden
                                    >
                                      {isMyChoice ? <Check className="h-3.5 w-3.5" /> : null}
                                    </span>
                                    <span className={`min-w-0 flex-1 break-words text-sm leading-6 text-fg sm:text-base ${isMyChoice ? 'font-semibold' : 'font-medium'}`}>
                                      {opt.text}
                                    </span>
                                  </div>

                                  <div className="flex shrink-0 flex-col items-end gap-0.5 pt-0.5 sm:flex-row sm:items-baseline sm:gap-2 sm:pt-0">
                                    {hasVoted && (
                                      <span className="text-sm font-bold tabular-nums text-fg">{percent}%</span>
                                    )}
                                    <span className="whitespace-nowrap text-xs tabular-nums text-fg-muted">{optVotes} โหวต</span>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
                          <span>
                            {hasVoted ? (
                              <span className="flex items-center gap-1 font-medium text-success-fg">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> คุณได้ร่วมโหวตแล้ว
                              </span>
                            ) : (
                              'แตะที่ตัวเลือกเพื่อลงคะแนน'
                            )}
                          </span>
                          <span className="flex items-center gap-2">
                            <span className="tabular-nums">รวม {totalVotes} คะแนนโหวต</span>
                            {/* แอดมินดูได้ว่าใครโหวตข้อไหน (server ตรวจ role ซ้ำ) */}
                            {activeRole === 'admin' && (
                              <button
                                type="button"
                                onClick={() => setVotersPoll({ pollId: poll.id, title: heading })}
                                className="inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 font-semibold text-link transition-colors hover:bg-primary-soft"
                              >
                                <Users className="h-3.5 w-3.5" aria-hidden /> ดูผู้โหวต
                              </button>
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* สรุปถูกใจ / ความคิดเห็น */}
                  <div className="mt-4 flex items-center justify-between gap-3 text-sm text-fg-muted">
                    {/* กดดูรายชื่อคนที่ส่งความรักได้ (มีอย่างน้อย 1 คน) */}
                    {post.likes > 0 ? (
                      <button
                        type="button"
                        onClick={() => setLikersPost(post)}
                        className="-ml-2 flex min-h-9 min-w-0 items-center gap-2 rounded-full px-2 py-1 text-left transition-colors hover:bg-surface-2 hover:text-fg"
                        aria-haspopup="dialog"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#DB2777]/10 text-[#DB2777]" aria-hidden>
                          <Heart className="h-3.5 w-3.5 fill-current" />
                        </span>
                        <span className="line-clamp-2 min-w-0 leading-snug">
                          {likeSummaryText(post.likes, isLiked)}
                          {/* ชื่อปุ่มต้องมีข้อความที่ตาเห็น (WCAG 2.5.3) — เติมคำอธิบายแบบ sr-only แทน aria-label */}
                          <span className="sr-only"> — ดูรายชื่อ</span>
                        </span>
                      </button>
                    ) : (
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#DB2777]/10 text-[#DB2777]" aria-hidden>
                          <Heart className="h-3.5 w-3.5 fill-current" />
                        </span>
                        ส่งความรักคนแรก
                      </span>
                    )}

                    <button
                      onClick={() => openCommentModal(uidOf(post))}
                      aria-haspopup="dialog"
                      className="-mr-2 min-h-9 shrink-0 rounded-full px-2 py-1 transition-colors hover:bg-surface-2 hover:text-fg"
                    >
                      {commentCountOf(post)} ความคิดเห็น
                    </button>
                  </div>

                  {/* ===== ACTION BUTTONS & EMOJI REACTION POPUP ===== */}
                  <div className="relative mt-3 grid grid-cols-3 gap-1.5 border-t border-line pt-3">
                    {activeReactionPicker === uidOf(post) && (
                      <div
                        data-reaction-picker
                        onMouseEnter={() => openReactionPicker(uidOf(post))}
                        onMouseLeave={scheduleReactionPickerClose}
                        className="absolute left-0 -top-14 z-20 flex items-center gap-0.5 rounded-full border border-line bg-surface px-1.5 py-1 shadow-pop animate-slide-up sm:gap-1 sm:px-2.5"
                      >
                        {EMOJI_REACTIONS.map((item) => (
                          <button
                            key={item.emoji}
                            type="button"
                            onClick={(e) => handleSelectEmojiReaction(uidOf(post), item, e)}
                            aria-label={item.label}
                            className="group/emoji relative flex h-10 w-10 items-center justify-center text-xl sm:text-2xl transition-transform hover:-translate-y-1 hover:scale-125"
                          >
                            {item.emoji}
                            <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-fg px-2.5 py-1 text-xs font-medium leading-none text-surface opacity-0 shadow-pop transition-opacity duration-150 group-hover/emoji:opacity-100">
                              {item.label}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* ส่งหัวใจ: ชี้/กดแล้วเป็นพื้นชมพูจาง (ตัวหนังสือยังเป็นสีโทเคน ผ่าน 4.5:1) · มือถือกดค้างเพื่อเลือกอีโมจิ */}
                    <button
                      type="button"
                      onClick={(e) => {
                        if (consumeLongPress()) return;
                        handleToggleLike(uidOf(post), e);
                      }}
                      {...reactionTriggerProps(() => openReactionPicker(uidOf(post)), scheduleReactionPickerClose)}
                      title="แตะเพื่อถูกใจ · กดค้างเพื่อเลือกอีโมจิ"
                      style={{ WebkitTouchCallout: 'none' }}
                      aria-pressed={isLiked}
                      className={cx(
                        POST_ACTION,
                        isLiked
                          ? 'bg-[#DB2777]/10 font-semibold text-link'
                          : 'font-medium text-fg-muted hover:bg-[#DB2777]/10 hover:text-fg',
                      )}
                    >
                      <span className="text-base transition-transform duration-200 group-hover:scale-125" aria-hidden>{currentEmoji}</span>
                      <span>{isLiked ? 'ถูกใจแล้ว' : 'ส่งหัวใจ'}</span>
                    </button>

                    <button
                      onClick={() => openCommentModal(uidOf(post))}
                      aria-haspopup="dialog"
                      className={cx(
                        POST_ACTION,
                        'font-medium',
                        commentModalUid === uidOf(post)
                          ? 'bg-primary-soft text-primary-soft-fg'
                          : 'text-fg-muted hover:bg-primary-soft hover:text-primary-soft-fg',
                      )}
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden />
                      <span>คอมเมนต์</span>
                    </button>

                    <button
                      onClick={() => handleShare(uidOf(post))}
                      className={cx(
                        POST_ACTION,
                        'font-medium',
                        copiedId === uidOf(post)
                          ? 'bg-accent-soft text-accent'
                          : 'text-fg-muted hover:bg-accent-soft hover:text-accent',
                      )}
                    >
                      {copiedId === uidOf(post) ? (
                        <Check className="h-4 w-4" aria-hidden />
                      ) : (
                        <Share2 className="h-4 w-4" aria-hidden />
                      )}
                      <span>{copiedId === uidOf(post) ? 'ก๊อปแล้ว' : 'แชร์'}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
        {!isFilteringFeed && sortedFeedPosts.length > 0 && hasMore && (
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={loadingMore}
            aria-busy={loadingMore}
            className={buttonClass('secondary', 'lg', 'w-full')}
          >
            {loadingMore ? (
              <><span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-primary" aria-hidden /> กำลังโหลด...</>
            ) : (
              'โหลดเพิ่ม'
            )}
          </button>
        )}
      </div>

      {/* ===== RIGHT SIDEBAR: จอกว้าง (xl) ค้างข้างฟีดและเลื่อนแยก · lg–xl อยู่ใต้ฟีด เลื่อนไปกับหน้าปกติ
          มือถือ/แท็บเล็ต (< lg) ซ่อน — วิดเจ็ตชุดเดียวกันอยู่ในการ์ด "กิจกรรมวันนี้" เหนือรายการโพสต์แทน ===== */}
      <aside className="hidden space-y-4 lg:block xl:sticky xl:top-4 xl:max-h-[calc(100dvh-32px)] xl:overflow-y-auto xl:pr-1">
        {renderSideWidgets()}
      </aside>

      {editingPost && (
        <PostEditDialog
          post={editingPost}
          adminLimits={editingPost.authorRole === 'admin'}
          onClose={() => setEditingPost(null)}
          onContentWarning={setContentWarning}
          onSaved={(result) => handlePostEdited(uidOf(editingPost), result)}
        />
      )}

      {renderCommentModal()}

      {/* ===== TOAST — มือถือยกขึ้นเหนือแถบเมนูล่าง · ย้ายไป body และอยู่เหนือป๊อปอัปความคิดเห็น
          (ผลการส่ง/แก้/ลบความคิดเห็นแจ้งตอนป๊อปอัปเปิดอยู่) ===== */}
      {deleteToast && createPortal(
        <div className="fixed inset-x-4 bottom-20 z-[80] animate-slide-up sm:inset-x-auto sm:right-6 lg:bottom-6" role="status" aria-live="polite">
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface py-3 pl-3 pr-2 text-sm font-medium text-fg shadow-pop sm:max-w-md">
            {deleteToast.type === 'success' ? (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-fg" aria-hidden>
                <CheckCircle2 className="h-5 w-5" />
              </span>
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger-fg" aria-hidden>
                <AlertTriangle className="h-5 w-5" />
              </span>
            )}
            <span className="min-w-0 flex-1">{deleteToast.message}</span>
            <button aria-label="ปิดการแจ้งเตือน"
              onClick={() => setDeleteToast(null)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>,
        document.body
      )}

      <ContentWarningModal warning={contentWarning} onClose={() => setContentWarning(null)} />
      <ReportContentDialog
        key={reportTarget ? `${reportTarget.targetType}-${reportTarget.targetId}` : 'closed'}
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onDone={(message) => {
          setReportTarget(null);
          setDeleteToast({ message, type: 'success' });
          setTimeout(() => setDeleteToast(null), 3500);
        }}
      />

      {/* ===== กล่องยืนยันลบโพสต์ (แอดมิน) ===== */}
      {postToDelete && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4 animate-fade-in">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-post-title"
              className="max-h-full w-full max-w-lg space-y-5 overflow-y-auto rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-pop animate-slide-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger-fg">
                  <ShieldAlert className="h-5 w-5" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 id="delete-post-title" className="text-lg font-bold text-fg">ยืนยันการลบโพสต์ข่าว</h3>
                    <Badge tone="danger">Admin Only</Badge>
                  </div>
                  <p className="mt-1 text-sm text-fg-muted">
                    คุณกำลังจะลบโพสต์นี้ออกจากวอลล์/ฟีดของระบบ
                  </p>
                </div>
                <button aria-label="ปิด"
                  onClick={() => {
                    if (!isDeletingPost) setPostToDelete(null);
                  }}
                  disabled={isDeletingPost}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </div>

              <div className="space-y-1.5 rounded-xl bg-surface-2 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-fg-muted">ผู้โพสต์: {postToDelete.author || 'แอดมิน'}</span>
                  {postToDelete.category && (
                    // ป้ายสีกลาง (พื้น surface-2) จะกลืนกับกล่องนี้ — ใช้โทน primary แทน
                    <Badge tone={categoryStyle(postToDelete.category).tone === 'neutral' ? 'primary' : categoryStyle(postToDelete.category).tone}>
                      {postToDelete.category}
                    </Badge>
                  )}
                </div>
                {postToDelete.title && (
                  <p className="font-semibold text-fg">{postToDelete.title}</p>
                )}
                <p className="line-clamp-3 leading-relaxed text-fg-muted">
                  {postToDelete.body}
                </p>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl bg-warning-soft p-3 text-sm text-warning-fg">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <div>
                  <p className="font-medium">คำเตือนการลบข้อมูลถาวร</p>
                  <p className="mt-0.5 leading-relaxed">
                    การลบโพสต์นี้จะลบคอมเมนต์, การส่งความรัก (Likes) และผลโหวตที่เกี่ยวข้องทั้งหมด และไม่สามารถกู้คืนได้
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button variant="secondary" onClick={() => setPostToDelete(null)} disabled={isDeletingPost}>
                  ยกเลิก
                </Button>
                <Button variant="danger" onClick={confirmDeletePost} disabled={isDeletingPost}>
                  {isDeletingPost ? (
                    <>
                      <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white animate-spin" aria-hidden />
                      <span>กำลังลบโพสต์...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="h-4 w-4" aria-hidden />
                      <span>ยืนยันลบโพสต์</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
