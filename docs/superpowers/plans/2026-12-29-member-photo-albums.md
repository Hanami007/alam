# Member Photo Albums Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an "อัลบั้มรูป" tab to `/gallery` where members create named albums inside their own generation, upload photos (size-limited, EXIF-stripped), browse every generation's albums, and report photos — fully separate from the NAS gallery.

**Architecture:** One migration adds `tr_photo_albums` + `tr_album_photos` and widens the report/audit CHECK constraints. A single server service (`album.service.ts`) owns every permission rule and is called by thin Next.js route handlers; files live in `data/uploads/albums` via new helpers in `upload-storage.ts`, mirroring post images. The client is a set of album components under `src/modules/gallery/components/albums/`, mounted as a tab in the existing gallery page; the existing report system gets a new target type `album_photo`.

**Tech Stack:** Next.js 16.2 App Router (route handlers, client components), React 19, TypeScript, PostgreSQL 16 via `pg`, node-pg-migrate 9, sharp, Tailwind 4 (Aurora tokens). Tests: Node's built-in `node --test` + `fetch` against a dev server on the test DB (no new dependencies).

**Spec:** `docs/superpowers/specs/2026-12-29-member-photo-albums-design.md` (approved 2026-12-29). Read it before Task 1.

## Global Constraints

- Separate from NAS: never touch `ms_gallery_photos`, `tr_photo_tags`, `nas-*.service.ts`, `catalog.service.ts`, or the unlock-quiz flow.
- Permissions are enforced in `album.service.ts` from the session (`getCurrentUser()`), never from client-sent generation values. "My generation" = `ms_users.generation_id`; "Head" = `ms_generations.leader_user_id`.
- Limits (verbatim from spec): JPG/PNG/WebP · original ≤ **10MB** per file · ≤ **10 files** per pick · client resizes to long side ≤ **2048px** and ≤ **1.5MB** · server accepts ≤ **2MB** per photo, re-encodes webp quality **82**, long side ≤ **2048px**, strips all EXIF · ≤ **100 photos per user per day** · ≤ **500 photos per album** · album name ≤ **60** chars (trimmed, unique per generation case-insensitively) · description ≤ **200** chars · photo page size **60**.
- Status codes: 401 not logged in · 403 no permission · 404 not found · 400 validation · 409 duplicate album name or album full · 429 daily upload cap. JSON shape `{ success: false, error: '<Thai message>' }` on failure.
- Album name/description pass `findBannedWords` → `bannedWordsResponse(words, 'ชื่ออัลบั้ม')` (`src/lib/content-filter.ts`).
- Deleting another person's album/photo as Head or admin writes `tr_audit_logs` with action `delete_album` / `delete_album_photo`, target_type `album` / `album_photo`.
- File deletion always happens **after COMMIT** (pattern: `deletePostImageFile` in `adminDbService.deleteUser`).
- Next.js 16 differs from training data: read the relevant file in `node_modules/next/dist/docs/` before writing a route handler or using `useSearchParams` (see `01-app/01-getting-started/04-linking-and-navigating.md`).
- UI: invoke the `frontend-design` skill before Task 6 and keep the existing Aurora design system (tokens/classes already used in `gallery-grid.tsx`, `cx()` helper). No new colors or fonts.
- Test only on the test DB `alumni_loop_test` (container `alumni_db`, port 5435). Never connect to `alam_db` (port 5433). Docker Desktop must be running.
- **Do not `git commit` or push.** The owner commits. Each task ends with a verification step instead of a commit.
- Machine memory is tight: stop the dev server before running `tsc` if free memory < 3GB.

## Review Focus

1. Concurrent uploads at a cap boundary (99 photos today, 3 parallel uploads) must let exactly one through — the cap check and insert run in one transaction holding a lock (Task 3 test `concurrent uploads at daily cap admit exactly one`).
2. Upload to an album that no longer exists returns 404 and leaves no orphan file in `UPLOAD_DIR/albums` (Task 3 test `upload to deleted album leaves no file`).
3. Album names differing only in case/surrounding spaces return 409 with a Thai message, never a 500 from the unique index (Task 2 test `duplicate name ignoring case and spaces is 409`).
4. A hidden photo disappears from members' photo list, `photoCount` and `coverUrl`, but admins still see it with `isHidden: true` (Task 4 test `hidden photo excluded for members, visible to admin`).
5. Permissions follow the uploader's *current* generation: a member moved to another generation can no longer add to the old generation's albums but can still delete their own photos there (Task 3 test `moved member loses upload but keeps own delete`).

