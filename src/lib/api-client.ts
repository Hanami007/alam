/**
 * Frontend Browser API Client
 * Used by React Client Components to fetch data from Next.js Backend API routes.
 */

import type { AlbumListResult, AlbumPhoto, AlbumPhotoPage, AlbumSummary } from '@/modules/gallery/album-types';

/** คำขอที่ server ตอบไม่สำเร็จ — message = ข้อความ error ของ server (ภาษาไทย), status = HTTP status */
export class ApiError extends Error {
  status: number;
  data: any;

  constructor(message: string, status: number, data?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export const CONNECTION_ERROR_MESSAGE = 'เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง';

/**
 * ข้อความ error ที่แสดงผู้ใช้ได้ — ApiError มีข้อความไทยจาก server
 * อย่างอื่น (เน็ตหลุด: fetch โยน "Failed to fetch" / "Load failed" ภาษาอังกฤษ) ใช้ fallback แทน
 */
export function apiErrorMessage(err: unknown, fallback: string = CONNECTION_ERROR_MESSAGE): string {
  return err instanceof ApiError && err.message ? err.message : fallback;
}

type SharedResponse = { ok: boolean; status: number; statusText: string; isJson: boolean; data: any };

/**
 * GET ที่ยิงพร้อมกันหลายที่ในหน้า (เช่น AppShell กับหน้าโปรไฟล์ขอ /api/user/profile พร้อมกัน) → ยิงจริงครั้งเดียวแล้วแชร์ผล
 * เก็บแค่ระหว่างที่คำขอยังไม่กลับ — กลับแล้วลบทิ้ง ครั้งต่อไปได้ข้อมูลสดเสมอ (ไม่ใช่แคช)
 */
const inflight = new Map<string, Promise<SharedResponse>>();
/** ตัวนับทำ URL ไม่ซ้ำให้ api.albums.photos(..., { fresh: true }) */
let freshAlbumRequests = 0;
export function getShared(url: string): Promise<SharedResponse> {
  const pending = inflight.get(url);
  if (pending) return pending;
  const p = fetch(url, { headers: { 'Content-Type': 'application/json' } })
    .then(async (res) => {
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      const data = isJson ? await res.json().catch(() => null) : null;
      return { ok: res.ok, status: res.status, statusText: res.statusText, isJson, data };
    })
    .finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const isPlainGet = !options || ((!options.method || options.method === 'GET') && !options.body && !options.headers);
  const res: SharedResponse = isPlainGet
    ? await getShared(url)
    : await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...options?.headers,
        },
      }).then(async (r) => {
        const isJson = (r.headers.get('content-type') || '').includes('application/json');
        return { ok: r.ok, status: r.status, statusText: r.statusText, isJson, data: isJson ? await r.json().catch(() => null) : null };
      });
  const { isJson, data } = res;

  if (!res.ok) {
    // หากได้รับ 401 Unauthorized บน Client ให้นำทางไปยังหน้า Login พร้อม callbackUrl
    if (res.status === 401 && typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      const currentPath = window.location.pathname + window.location.search;
      window.location.href = `/login?callbackUrl=${encodeURIComponent(currentPath)}`;
    }

    const fallbackMessage = isJson
      ? `Request failed with status ${res.status}`
      : `เซิร์ฟเวอร์เกิดข้อผิดพลาด (${res.status}: ${res.statusText || 'Internal Error'})`;

    throw new ApiError(
      data?.error || fallbackMessage,
      res.status,
      data
    );
  }

  return data as T;
}

