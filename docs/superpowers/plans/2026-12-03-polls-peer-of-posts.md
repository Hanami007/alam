# แยกโพลเป็นตารางระดับเดียวกับโพสต์ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ย้ายโพลออกจาก `tr_posts` เป็นตาราง `tr_polls` ที่ยืนเองได้ โดยหน้าวอลล์ฟีดแสดงและทำงานเหมือนเดิม

**Architecture:** migration 038 ย้ายข้อมูลและใส่ "exclusive arc" (`post_id` / `poll_id` ต้องมีอย่างใดอย่างหนึ่ง) ใน
`tr_post_interactions` และ `tr_post_images` · feed.service รับเป้าหมายเป็น `FeedTarget { kind, id }` · หน้าเว็บระบุรายการด้วย kind+id

**Tech Stack:** Next.js 16 App Router, PostgreSQL (`pool` จาก `@/lib/db`), node-pg-migrate, React client component

**Spec:** `docs/superpowers/specs/2026-12-03-polls-peer-of-posts-design.md`

## Global Constraints

- ไม่มี test runner ในโปรเจกต์ — ทดสอบด้วยสคริปต์ `npx tsx scripts/_tmp-test-polls.ts` กับ dev DB (`DATABASE_URL=postgres://alumni:alumni_dev_password@localhost:5435/alumni_db`) แล้วลบสคริปต์ทิ้งตอนจบ ข้อมูลทดสอบต้องลบเองใน `finally`
- **ไม่ commit / push** (เจ้าของงานสั่งเอง) — ขั้น "Commit" ทุกขั้นในแผนนี้ = ข้าม
- ชื่อ field JSON เดิมของหน้าเว็บคงไว้ (`postId`, `title`, `body`, `poll`, …) เพิ่มได้เฉพาะ `kind`, `pollId`
- สำรอง dev DB ก่อนรัน 038 (`pg_dump -Fc` ไปที่ scratchpad) · `down` ของ 038 โยน error
- ข้อความผู้ใช้เป็นภาษาไทยตามโค้ดรอบข้าง

## Review Focus

1. **id ชน:** มีทั้งโพสต์ id N และโพล id N — ถูกใจ/คอมเมนต์/แต้มครั้งแรก/แจ้งเตือน/รายงาน/ลบ ต้องโดนตัวที่ตั้งใจเท่านั้น (ทดสอบใน Task 3, 5)
2. **คอมเมนต์ตอบกลับข้ามเป้าหมาย:** `parentCommentId` ของคอมเมนต์ในโพสต์ ส่งมาพร้อม `pollId` ต้องถูกปฏิเสธ (Task 3)
3. **ลำดับฟีด:** โพลที่ปักหมุดอยู่บนสุดร่วมกับโพสต์ปักหมุด และโพลเดิม 4 อันอยู่ตำแหน่งเดิม (Task 2)
4. **โพลถูกซ่อนจากรายงาน:** ไม่ขึ้นในฟีด และคอมเมนต์/ถูกใจ/โหวตไม่ได้ (Task 3, 5)
5. **deep link เก่า:** แจ้งเตือนเดิมที่ชี้ `#post-<id โพลเดิม>` ถูกแปลงเป็น `#poll-<id>` และเปิดแล้วเลื่อนไปที่การ์ดได้ (Task 1, 6)

---

### Task 1: Migration 038

**Files:**
- Create: `migrations/1750000038000_polls-peer-of-posts.js`
- Test: `scripts/_tmp-test-polls.ts` (ส่วน `migration`)

**Interfaces:**
- Produces (schema): `tr_polls(id, author_id NOT NULL FK ms_users, category FK ms_post_categories ON UPDATE CASCADE, question, description varchar(1000), points_per_vote, status, pinned, is_hidden, created_at, edited_at)` ไม่มี `post_id` ·
  `tr_posts` ไม่มี `post_type` · `tr_post_interactions.poll_id` / `tr_post_images.poll_id` (FK tr_polls ON DELETE CASCADE) + `CHECK (num_nonnulls(post_id, poll_id) = 1)` ·
  unique ถูกใจ `(poll_id, user_id) WHERE type='reaction'` · unique รูป `(poll_id, sort_order)` ·
  `tr_content_reports` / `tr_audit_logs` target_type รับ `'poll'` · `ms_audit_actions`: `pin_poll`, `unpin_poll`, `delete_poll` ·
  `ms_point_reasons`: `comment_poll`(+1), `like_poll`(+1), `unlike_poll`(−1), counts_toward_lifetime = true