---

## Test harness (created in Task 2, used by Tasks 2–5)

Server for tests (background):
```bash
DATABASE_URL="postgresql://alumni:<dev password from docker-compose.yml>@localhost:5435/alumni_loop_test" \
UPLOAD_DIR="<scratchpad>/album-uploads" PORT=3100 npm run dev
```
Tests:
```bash
TEST_DATABASE_URL="<same url>" TEST_UPLOAD_DIR="<same dir>" TEST_BASE_URL="http://localhost:3100" npm run test:albums   # = node --test --test-concurrency=1 "tests/albums/*.test.mjs" (files must run serially)
```

`tests/albums/helpers.mjs` exports:
- `BASE` (from `TEST_BASE_URL`, default `http://localhost:3100`), `UPLOAD_DIR` (from `TEST_UPLOAD_DIR`, required).
- `db(): pg.Pool` — throws unless the URL's database name is exactly `alumni_loop_test`.
- `login(email: string): Promise<string>` — POST `/api/auth/login` `{ identifier: email, password: 'sample1234' }`, returns the cookie header; cached per email.
- `api(cookie: string | null, method: string, path: string, body?: unknown): Promise<{ status: number; json: any }>`.
- `setupFixtures(): Promise<Fixtures>` — via SQL: gen A = `ms_generations.gen_number = 18`, gen B = `19`; set `generation_id` of `sample1@sample.local` (member) and `sample2@sample.local` (head) to A, `sample3@sample.local` (other) to B, `sample4@sample.local` (noGen) to NULL; set gen A `leader_user_id` = head's id; delete albums in A/B (cascade) and `tr_content_reports` where `target_type = 'album_photo'`; empty `UPLOAD_DIR/albums`. Returns `{ genA: { id, genNumber: 18 }, genB: { id, genNumber: 19 }, users: { member, head, other, noGen, admin: 'admin@uni.ac.th' } }` (emails + ids).
- `jpegDataUrl({ width, height, gps }: { width: number; height: number; gps?: boolean }): Promise<string>` — sharp-generated JPEG; `gps: true` adds EXIF GPS via `withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '18/1 47/1 0/1' } })`.
- `noisePngDataUrl(minBytes: number): Promise<string>` — random-pixel PNG at least `minBytes` decoded.
- `albumFiles(): Promise<string[]>` — file names directly in `UPLOAD_DIR/albums` (excluding `_w*` variant dirs).

---

### Task 1: Migration

**Files:**
- Create: `migrations/1750000068000_member-photo-albums.js`

**Interfaces:**
- Produces: tables `tr_photo_albums(id, generation_id, name, description, created_by, created_at, updated_at)` and `tr_album_photos(id, album_id, uploaded_by, image_path, width, height, size_bytes, is_hidden, created_at)` exactly as in the spec's "ข้อมูล" section; report target `'album_photo'`; audit targets `'album'`, `'album_photo'`; audit actions `delete_album`, `delete_album_photo`.

- [ ] **Step 1: Write `up`**
  - Tables per spec, `UNIQUE INDEX tr_photo_albums_gen_name_uq ON tr_photo_albums (generation_id, lower(name))`, `INDEX (generation_id, updated_at DESC)`, `INDEX (album_id, created_at)`, `INDEX (uploaded_by, created_at)`, trigger `tr_photo_albums_set_updated_at BEFORE UPDATE ... EXECUTE FUNCTION set_updated_at()`.
  - `CHECK (char_length(name) BETWEEN 1 AND 60)`, `CHECK (description IS NULL OR char_length(description) <= 200)`.
  - Replace `tr_content_reports.chk_report_target_type` with `('post','poll','comment','album_photo')`.
  - Replace `tr_audit_logs.chk_tr_audit_logs_target_type` with `('user','post','poll','comment','campaign','sticker','album','album_photo')`.
  - `INSERT INTO ms_audit_actions (code, label) VALUES ('delete_album','ลบอัลบั้มรูปของสมาชิก'), ('delete_album_photo','ลบรูปในอัลบั้มของสมาชิก') ON CONFLICT (code) DO NOTHING`.
  - `COMMENT ON TABLE` for both tables (Thai, mention migration 068).