export const api = {
  // Auth API
  auth: {
    me: () => fetchJson<any>('/api/auth/me'),
  },

  // Feed & Posts API
  feed: {
    getPosts: (limit?: number) => fetchJson<any[]>(limit ? `/api/feed?limit=${limit}` : '/api/feed'),
  },

  // Hall of Fame API
  hof: {
    // /api/hof คืน { candidates, campaign, me (ตั๋วโหวตของฉัน), voterCount } — ดู src/app/api/hof/route.ts
    getCandidates: () =>
      fetchJson<{
        candidates: import('@/modules/hall-of-fame/hof-vote').HofCandidateApiRow[];
        campaign: { id: number; title: string; status: 'open' | 'closed'; periodEnd: string | null } | null;
        me: {
          userId: number;
          generationId: number | null;
          generationNumber: number | null;
          votes: { same_generation: number | null; other_generation: number | null };
        } | null;
        voterCount: number;
        campaignStatus: 'open' | 'closed';
        campaignTitle: string | null;
      }>('/api/hof'),
  },

  // Gallery & Photo Archive API

  // อัลบั้มรูปของสมาชิก (แยกจากคลังภาพ NAS) — ไม่สำเร็จ = throw ApiError (ข้อความ + status จาก server; อัปโหลดเจอ 429 = ครบเพดานรายวัน)
  albums: {
    /** ไม่ส่ง genNumber = รุ่นเริ่มต้นของผู้ใช้ (server ตัดสิน) */
    list: (genNumber?: number) =>
      fetchJson<{ success: true } & AlbumListResult>(
        genNumber === undefined ? '/api/gallery/albums' : `/api/gallery/albums?gen=${encodeURIComponent(String(genNumber))}`
      ),
    create: (input: { genNumber: number; name: string; description?: string | null }) =>
      fetchJson<{ success: true; album: AlbumSummary }>('/api/gallery/albums', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    update: (id: number, input: { name?: string; description?: string | null }) =>
      fetchJson<{ success: true; album: AlbumSummary }>(`/api/gallery/albums/${encodeURIComponent(String(id))}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    remove: (id: number) =>
      fetchJson<{ success: true }>(`/api/gallery/albums/${encodeURIComponent(String(id))}`, { method: 'DELETE' }),
    /**
     * หน้าละ 60 รูป เริ่มหน้า 1
     * fresh = ไม่ร่วมคำขอเดียวกันที่ยังค้างอยู่ (getShared) — โหลดใหม่หลังเพิ่ม/ลบรูปต้องได้ผลหลังการแก้ไขเสมอ
     * (server อ่านแค่ ?page= — ?fresh= มีไว้ให้ URL ไม่ซ้ำเท่านั้น)
     */
    photos: (id: number, page: number, opts?: { fresh?: boolean }) =>
      fetchJson<{ success: true } & AlbumPhotoPage>(
        `/api/gallery/albums/${encodeURIComponent(String(id))}/photos?page=${encodeURIComponent(String(page))}${
          opts?.fresh ? `&fresh=${++freshAlbumRequests}` : ''
        }`
      ),
    /** image = data URL ของรูปที่ย่อแล้ว (compressImageToDataUrl) — ส่งทีละรูป */
    upload: (id: number, image: string) =>
      fetchJson<{ success: true; photo: AlbumPhoto }>(`/api/gallery/albums/${encodeURIComponent(String(id))}/photos`, {
        method: 'POST',
        body: JSON.stringify({ image }),
      }),
    removePhoto: (photoId: number) =>
      fetchJson<{ success: true }>(`/api/gallery/album-photos/${encodeURIComponent(String(photoId))}`, {
        method: 'DELETE',
      }),
  },

  // Alumni & Yearbook API (apimju + local DB)
  alumni: {
    getList: (params?: { query?: string; generation?: string; province?: string; careerType?: string }) => {
      const sp = new URLSearchParams();
      if (params?.query) sp.set('q', params.query);
      if (params?.generation) sp.set('generation', params.generation);
      if (params?.province) sp.set('province', params.province);
      if (params?.careerType) sp.set('careerType', params.careerType);
      return fetchJson<any[]>(`/api/alumni?${sp.toString()}`);
    },
  },

  // Map API
  map: {
    getData: () => fetchJson<{ hometownData: any[]; workplaceData: any[] }>('/api/map'),
  },

  // User Profile & Settings API
  user: {
    getProfile: () => fetchJson<any>('/api/user/profile'),
    updateProfile: (data: {
      name?: string;
      nickname?: string;
      position?: string;
      company?: string;
      bio?: string;
      avatarUrl?: string;
      generation?: string;
      generationOptionId?: number | string;
      provinceOptionId?: number | string;
      workProvinceId?: number | string;
      careerOptionId?: number | string;
      isAvailableForMentorship?: boolean;
      birthDate?: string;
      yearbookPublished?: boolean;
      facebookUrl?: string;
      lineId?: string;
      showContactOnMap?: boolean;
      phone?: string;
      studentStatus?: 'studying' | 'alumni';
      graduationYear?: number;
    }) =>
      fetchJson<any>('/api/user/profile', {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    changePassword: (currentPassword: string, newPassword: string) =>
      fetchJson<{ success: boolean }>('/api/user/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
    getActivity: () => fetchJson<any[]>('/api/user/activity'),
    // บทบาทที่สอง (อาจารย์/บุคลากร · ศิษย์เก่า) — ดู src/modules/profile/services/dual-role.service.ts
    requestDualRole: (data: { staffPosition?: 'teacher' | 'staff'; studentId?: string }) =>
      fetchJson<{ success: boolean; state: import('@/modules/profile/services/dual-role.service').DualRoleState }>(
        '/api/user/dual-role',
        { method: 'POST', body: JSON.stringify(data) }
      ),
    cancelDualRole: () =>
      fetchJson<{ success: boolean; state: import('@/modules/profile/services/dual-role.service').DualRoleState }>(
        '/api/user/dual-role',
        { method: 'DELETE' }
      ),
  },

  // Admin Management API
  admin: {
    getOverview: () => fetchJson<any>('/api/admin/overview'),
    getVerifications: () => fetchJson<any[]>('/api/admin/verifications'),
    getAllUsers: () => fetchJson<any[]>('/api/admin/users'),
    /** ข้อมูลสมาชิกแบบละเอียด (ป๊อปอัปรายละเอียดในหน้ารายชื่อสมาชิก) */
    getMemberDetail: (userId: number, init?: RequestInit) =>
      fetchJson<{ success: boolean; member: any }>(`/api/admin/users/detail?id=${encodeURIComponent(String(userId))}`, init),
    /** รายชื่อสมาชิกตามลำดับ ids เป็นไฟล์ Excel (.xlsx) */
    exportMembersXlsx: async (ids: number[]): Promise<Blob> => {
      const res = await fetch('/api/admin/users/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new ApiError(data?.error || `ส่งออก Excel ไม่สำเร็จ (${res.status})`, res.status, data);
      }
      return res.blob();
    },
    deleteUser: (userId: number) =>
      fetchJson<any>(`/api/admin/users?id=${encodeURIComponent(String(userId))}`, {
        method: 'DELETE',
      }),
    appointGenerationLeader: (userId: number) =>
      fetchJson<{ success: boolean; generationLabel: string; replacedName: string | null }>('/api/admin/generation-leaders', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      }),
    removeGenerationLeader: (userId: number) =>
      fetchJson<{ success: boolean }>(`/api/admin/generation-leaders?userId=${encodeURIComponent(String(userId))}`, {
        method: 'DELETE',
      }),
    setStudentStatus: (userId: number, studentStatus: 'studying' | 'alumni') =>
      fetchJson<any>('/api/admin/users', {
        method: 'PATCH',
        body: JSON.stringify({ id: userId, studentStatus }),
      }),
    verifyUser: (userId: number, decision: 'approved' | 'rejected', remark?: string) =>
      fetchJson<any>('/api/admin/verify', {
        method: 'POST',
        body: JSON.stringify({ userId, decision, remark }),
      }),
    getDualRoles: () =>
      fetchJson<import('@/modules/admin/services/admin.service').PendingDualRole[]>('/api/admin/dual-roles'),
    /** expected = ตำแหน่ง/รหัสที่แอดมินเห็นในคิว — สมาชิกแก้คำขอหลังจากนั้น server ตอบ 400 ให้โหลดใหม่ */
    decideDualRole: (
      userId: number,
      decision: 'approved' | 'rejected',
      expected: import('@/modules/admin/services/admin.service').DualRoleExpected
    ) =>
      fetchJson<{ success: boolean }>('/api/admin/dual-roles', {
        method: 'PATCH',
        body: JSON.stringify({ userId, decision, expected }),
      }),
    revokeDualRole: (userId: number) =>
      fetchJson<{ success: boolean }>(`/api/admin/dual-roles?userId=${encodeURIComponent(String(userId))}`, {
        method: 'DELETE',
      }),
    getAuditLogs: () => fetchJson<any>('/api/admin/audit-logs'),
    // Hall of Fame campaign management (quarterly cycle)
    getHofCampaign: () => fetchJson<any>('/api/admin/hof-campaign'),
    toggleHofCampaign: (status: 'open' | 'closed') =>
      fetchJson<any>('/api/admin/hof-campaign', {
        method: 'POST',
        body: JSON.stringify({ status }),
      }),
    // Yearbook Data Management
    getYearbookList: () => fetchJson<any[]>('/api/admin/yearbook'),
    /** หนังสือรุ่นทีละหน้า (server แบ่งหน้า + กรองรุ่น/เรียงดาว) */
    getYearbookPage: (params: { page: number; pageSize: number; gen?: string; sort?: 'latest' | 'stars'; q?: string; career?: string; province?: string }, init?: RequestInit) => {
      const qs = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
      if (params.gen) qs.set('gen', params.gen);
      if (params.sort) qs.set('sort', params.sort);
      if (params.q) qs.set('q', params.q);
      if (params.career) qs.set('career', params.career);
      if (params.province) qs.set('province', params.province);
      return fetchJson<{ items: any[]; total: number; totalAll: number; page: number; pageSize: number; medalRanks: Record<string, number>; mine: any | null }>(
        `/api/admin/yearbook?${qs.toString()}`,
        init
      );
    },
    /** คนเดียวในหนังสือรุ่น (ลิงก์ /search?user=ID) */
    getYearbookEntry: (id: string | number) => fetchJson<{ item: any | null }>(`/api/admin/yearbook?id=${encodeURIComponent(String(id))}`),
    // Keyword Filter Management
    getKeywords: () => fetchJson<{ keywords: any[] }>('/api/admin/keywords'),
    addKeyword: (keyword: string) =>
      fetchJson<any>('/api/admin/keywords', {
        method: 'POST',
        body: JSON.stringify({ keyword }),
      }),
    removeKeyword: (id: number) =>
      fetchJson<any>(`/api/admin/keywords?id=${id}`, {
        method: 'DELETE',
      }),
    // Wall Widgets Management (เซียมซี — วันเกิดดึงจาก birth_date จริง, อันดับกิจกรรมดึงจาก Top 3 Hall of Fame จริง ไม่ได้จัดการที่นี่)
    getWallWidgets: () =>
      fetchJson<{ fortunes: any[] }>('/api/admin/wall-widgets'),
    addWallFortune: (message: string) =>
      fetchJson<any>('/api/admin/wall-widgets', {
        method: 'POST',
        body: JSON.stringify({ type: 'fortune', message }),
      }),
    removeWallFortune: (id: number) =>
      fetchJson<any>(`/api/admin/wall-widgets?type=fortune&id=${id}`, { method: 'DELETE' }),
  },

  // Public Wall Widgets (หน้าฟีด/วอลล์)
  wall: {
    getWidgets: () =>
      fetchJson<{
        fortunes: any[];
        birthdays: any[];
        leaderboard: any[];
        stats: { totalAlumni: number; outstandingAlumni: number } | null;
      }>('/api/wall-widgets'),
  },
};