- [ ] **Step 1:** สำรอง dev DB → `alumni_db_before_038.dump`
- [ ] **Step 2: เขียนเทสต์ migration** — ก่อนรัน เก็บ snapshot ของโพลเดิม (title, question, content, category, pinned, จำนวนรูป/ถูกใจ/คอมเมนต์ ต่อโพสต์ชนิด poll) ลงไฟล์ JSON ใน scratchpad; หลังรัน assert:
  `count(tr_polls) = 4`, ไม่มีคอลัมน์ `tr_polls.post_id` / `tr_posts.post_type`, แต่ละโพล: `question` = title เดิม, จำนวนรูป/ถูกใจ/คอมเมนต์ตาม `poll_id` เท่า snapshot,
  ledger `like_post`/`unlike_post`/`comment_post` ที่เคยชี้โพสต์โพล = 0 แถว และ `like_poll`+`unlike_poll` = 3 แถว, INSERT interaction ที่ post_id และ poll_id เป็น NULL ทั้งคู่ → error CHECK
- [ ] **Step 3:** เขียน migration ตาม spec หัวข้อ "ฐานข้อมูล" + "ย้ายข้อมูลเดิม" (ลำดับ: เพิ่มคอลัมน์ → เติมค่าจากโพสต์ → ย้าย interactions/images/ledger/reports/audit/notifications → ลบแถวโพสต์ → ลบ `post_id`, `post_type` → ใส่ NOT NULL/CHECK/unique)
- [ ] **Step 4:** `npm run migrate:up` บน dev DB แล้วรันเทสต์ — Expected: PASS ทุกข้อ
- [ ] **Step 5:** สร้าง DB ว่าง `alumni_fresh` → migrate:up ครบ → Expected: `Migrations complete!` (ลบ DB หลัง Task 7)

### Task 2: ฟีดอ่านโพสต์ + โพลรวมกัน

**Files:** Modify `src/modules/feed/services/feed.service.ts` (`FeedPostItem`, `getPosts`, `getCategories`, `getPostById`)

**Interfaces:**
- Produces: `export type FeedKind = 'post' | 'poll'` · `export interface FeedTarget { kind: FeedKind; id: number }` · `FeedPostItem.kind: FeedKind`
  (โพล: `title` = question, `body` = description ?? '', `poll` รูปเดิม, `images` จาก `tr_post_images.poll_id`)
- `getPosts(currentUserId?, category?)` signature เดิม

- [ ] **Step 1: เทสต์** `feed mixes posts and polls`: สร้างโพสต์ A (ไม่ปักหมุด), โพล B (ปักหมุด), โพล C (ไม่ปักหมุด ใหม่กว่า A) หมวด 'ถาม-ตอบ' → `getPosts()` index ของ B < index ของ C < index ของ A, `B.kind === 'poll'`, `B.poll.options.length === 2`; `getPosts(undefined,'ถาม-ตอบ')` มีทั้ง A? (A หมวด 'ทั่วไป' → ไม่มี) มี B, C; `getCategories()` นับโพลด้วย; โพลที่ `is_hidden` ไม่ขึ้น
- [ ] **Step 2:** รันเทสต์ → FAIL (ยังไม่มี kind / คิวรีอ้าง post_type)
- [ ] **Step 3:** implement — คิวรีโพสต์ + คิวรีโพล (ผู้เขียน = `author_id`) รวมแล้วเรียง `pinned DESC, sort_time DESC, created_at DESC` ตัด 50; ดึงคอมเมนต์/รูป/ยอดถูกใจด้วย `post_id = ANY` และ `poll_id = ANY` แยกกัน แล้วผูกกลับตาม kind
- [ ] **Step 4:** รันเทสต์ → PASS

### Task 3: เขียนข้อมูลโพล (สร้าง แก้ ลบ ปักหมุด คอมเมนต์ ถูกใจ)

**Files:** Modify `src/modules/feed/services/feed.service.ts`