- [ ] **Step 2: Write `down`** — delete `tr_content_reports` rows with `album_photo`, delete `tr_audit_logs` rows with target `album`/`album_photo` or the two new actions, restore both CHECKs to their migration-040 values, delete the two `ms_audit_actions`, drop both tables.
- [ ] **Step 3: Verify up → down → up on the test DB**

Run (from repo root, URL = test DB):
```bash
DATABASE_URL="<test url>" node node_modules/node-pg-migrate/bin/node-pg-migrate.js up --config .node-pg-migrate.json
DATABASE_URL="<test url>" node node_modules/node-pg-migrate/bin/node-pg-migrate.js down --config .node-pg-migrate.json
DATABASE_URL="<test url>" node node_modules/node-pg-migrate/bin/node-pg-migrate.js up --config .node-pg-migrate.json
docker exec alumni_db psql -U alumni -d alumni_loop_test -c "\d tr_album_photos"
docker exec alumni_db psql -U alumni -d alumni_loop_test -c "BEGIN; INSERT INTO tr_content_reports (target_type,target_id,reported_by,reason) SELECT 'album_photo',1,1,code FROM ms_report_reasons LIMIT 1 RETURNING id; ROLLBACK;"
```
Expected: each migrate command ends with `Migrations complete!`; `\d` shows `is_hidden boolean not null default false`; the insert succeeds. (If the reason lookup table has a different name, use any valid reason code from the reason CHECK/FK on `tr_content_reports`.)

---

### Task 2: Album service + album CRUD API

**Files:**
- Create: `src/modules/gallery/services/album.service.ts`
- Create: `src/app/api/gallery/albums/route.ts` (GET, POST)
- Create: `src/app/api/gallery/albums/[id]/route.ts` (PATCH, DELETE)
- Modify: `src/lib/field-limits.ts` — add `albumName: 60`, `albumDescription: 200`
- Create: `tests/albums/helpers.mjs` (see Test harness), `tests/albums/albums.api.test.mjs`

**Interfaces:**
- Consumes: Task 1 tables; `getCurrentUser(): Promise<UserSession | null>` (`src/lib/auth.ts`); `leaderService.getLeaderGeneration(userId)`; `findBannedWords`, `bannedWordsResponse`.
- Produces (exported from `album.service.ts`):
  ```ts
  export class AlbumError extends Error { constructor(public status: 400|403|404|409|429, message: string) }
  export interface AlbumSummary { id: number; name: string; description: string | null; photoCount: number;
    coverUrl: string | null; createdBy: { id: number; name: string } | null; updatedAt: string;
    canEdit: boolean; canDelete: boolean }
  export interface AlbumListResult { generation: { id: number; genNumber: number; label: string };
    myGenNumber: number | null; canCreate: boolean; albums: AlbumSummary[];
    generations: { genNumber: number; label: string; albumCount: number }[] }
  export const albumService: {
    listForGeneration(viewer: UserSession, genNumber: number | null): Promise<AlbumListResult>;
    createAlbum(viewer: UserSession, input: { genNumber: number; name: string; description?: string | null }): Promise<AlbumSummary>;
    updateAlbum(viewer: UserSession, albumId: number, input: { name?: string; description?: string | null }): Promise<AlbumSummary>;
    deleteAlbum(viewer: UserSession, albumId: number): Promise<void>;
  }
  ```
- Route responses: GET `/api/gallery/albums?gen=<n>` → `{ success: true, ...AlbumListResult }`; POST → 201 `{ success: true, album }`; PATCH → `{ success: true, album }`; DELETE → `{ success: true }`. Routes map `AlbumError` to `{ success: false, error }` with its status; banned words return `bannedWordsResponse(...)` as-is.

