# หลักการตั้งชื่อฐานข้อมูล (DB Naming Convention)

ใช้กับตาราง/คอลัมน์ใหม่ทุกตัว และเป็นเกณฑ์ตัดสินว่าชื่อเดิมตัวไหน "สื่อผิด" ต้องแก้
(การแก้ชื่อทำผ่าน migration เท่านั้น — ล่าสุด `migrations/1750000032000_db-restructure-ms-tr-sys.js`)

## 1. คำนำหน้าชื่อตาราง (ตกลงไว้ 24 พ.ย. 2569 · ใช้จริงตั้งแต่ migration 032)

| คำนำหน้า | ความหมาย | ตาราง |
|---|---|---|
| `ms_` | **ข้อมูลหลัก (master)** — ข้อมูลอ้างอิงที่ตารางอื่นชี้มา เปลี่ยนไม่บ่อย แอดมินดูแล | `ms_users`, `ms_generations`, `ms_locations`, `ms_countries`, `ms_career_types`, `ms_stickers`, `ms_hof_campaigns`, `ms_banned_keywords`, `ms_wall_fortunes`, `ms_generation_leaders`, `ms_generation_unlock_questions` |
| `tr_` | **รายการที่เกิดจากการใช้งาน (transaction/log)** — เพิ่มขึ้นเรื่อยๆ ตามการกระทำของผู้ใช้ | `tr_posts`, `tr_post_images`, `tr_polls`, `tr_poll_options`, `tr_poll_votes`, `tr_post_interactions`, `tr_comment_reactions`, `tr_content_reports`, `tr_point_transactions`, `tr_hof_candidates`, `tr_hof_votes`, `tr_hof_results`, `tr_photo_tags`, `tr_user_verifications`, `tr_notifications`, `tr_audit_logs`, `tr_quote_stars`, `tr_user_titles`, `tr_title_votes`, `tr_sticker_draws`, `tr_user_stickers`, `tr_quote_stickers` |
| `sys_` | **ระบบ** — ใช้ภายในระบบ ไม่ใช่ข้อมูลของผู้ใช้ | `sys_sessions`, `sys_login_attempts`, `sys_settings` |

- ใช้ตัวพิมพ์เล็ก (ตัวใหญ่ทำให้ Postgres ต้องใส่เครื่องหมายคำพูดทุกครั้ง)
- `pgmigrations` เป็นตารางของเครื่องมือ migration ไม่เปลี่ยนชื่อ

## 2. รูปแบบทั่วไป

| สิ่งที่ตั้งชื่อ | รูปแบบ | ตัวอย่าง |
|---|---|---|
| ตาราง | คำนำหน้า + `snake_case` พหูพจน์ | `ms_users`, `tr_content_reports`, `tr_poll_options` |
| คอลัมน์ | `snake_case` เอกพจน์ | `title`, `birth_date` |
| Primary key | `id` | `ms_users.id` |
| ภาษา | อังกฤษเท่านั้น (คำอธิบายภาษาไทยไว้ใน comment ของ migration) | |

## 3. Foreign key — ชื่อต้องบอก "บทบาทในแถวนี้" ไม่ใช่ role ของคนในระบบ

| กรณี | รูปแบบ | ตัวอย่าง |
|---|---|---|
| อ้างถึงเจ้าของ/ตัวหลักของแถว | `<entity>_id` | `post_id`, `user_id`, `poll_id`, `generation_id` |
| อ้างถึงตาราง master ในบทบาทเฉพาะ | `<บทบาท>_<entity>_id` | `hometown_location_id`, `work_location_id`, `career_type_id` |
| อ้างถึง user ที่ **ทำการกระทำ** กับแถวนี้ | `<กริยาช่อง 3>_by` | `requested_by`, `published_by`, `verified_by`, `reported_by`, `resolved_by`, `tagged_by`, `added_by` |
| อ้างถึง user ในบทบาทอื่น | `<บทบาท>_id` / `<บทบาท>_user_id` | `voter_id`, `giver_id`, `receiver_id`, `tagged_user_id` |

**ห้าม** ตั้งชื่อ FK ตาม role ของ user ในระบบ (เช่น `admin_id`) ถ้าคนที่ถูกเก็บไม่จำเป็นต้องมี role นั้น
— ตัวอย่างที่แก้แล้ว: `user_verifications.admin_id` เก็บ id ของ **เพื่อนร่วมรุ่น** ที่ยืนยันตัวตนด้วย
จึงเปลี่ยนเป็น `verified_by`

**ห้าม** ใช้ตารางตัวเลือกรวมหลายหมวด (แบบ `lookup_options` เดิม) — FK บังคับหมวดไม่ได้
ให้แยกตาราง master ต่อหมวด (migration 032 แยกเป็น `ms_generations` / `ms_locations` + `ms_countries` / `ms_career_types`)

## 4. ชนิดข้อมูลเฉพาะ