**Interfaces (Produces):**
- `submitPostRequest(...)` signature เดิม — ถ้า `postType === 'poll'` สร้างใน `tr_polls` คืน `{ id, kind: 'poll', ... }`; rate limit นับ `tr_posts.requested_by` + `tr_polls.author_id`
- `addComment(target: FeedTarget, userId, content, parentCommentId?, stickerId?)` — แต้มครั้งแรก reason `comment_post` / `comment_poll`, link แจ้งเตือน `/feed#post-<id>` / `/feed#poll-<id>`, parent ต้องอยู่เป้าหมายเดียวกัน
- `toggleLike(target: FeedTarget, userId)` — reason `like_post|unlike_post` / `like_poll|unlike_poll`
- `setPinned(target: FeedTarget, pinned, adminId)` — audit `pin_post|unpin_post` / `pin_poll|unpin_poll`
- `deletePost(target: FeedTarget, adminId)` — audit `delete_post` / `delete_poll`, ปิดรายงาน pending ของเป้าหมายนั้น
- `updatePost(target: FeedTarget, userId, data)` — `data` รูปเดิม; โพล: `title` → question, `content` → description, กติกาล็อกเมื่อมีโหวตคงเดิม
- `export async function deletePostCascade(client, postId)` (โพสต์เท่านั้น) และ `export async function deletePollCascade(client, pollId): Promise<{ poll: { id: number; question: string } | null; imageUrls: string[] }>`
- `votePoll` — เช็ค `tr_polls.is_hidden` และเจ้าของ = `author_id`

- [ ] **Step 1: เทสต์** (ใช้โพสต์ P และโพล Q ที่ **id เท่ากัน** — สร้างจนได้ id ชน หรือ setval ลำดับ): ถูกใจ Q แล้ว like count ของ P ไม่เปลี่ยน; คอมเมนต์แรกใน P และใน Q ได้แต้มทั้งคู่ (คนละ reason); ตอบกลับคอมเมนต์ของ P โดยส่ง target Q → throw; แจ้งเตือนคอมเมนต์ Q มี link `#poll-<id>`; `updatePost(Q)` เปลี่ยนคำถามหลังมีโหวต → throw 'โพลนี้มีคนโหวตแล้ว…'; `setPinned(Q)` เขียน audit `pin_poll`; `deletePost(Q)` ลบโพล ตัวเลือก โหวต คอมเมนต์ แต่ P ยังอยู่; `submitPostRequest(...'poll')` ได้แถวใน `tr_polls` ที่ `author_id` ถูก; โหวต/คอมเมนต์โพลที่ `is_hidden` → error
- [ ] **Step 2:** รัน → FAIL
- [ ] **Step 3:** implement ตาม Interfaces
- [ ] **Step 4:** รัน → PASS

### Task 4: API routes รับ `pollId`

**Files:** Modify `src/app/api/feed/{comment,like,delete,edit,pin}/route.ts`, `src/app/api/feed/request/route.ts` (ส่งผลลัพธ์ที่มี `kind`)

**Interfaces:** Consumes Task 3 · helper ใน `src/modules/feed/feed-target.ts`: `export function targetFromBody(body: { postId?: unknown; pollId?: unknown }): FeedTarget | null` (ต้องมีอย่างใดอย่างหนึ่งเป็นจำนวนเต็มบวก ไม่งั้น null → 400 'ข้อมูลไม่ครบถ้วน')

- [ ] **Step 1: เทสต์** `targetFromBody`: `{postId:3}`→post 3, `{pollId:'4'}`→poll 4, `{}`/`{postId:1,pollId:2}`/`{pollId:-1}`→null
- [ ] **Step 2:** รัน → FAIL · **Step 3:** implement + ใช้ใน 5 routes · **Step 4:** รัน → PASS · `npx tsc --noEmit` ไม่มี error ใหม่

### Task 5: รายงานเนื้อหา, ลบสมาชิก, audit log, สถิติ

**Files:** Modify `src/modules/moderation/services/report.service.ts`, `src/app/api/reports/route.ts`, `src/components/ui/report-content-dialog.tsx` (type `'post' | 'poll' | 'comment'`, ข้อความ "รายงานโพล"), `src/modules/admin/services/admin.service.ts` (deleteUser ลบโพลของคนนั้น + เก็บ path รูป; audit viewer join `tr_polls` แสดง question), `src/modules/admin/services/stats.service.ts` (นับโพสต์ + โพล), คอมโพเนนต์คิวรายงานของแอดมินถ้าสร้างลิงก์จาก `postId`

**Interfaces:** `ReportTargetType = 'post' | 'poll' | 'comment'` · รายการคิวคืน `postId` + `kind` ของการ์ดที่ต้องเปิด (คอมเมนต์: kind ตาม post_id/poll_id ของคอมเมนต์)