Rules the service implements (spec "กฎสิทธิ์"): `canCreate` = viewer is admin, or `viewer.generation_id === generation.id` (re-read from DB). `canEdit` = creator, Head of that generation, or admin. `canDelete` = Head/admin always; creator only if every photo in the album has `uploaded_by = creator` (or it is empty). Default generation when `gen` is absent: viewer's generation → else the generation with the most recently updated album → else highest `gen_number`. `generations` = all `ms_generations` with non-null `gen_number`, viewer's own first, then `gen_number` DESC. `photoCount`/`coverUrl` exclude `is_hidden` photos (cover = newest visible photo). Albums ordered by `updated_at DESC`. Head/admin deleting an album they did not create → audit log `delete_album`. Deleting an album collects its photos' `image_path`s for file deletion after COMMIT (the file helper arrives in Task 3 — here delete rows only and leave a single clearly marked call site that Task 3 fills).

- [ ] **Step 1: Write the harness and failing tests** in `tests/albums/albums.api.test.mjs` (call `setupFixtures()` in `before`):
  - `unauthenticated list is 401` — `api(null,'GET','/api/gallery/albums')` → 401.
  - `default generation is my own` — member GET without `gen` → `generation.genNumber === 18`, `myGenNumber === 18`, `canCreate === true`.
  - `no-generation user defaults to latest and cannot create` — noGen GET → `canCreate === false`, `myGenNumber === null`.
  - `member creates album in own generation` — POST `{ genNumber: 18, name: 'รับปริญญา 2559' }` → 201, `album.canEdit === true`.
  - `member cannot create in other generation` — member POST `{ genNumber: 19, name: 'x' }` → 403.
  - `duplicate name ignoring case and spaces is 409` — POST `{ genNumber: 18, name: '  รับปริญญา 2559 ' }` → 409; also `'Trip'` then `'trip'` → 409.
  - `name over 60 chars is 400` — 61 chars → 400; empty/whitespace-only name → 400.
  - `other generation can view but not create` — other GET `?gen=18` → albums length ≥ 1, `canCreate === false`, every album `canEdit === false`.
  - `head can rename member album, other cannot` — head PATCH name → 200; other PATCH → 403.
  - `admin creates in any generation` — admin POST `{ genNumber: 19, name: 'แอดมิน' }` → 201.
  - `creator deletes own empty album; head deletes any with audit log` — member creates + DELETE → 200; head DELETE on a member's album → 200 and `SELECT count(*) FROM tr_audit_logs WHERE action='delete_album' AND target_id=<id>` = 1.
- [ ] **Step 2: Run tests to verify they fail**

Run: start the test server (see harness), then `npm run test:albums` (TEST_* env set)
Expected: FAIL — routes return 404.