| ชนิด | รูปแบบ | ตัวอย่าง |
|---|---|---|
| boolean ที่เป็นสถานะ | `is_<คุณสมบัติ>` | `is_hidden`, `is_read`, `is_metro`, `is_featured` |
| boolean ที่เป็นการตั้งค่าการแสดงผล | `show_<ฟิลด์>[_on_<ที่>]` | `show_email`, `show_hometown_on_map` |
| เวลา (timestamptz) | `<เหตุการณ์>_at` | `created_at`, `published_at`, `resolved_at` |
| วันที่ (date) | `<ชื่อ>_date` / `<ชื่อ>_on` | `birth_date`, `given_on` |
| ปี (integer) | `<ชื่อ>_year` | `admission_year`, `expected_graduation_year` |
| URL / path ของไฟล์ | `<ชื่อ>_url` / `<ชื่อ>_path` | `avatar_url`, `photo_path` |
| ค่า enum เก็บเป็นข้อความ | ค่าเป็น `snake_case` + ใส่ `CHECK (... IN (...))` | `status IN ('pending','hidden','deleted','dismissed')` |

## 5. ขนาดฟิลด์ข้อความ

- ข้อความที่ผู้ใช้กรอก: `varchar(n)` โดย `n` ต้องตรงกับ `maxLength` ในหน้าเว็บ
  ค่าทั้งหมดอยู่ที่ `src/lib/field-limits.ts` (ใช้ร่วมกันทั้ง UI และ API) — แก้ค่าที่นั่นต้องเขียน migration แก้คอลัมน์ด้วย
- ค่า enum: `varchar(20)` (หรือ 30 ถ้าค่ายาว)
- `text` ใช้ได้เฉพาะข้อมูลที่ระบบสร้างเองและไม่มีขีดจำกัดตามธรรมชาติ (เช่น `tr_notifications.message`, `tr_audit_logs.metadata`)
- **ห้ามเก็บไฟล์ (base64) ลง DB** — เก็บไฟล์ใน `data/uploads/...` หรือ NAS แล้วเก็บแค่ path

## 6. ประวัติการแก้ชื่อ

| migration | เดิม | ใหม่ | เหตุผล |
|---|---|---|---|
| 017 | `user_verifications.admin_id` | `verified_by` | เก็บทั้งแอดมินและเพื่อนร่วมรุ่นที่ยืนยัน |
| 017 | `posts.admin_id` | `published_by` | คนที่สร้างโพสต์ฝั่งแอดมิน |
| 032 | ทุกตาราง | `ms_` / `tr_` / `sys_` | แยกข้อมูลหลัก รายการ และระบบให้เห็นจากชื่อ |
| 032 | `lookup_options` | `ms_generations`, `ms_locations`, `ms_countries`, `ms_career_types` | FK บังคับหมวดได้ ข้อมูลใน `extra` เป็นคอลัมน์จริง |
| 032 | `generation_option_id` | `generation_id` | ชี้ตาราง `ms_generations` |
| 032 | `hometown_province_id` + `province_option_id` | `hometown_location_id` | 2 คอลัมน์เก็บค่าเดียวกัน รวมเหลือตัวเดียว · รองรับเมืองต่างประเทศ |
| 032 | `work_province_id` | `work_location_id` | ชี้ `ms_locations` (จังหวัดไทย + เมืองต่างประเทศ) |
| 032 | `career_option_id` | `career_type_id` | ชี้ `ms_career_types` |
| 032 | `nas_photo_tags` | `tr_photo_tags` | ระบบแท็กรูปเก่า (`photo_tags` + `media_assets`) ถูกลบ เหลือระบบเดียว |

## 7. ชื่อเดิมที่ยังไม่ตรงหลักแต่ยังไม่แก้ (ใช้หลายจุดในโค้ดและหน้าเว็บ ทำเป็นงานแยก)

| ชื่อ | ควรเป็น | เหตุที่ยังไม่แก้ |
|---|---|---|
| `ms_users.total_points` | `point_balance` | ตอนนี้หมายถึงแต้มคงเหลือ (แยกจาก `lifetime_points`) แต่ชื่อถูกส่งออกไปหน้าเว็บหลายจุด |
| `ms_users.bio` | `yearbook_quote` | ใช้เก็บคำคมหนังสือรุ่น |
| `ms_users.role = 'alumni'` | `'member'` | รวมนักศึกษาปัจจุบันด้วย ค่าถูกเช็กทั้งใน middleware และหน้าเว็บ |
| `ms_users.status` | `account_status` | สับสนกับ `student_status` ได้ |
| `tr_posts.requested_by` / `published_by` | `author_id` | คนเขียนอยู่ 2 คอลัมน์ ต้อง `COALESCE` ทุก query |
| `tr_posts.pinned` | `is_pinned` | ไม่สื่อผิด ใช้หลายจุดใน UI |
| `sys_login_attempts.success` | `is_success` | ไม่สื่อผิด |
