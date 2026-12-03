# ย้ายหัวหน้ารุ่นไปที่ ms_generations — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ตัด `ms_generation_leaders` ทิ้ง ย้ายการแต่งตั้งหัวหน้ารุ่นไปเป็นคอลัมน์ `ms_generations.leader_user_id` ที่ DB บังคับกติกาครบ
**Architecture:** migration 039 + เปลี่ยน SQL ภายใน `leaderService` / `notification.service` / stats โดยคง interface เดิม
**Tech Stack:** PostgreSQL 16 (ใช้ `ON DELETE SET NULL (col)`), node-pg-migrate, Next.js service layer
**Spec:** `docs/superpowers/specs/2026-12-03-generation-leader-on-generations-design.md`

## Global Constraints

- ไม่มี test runner — ทดสอบด้วย `npx tsx scripts/_tmp-test-leaders.ts` กับ dev DB แล้วลบทิ้งตอนจบ · ไม่ commit
- สำรอง dev DB ก่อนรัน 039 · ชื่อ field API เดิมห้ามเปลี่ยน

## Review Focus

1. แต่งตั้งคนที่ `generation_id` ไม่ตรงกับรุ่น (ยิง SQL ตรง) → DB ปฏิเสธ (Task 1)
2. ลบสมาชิกที่เป็นหัวหน้า → รุ่นนั้นไม่มีหัวหน้า ไม่ error (Task 1)
3. แต่งตั้งหัวหน้าใหม่ทับคนเดิมในรุ่นเดียวกัน → คนเดิมหลุด, `replacedName` ถูก (Task 2)
4. แอดมินเปลี่ยนรุ่นของหัวหน้า → DB ปฏิเสธจนกว่าจะปลด (Task 1)
5. ผู้สมัครใหม่ → แจ้งเตือนถึงหัวหน้ารุ่นของรุ่นนั้นคนเดียว (Task 2)

---

### Task 1: Migration 039

**Files:** Create `migrations/1750000039000_generation-leader-on-generations.js` · Test `scripts/_tmp-test-leaders.ts` (section `migration`)

- [ ] **Step 1:** สำรอง DB · เทสต์ (RED): snapshot หัวหน้าเดิม (user_id, generation_id) → หลังรัน `ms_generation_leaders` ไม่มี, `ms_generations.leader_user_id` ตรง snapshot ครบ; ใน transaction ที่ ROLLBACK: ตั้ง `leader_user_id` เป็นคนต่างรุ่น → FK error; `UPDATE ms_users SET generation_id` ของหัวหน้า → FK error; `DELETE` สมาชิกที่เป็นหัวหน้า (สร้างผู้ใช้ชั่วคราว) → `leader_user_id` ของรุ่นนั้นเป็น NULL
- [ ] **Step 2:** เขียน migration ตาม spec → `migrate:up` → เทสต์ PASS · DB ว่าง migrate ครบ

### Task 2: leaderService / notification / stats

**Files:** Modify `src/modules/member/services/leader.service.ts`, `src/modules/notifications/services/notification.service.ts`, `src/modules/admin/services/stats.service.ts`, comment ใน `src/modules/admin/services/admin.service.ts`, `src/modules/member/services/member.service.ts`
**Interfaces (คงเดิม):** `getLeaderGeneration(userId) → {id,label}|null`, `listLeaders() → GenerationLeader[]`, `appoint(userId, actorId) → {generationLabel, replacedName}`, `remove(userId, actorId) → boolean`

- [ ] **Step 1:** เทสต์ (RED ก่อนแก้ — คิวรีอ้างตารางที่ไม่มีแล้ว): appoint A (รุ่น X) → `getLeaderGeneration(A)` = X; appoint B (รุ่น X เดียวกัน) → `replacedName` = ชื่อ A และ A ไม่เป็นหัวหน้าแล้ว; `listLeaders()` มี B; `remove(B)` → true และรุ่น X ว่าง; แจ้งเตือนผู้สมัครใหม่รุ่น X ถึงหัวหน้าคนเดียว; สถิติ `generationLeaders` = จำนวน `leader_user_id IS NOT NULL` · คืนค่าหัวหน้าเดิมใน finally
- [ ] **Step 2:** แก้ SQL → เทสต์ PASS · sqlcheck 0 missing · tsc ไม่มี error ใหม่ · e2e: หน้าแอดมินแต่งตั้ง/ปลดผ่าน `/api/admin/generation-leaders`

### Task 3: sample data + docs + ER

- [ ] `scripts/sample-data.js` (ถ้าอ้างตารางเดิม) · DB ว่าง seed/clean · `docs/DB_NAMING_CONVENTION.md` ประวัติ 039 + รายชื่อ ms_ · ER กลุ่มสมาชิก + หัวเรื่อง 41 ตาราง · memory