- [ ] **Step 3: Implement** `field-limits.ts` additions, `album.service.ts` (parameterized SQL only, transactions for create/delete), and both route files (handler signature as in `src/app/api/uploads/posts/[file]/route.ts`: `{ params }: { params: Promise<{ id: string }> }`). Map unique-violation (`23505`) to `AlbumError(409, 'มีอัลบั้มชื่อนี้ในรุ่นแล้ว')`.
- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test:albums` (TEST_* env set) → all Task 2 tests PASS.

- [ ] **Step 5: Verify types** — `node --max-old-space-size=3072 node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` → no errors in new files (stale `.next/*/validator.ts` errors about the deleted announcement route are pre-existing and ignored).

---

### Task 3: Photo upload, listing, deletion, file serving

**Files:**
- Modify: `src/lib/upload-storage.ts` — album image helpers + `albums` in `VARIANT_SOURCES`
- Create: `src/app/api/uploads/albums/[file]/route.ts` (GET, same shape as the posts route, using album helpers and `readUploadVariant('albums', …)`)
- Create: `src/app/api/gallery/albums/[id]/photos/route.ts` (GET, POST)
- Create: `src/app/api/gallery/album-photos/[photoId]/route.ts` (DELETE)
- Modify: `src/modules/gallery/services/album.service.ts` — photo methods; fill Task 2's file-deletion call site
- Create: `tests/albums/photos.api.test.mjs`

**Interfaces:**
- Consumes: Task 2 `albumService`, `AlbumError`, `AlbumSummary`.
- Produces in `upload-storage.ts`:
  ```ts
  export const ALBUM_IMAGE_URL_PREFIX = '/api/uploads/albums/';
  export function isAlbumImageFileName(name: string): boolean;          // /^[a-f0-9-]{36}\.webp$/
  export async function saveAlbumImageFromDataUrl(dataUrl: string): Promise<{ path: string; width: number; height: number; sizeBytes: number }>;
  export async function deleteAlbumImageFile(imagePath: string | null | undefined): Promise<void>; // also deletes variants
  export async function readAlbumImageFile(fileName: string): Promise<{ data: Buffer; contentType: string } | null>;
  ```
  Constants: `MAX_ALBUM_IMAGE_BYTES = 2 * 1024 * 1024`, `ALBUM_IMAGE_MAX_SIDE = 2048`, webp quality 82, `.rotate()` before resize, no `withMetadata` (EXIF dropped). Thai errors: unsupported type → `'รองรับเฉพาะรูป JPG, PNG หรือ WebP'`; too big → `'รูปต้องมีขนาดไม่เกิน 2MB ต่อรูป (หลังย่อ)'`; unreadable → `'ไม่สามารถอ่านไฟล์รูปภาพนี้ได้'`.
- Produces in `album.service.ts`:
  ```ts
  export interface AlbumPhoto { id: number; url: string; width: number; height: number;
    uploadedBy: { id: number; name: string } | null; createdAt: string; isHidden: boolean;
    canDelete: boolean; canReport: boolean }
  export interface AlbumPhotoPage { album: AlbumSummary & { generation: { genNumber: number; label: string } };
    canUpload: boolean; page: number; pageSize: 60; total: number; photos: AlbumPhoto[] }
  albumService.listPhotos(viewer: UserSession, albumId: number, page: number): Promise<AlbumPhotoPage>;
  albumService.addPhoto(viewer: UserSession, albumId: number, dataUrl: string): Promise<AlbumPhoto>;
  albumService.deletePhoto(viewer: UserSession, photoId: number): Promise<void>;
  ```
- Routes: GET `/api/gallery/albums/[id]/photos?page=1` → `{ success: true, ...AlbumPhotoPage }`; POST body `{ image: string }` → 201 `{ success: true, photo }`; DELETE `/api/gallery/album-photos/[photoId]` → `{ success: true }`.

Rules: `canUpload` = admin or `viewer.generation_id === album.generation_id` (current DB value). Photos ordered `created_at ASC, id ASC`; members never receive `is_hidden` photos (admins do). `canDelete` = uploader, Head of the album's generation, admin. `canReport` = not the uploader. `addPhoto` order: permission check → `saveAlbumImageFromDataUrl` → transaction: `SELECT ... FROM tr_photo_albums WHERE id=$1 FOR UPDATE` (404 if gone) → album photo count ≥ 500 → 409 `'อัลบั้มนี้มีรูปครบ 500 รูปแล้ว'` → `SELECT pg_advisory_xact_lock(hashtext('album-upload'), viewer.id)` → viewer's photos since the start of today in Asia/Bangkok (`created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok')`) ≥ 100 → 429 `'วันนี้เพิ่มรูปครบ 100 รูปแล้ว ลองใหม่พรุ่งนี้'` → insert → `UPDATE tr_photo_albums SET updated_at = now()` → COMMIT. Any failure after the file was saved deletes the file. Head/admin deleting someone else's photo → audit `delete_album_photo` with metadata `{ albumId, uploadedBy }`.

- [ ] **Step 1: Write failing tests** in `tests/albums/photos.api.test.mjs` (fixtures + one album in gen A created by member in `before`):
  - `member uploads a photo; stored file is webp ≤2048px without EXIF` — `jpegDataUrl({ width: 3000, height: 2000, gps: true })` → 201; sharp `.metadata()` of `UPLOAD_DIR/albums/<file>` → `format === 'webp'`, `Math.max(width, height) <= 2048`, `exif === undefined`.
  - `served file is public and immutable` — `fetch(BASE + photo.url)` → 200, `content-type: image/webp`, `cache-control` contains `immutable`; `?w=384` → 200.
  - `other generation cannot upload` — other POST → 403.
  - `over 2MB is 400` — `noisePngDataUrl(2.2 * 1024 * 1024)` → 400.
  - `non-image data is 400` — `{ image: 'data:image/png;base64,' + Buffer.from('hello').toString('base64') }` → 400.
  - `upload to deleted album leaves no file` — POST to album id 999999 → 404 and `albumFiles()` count unchanged.
  - `daily cap is 429` — insert 100 rows for member via SQL (`image_path` dummy, `created_at = now()`) → upload → 429.
  - `concurrent uploads at daily cap admit exactly one` — member's today count = 99 via SQL, fire 3 uploads with `Promise.all` → exactly one 201, two 429.
  - `album full is 409` — 500 rows in a fresh album via SQL → upload → 409.
  - `list returns photos in upload order with permissions` — other GET photos → `canUpload === false`, each photo `canDelete === false`, `canReport === true`; member sees own photo `canDelete === true`, `canReport === false`.
  - `member cannot delete others' photo; head can, with audit` — other DELETE member's photo → 403; head DELETE → 200, file gone from `albumFiles()`, audit row `delete_album_photo` exists.
  - `moved member loses upload but keeps own delete` — upload as member, SQL set member `generation_id` = gen B; member POST → 403; member DELETE own photo → 200; restore generation.
  - `deleting an album removes its files` — album with 2 photos deleted by head → both files gone.
- [ ] **Step 2: Run to verify they fail** — `node --test tests/albums/photos.api.test.mjs` → FAIL (404 routes).
- [ ] **Step 3: Implement** storage helpers, serving route, photo routes, service methods, and Task 2's file-deletion call site.
- [ ] **Step 4: Run all album tests** — `npm run test:albums` (TEST_* env set) → all PASS (Task 2 tests still pass).
- [ ] **Step 5: Verify types** — same `tsc` command as Task 2 → no new errors.

---

### Task 4: Report integration

**Files:**
- Modify: `src/modules/moderation/services/report.service.ts` — type, create check, queue, resolve
- Modify: `src/components/ui/report-content-dialog.tsx` — accept `'album_photo'`, label `'รูปในอัลบั้ม'`
- Modify: `src/modules/admin/components/content-report-queue.tsx` — label + thumbnail
- Create: `tests/albums/reports.api.test.mjs`

**Interfaces:**
- Consumes: `deleteAlbumImageFile` (Task 3). `/api/reports` and `/api/admin/reports` validate with `REPORT_TARGET_TYPES`, so they need no change (confirm by reading both).
- Produces: `ReportTargetType = 'post' | 'poll' | 'comment' | 'album_photo'`; `REPORT_TARGET_TYPES` includes it; `ReportQueueItem` gains `imageUrl: string | null` (album photo path, else null); queue `preview` for album photos = `` `รูปในอัลบั้ม "${albumName}" · ${generationLabel}` ``; `authorId` = `uploaded_by`; `isHidden` = `tr_album_photos.is_hidden`; `postId` = null.
- `resolve('album_photo', id, action, adminId)`: `hide`/`unhide` → `UPDATE tr_album_photos SET is_hidden`; `delete` → `DELETE FROM tr_album_photos WHERE id=$1 RETURNING image_path, album_id`, bump the album's `updated_at`, delete the file after COMMIT via `deleteAlbumImageFile`; `dismiss` unchanged. Audit rows keep `report_${action}` with target_type `album_photo`.
- Reporting own photo: creating an `album_photo` report whose `uploaded_by` = reporter → error surfaced as 400 `'รายงานรูปของตัวเองไม่ได้'`; a missing photo → 404/400 consistent with how posts behave.

- [ ] **Step 1: Write failing tests** in `tests/albums/reports.api.test.mjs`:
  - `other member reports a photo` — other POST `/api/reports` `{ targetType: 'album_photo', targetId, reason: <a valid reason code>, detail: 'ไม่อยากให้ลง' }` → success.
  - `uploader cannot report own photo` → 400.
  - `admin queue shows album photo with thumbnail` — admin GET the endpoint `content-report-queue.tsx` uses → item with `targetType === 'album_photo'`, `imageUrl` starting `/api/uploads/albums/`, `preview` contains `รูปในอัลบั้ม`.
  - `hidden photo excluded for members, visible to admin` — admin resolve `hide` → member GET photos: photo absent, album `photoCount` decreased, `coverUrl` ≠ hidden photo url; admin GET: present with `isHidden === true`; `unhide` restores.
  - `admin delete via report removes row and file`.
- [ ] **Step 2: Run to verify they fail** — `node --test tests/albums/reports.api.test.mjs` → FAIL (invalid target type).
- [ ] **Step 3: Implement** the service/type changes and both UI changes (queue: thumbnail `<img src={sizedSrc(item.imageUrl, 96)} alt="" …>` beside the preview, type label `album_photo: 'รูปในอัลบั้ม'`, an image icon from `lucide-react`).
- [ ] **Step 4: Run all album tests** — `npm run test:albums` (TEST_* env set) → all PASS.

---

### Task 5: Account deletion cleanup

**Files:**
- Modify: `src/modules/admin/services/admin.service.ts` — inside `deleteUser`'s transaction, before the user row is deleted
- Create: `tests/albums/delete-user.api.test.mjs`

**Interfaces:**
- Consumes: `deleteAlbumImageFile` (Task 3).
- Behaviour (spec, data section): `SELECT id, album_id, image_path FROM tr_album_photos WHERE uploaded_by = $1`; delete those rows; `DELETE FROM tr_photo_albums WHERE (id = ANY(<affected album ids>) OR created_by = $1) AND NOT EXISTS (SELECT 1 FROM tr_album_photos p WHERE p.album_id = tr_photo_albums.id)`; bump `updated_at` of affected albums that remain; after the existing COMMIT, delete the collected files next to the existing `postImageRows` cleanup.

- [ ] **Step 1: Write failing test** `delete-user.api.test.mjs` with a throwaway user created by SQL in gen A (approved, password hash copied from `sample1@sample.local`, email `albumtemp@sample.local`): temp creates album X and uploads 2 photos; member uploads 1 photo into X; temp creates empty album Y; member creates empty album Z. Admin DELETE `/api/admin/users?id=<temp>` → 200. Assert: temp's 2 rows and files gone; X exists with `created_by IS NULL` and member's photo intact; Y deleted; Z exists.
- [ ] **Step 2: Run to verify it fails** — X/Y assertions fail (photo rows remain with `uploaded_by` NULL; Y remains).
- [ ] **Step 3: Implement** in `deleteUser`.
- [ ] **Step 4: Run all album tests** — `npm run test:albums` (TEST_* env set) → all PASS.

---

### Task 6: Gallery tab UI

**REQUIRED:** invoke the `frontend-design` skill first; keep the Aurora design system already used by `src/modules/gallery/components/gallery-grid.tsx`.

**Files:**
- Modify: `src/app/gallery/page.tsx` — tabs `คลังภาพเก่า` / `อัลบั้มรูป`, synced to `?tab=albums`
- Modify: `src/lib/api-client.ts` — `albums` namespace
- Create: `src/lib/compress-image.ts`
- Create: `src/modules/gallery/album-types.ts` — client-safe copies/re-exports of `AlbumSummary`, `AlbumListResult`, `AlbumPhoto`, `AlbumPhotoPage` (type-only; client code must not import `album.service.ts`)
- Create under `src/modules/gallery/components/albums/`: `album-browser.tsx`, `album-form-dialog.tsx`, `album-detail.tsx`, `album-uploader.tsx`, `album-lightbox.tsx`

**Interfaces:**
- Consumes: routes and types from Tasks 2–4; `ReportContentDialog` with `targetType: 'album_photo'`; `formatThaiDate` (`src/lib/thai-date.ts`); `sizedSrc` (`src/lib/image-src.ts`).
- Produces:
  ```ts
  // src/lib/compress-image.ts — JPEG output, mirrors the loop in post-image-picker.tsx (leave that file unchanged)
  export async function compressImageToDataUrl(file: File, opts: { maxSide: number; maxBytes: number }): Promise<string>;

  // src/lib/api-client.ts
  api.albums.list(genNumber?: number);
  api.albums.create(input: { genNumber: number; name: string; description?: string | null });
  api.albums.update(id: number, input: { name?: string; description?: string | null });
  api.albums.remove(id: number);
  api.albums.photos(id: number, page: number);
  api.albums.upload(id: number, image: string);
  api.albums.removePhoto(photoId: number);
  ```
  Writes must surface the server's `{ error }` text and HTTP status to the caller (the uploader branches on 429).

Behaviour (spec "หน้าตา"):
- URL state: `?tab=albums&gen=<n>&album=<id>`; back button returns from album to list. `useSearchParams` inside a `<Suspense>` boundary per the Next 16 docs.
- `album-browser`: generation selector (own generation first, labelled `(รุ่นของฉัน)`), album cards (cover `sizedSrc(coverUrl, 320)`, name, `N รูป`), `+ สร้างอัลบั้ม` only when `canCreate`; another generation shows `ดูได้อย่างเดียว — เพิ่มรูปได้เฉพาะรุ่นของคุณ`; empty states `ยังไม่มีอัลบั้ม — สร้างอัลบั้มแรกของรุ่นได้เลย` (own) / `รุ่นนี้ยังไม่มีอัลบั้ม` (other).
- `album-form-dialog`: name (maxLength 60, counter) + description (maxLength 200); server errors inline (409 duplicate, banned words).
- `album-detail`: back link, name, `N รูป`, creator, `+ เพิ่มรูป` when `canUpload`, `แก้ไข` / `ลบอัลบั้ม` when allowed (confirm before delete), thumbnail grid `sizedSrc(url, 240)`, `โหลดเพิ่ม` while `photos.length < total`.
- `album-uploader`: `<input type="file" accept="image/jpeg,image/png,image/webp" multiple>`; client rejects >10 files (`เลือกได้ครั้งละไม่เกิน 10 รูป`), >10MB (`ใหญ่เกิน 10MB`), wrong type; compress each with `{ maxSide: 2048, maxBytes: 1.5 * 1024 * 1024 }`; upload **sequentially**; per-file status `กำลังย่อ` / `กำลังส่ง` / `เสร็จ` / server error text; on 429 stop the remaining files and show the message; refresh the grid when done.
- `album-lightbox`: `role="dialog"`, `aria-modal`, focus trap, Escape closes, ←/→ navigate; image `sizedSrc(url, 1280)`; uploader name + `formatThaiDate(createdAt)`; `ลบรูป` when `canDelete` (confirm); `รายงานรูปนี้` when `canReport` (opens `ReportContentDialog`); admins see a `ซ่อนอยู่` badge on hidden photos.
- Works at 390px and desktop; visible keyboard focus; every icon-only button has an `aria-label`.

- [ ] **Step 1: Read** `node_modules/next/dist/docs/01-app/01-getting-started/04-linking-and-navigating.md` (useSearchParams / Suspense) and invoke the `frontend-design` skill.
- [ ] **Step 2: Implement** the files above.
- [ ] **Step 3: Verify types and lint** — `tsc` (as Task 2) → no new errors; `npx eslint src/app/gallery src/modules/gallery src/lib/compress-image.ts src/lib/api-client.ts` → 0 errors in new/changed code.
- [ ] **Step 4: Browser test on the test server** (viewports 390×844 and 1366×900), logged in as `sample1@sample.local`:
  - `/gallery` → `อัลบั้มรูป` tab → gen 18 selected by default.
  - Create an album → it appears; upload 3 photos at once → per-file progress → grid shows 3; lightbox ←/→ and Escape work.
  - Switch to gen 19 → notice shown, no `สร้างอัลบั้ม` / `เพิ่มรูป`.
  - As `sample3@sample.local`: open a gen-18 photo → `รายงานรูปนี้` → submit; as admin: queue shows the thumbnail; hide → member no longer sees it.
  - Pick 11 files → `เลือกได้ครั้งละไม่เกิน 10 รูป`; a >10MB file → `ใหญ่เกิน 10MB`.
  - The `คลังภาพเก่า` tab still loads and behaves as before.
  Expected: all pass; one screenshot per viewport for the review.

---

### Task 7: Final verification

- [ ] **Step 1:** `npm run test:albums` (TEST_* env set) after a fresh `setupFixtures()` → all PASS (record the summary line).
- [ ] **Step 2:** stop the dev server, run `tsc` → only the pre-existing `.next/*/validator.ts` errors; `npx eslint` on every new/modified file → 0 errors.
- [ ] **Step 3:** `git status` lists only files named in this plan (plus `tests/albums/`); no NAS files changed; no script references port 5433 or `alam_db`.
- [ ] **Step 4:** report to the owner: files changed, test results, and the deploy note — migration `1750000068000` runs via `bash deploy/02-deploy.sh --pull --build`; album files live in `data/uploads/albums` (not in pg_dump).