- [ ] **Step 1: เทสต์** รายงานโพล Q → `listPending` มีรายการ kind 'poll'; `moderate(hide)` → `tr_polls.is_hidden = true` และ P (id เดียวกัน) ไม่ถูกซ่อน; `moderate(delete)` ลบ Q ผ่าน `deletePollCascade`; รายงานคอมเมนต์ในโพล → kind 'poll'; สถิติ `published_posts` = โพสต์ + โพล
- [ ] **Step 2:** FAIL · **Step 3:** implement · **Step 4:** PASS

### Task 6: หน้าเว็บ

**Files:** Modify `src/modules/feed/components/feed-list.tsx`, `src/modules/feed/components/post-edit-dialog.tsx`

**Interfaces:** Consumes `FeedPostItem.kind`, API `pollId` · helper ในไฟล์: `itemKey(p) = \`${p.kind}-${p.id}\`` ใช้เป็น React key + DOM id (`post-N` / `poll-N` ตรงกับ deep link), `targetBody(p) = p.kind === 'poll' ? { pollId: p.id } : { postId: p.id }`

- [ ] **Step 1:** แทนทุกจุดที่เทียบ/อัปเดต state ด้วย `post.id` ให้เทียบ `itemKey` (106 จุดที่อ้าง id — ตรวจทีละจุด คอมเมนต์ใช้ id คอมเมนต์คงเดิม)
- [ ] **Step 2:** deep link รับ `#post-N` และ `#poll-N`; ปุ่มคัดลอกลิงก์ใช้ `itemKey`; รายงานการ์ดโพลส่ง `targetType: 'poll'`
- [ ] **Step 3:** กล่องแก้ไขโพล: ช่องหัวข้อกับคำถามเป็นช่องเดียว (ส่งเป็น `title` + `poll.question` ค่าเดียวกัน)
- [ ] **Step 4: ตรวจในเบราว์เซอร์** (`npm run dev`): ฟีดแสดงโพลเดิม 4 อันหน้าตาเดิม, ถูกใจ/คอมเมนต์/ตอบกลับ/โหวต/แก้/ลบ/ปักหมุด/คัดลอกลิงก์ บนโพลและโพสต์ทำงาน, เปิด `/feed#poll-<id>` เลื่อนไปการ์ด — Expected: ไม่มี error ใน console
- [ ] **Step 5:** `npx tsc --noEmit` ไม่มี error ใหม่, `npx eslint` ไฟล์ที่แก้ไม่มี error ใหม่

### Task 7: ข้อมูลตัวอย่าง + ตรวจรวม

**Files:** Modify `scripts/sample-data.js` (สร้างโพลลง `tr_polls` พร้อม author/category, clean ลบโพลตัวอย่าง `question LIKE '[ตัวอย่าง]%'`)

- [ ] **Step 1:** `alumni_fresh`: `npm run sample:seed` → `sample:clean` → Expected: ไม่มี error, โพลตัวอย่างหายหมด แล้วลบ `alumni_fresh`
- [ ] **Step 2:** SQL EXPLAIN check ทุกคิวรีใน `src` (สคริปต์ `sqlcheck.mjs` เดิมใน scratchpad) → `missing-object errors 0`
- [ ] **Step 3:** รันเทสต์ทั้งไฟล์อีกรอบ → PASS ทั้งหมด แล้วลบ `scripts/_tmp-test-polls.ts`

### Task 8: เอกสาร + หน้า ER

**Files:** Modify `docs/DB_NAMING_CONVENTION.md` (ประวัติ 038), หน้า ER `er-current.html` ใน scratchpad → publish ทับ artifact เดิม, memory `db-naming-decisions.md`

- [ ] **Step 1:** กลุ่ม 📰 ฟีด: แผนภาพใหม่ (`ms_users` → `tr_posts` และ `tr_polls` คู่กัน, exclusive arc ของ interactions/images, กล่องมีคอลัมน์เวลา), ตัวอย่างข้อมูล (`tr_posts` ไม่มี post_type, `tr_polls` มี author_id/category/pinned/created_at, คอมเมนต์บนโพลใช้ poll_id), แถวความสัมพันธ์ + หมายเหตุ "แยกแล้ว (038)"
- [ ] **Step 2:** flow ที่อ้างโพล + ตัวเลขบนหัวหน้า (จำนวน FK) ให้ตรง · ตรวจโครง HTML (figure/section ปิดครบ, ไม่มี ref ชี้แถวที่ไม่มี) แล้ว publish
