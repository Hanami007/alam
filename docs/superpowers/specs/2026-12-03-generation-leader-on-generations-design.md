# ย้ายหัวหน้ารุ่นไปเป็นคอลัมน์ของ ms_generations

วันที่: 3 ธ.ค. 2569 · สถานะ: อนุมัติแล้ว ("โอเคร")

## เจตนา

เจ้าของงานถามว่าเอา `ms_generation_leaders` ออกได้ไหม (ทำเป็นฟังก์ชัน หรือรวมกับ `ms_users`) แล้วให้คิดวิธีที่ดีที่สุด
ตารางนี้เป็น 1:1 ทั้งสองฝั่ง (UNIQUE user_id และ UNIQUE generation_id) และ `generation_id` ซ้ำกับ `ms_users.generation_id`
ของหัวหน้าเสมอ (โค้ดบังคับตอนแต่งตั้ง แต่ DB ไม่บังคับ → ถ้าแอดมินแก้รุ่นสมาชิก ข้อมูลไม่ตรงกันเงียบๆ)

## แนวทาง

| | แนวทาง | ผล |
|---|---|---|
| ทำเป็นฟังก์ชัน | คำนวณหัวหน้ารุ่นจากข้อมูลอื่น | ❌ ทำไม่ได้ — การแต่งตั้งเป็นข้อมูลที่ต้องเก็บ |
| รวมเข้า ms_users | `is_generation_leader` + partial unique index | ย้ายรุ่นหัวหน้าแล้วตำแหน่งย้ายตามเงียบๆ (ผิด) · คอลัมน์ว่างเกือบทุกแถว |
| **ย้ายไป ms_generations ✅** | `leader_user_id` + FK คู่ (leader_user_id, id) → ms_users (id, generation_id) | DB บังคับครบ: รุ่นละ 1 คน, คนละ 1 รุ่น, หัวหน้าต้องอยู่รุ่นนั้น · ย้ายรุ่นหัวหน้าต้องปลดก่อน |

เจ้าของงานเลือก: ย้ายไป `ms_generations`

## การออกแบบ (migration 039)

- `ms_users`: เพิ่ม `UNIQUE (id, generation_id)` (ให้ FK คู่อ้างได้)
- `ms_generations`: เพิ่ม
  - `leader_user_id integer UNIQUE` + `FOREIGN KEY (leader_user_id, id) REFERENCES ms_users (id, generation_id) ON DELETE SET NULL (leader_user_id)` (ON UPDATE NO ACTION)
  - `leader_appointed_by integer REFERENCES ms_users(id) ON DELETE SET NULL`
  - `leader_appointed_at timestamptz`
  - CHECK: ถ้าไม่มี leader_user_id ต้องไม่มี leader_appointed_by/at
- ย้ายข้อมูลเดิม (2 แถว) แล้ว DROP `ms_generation_leaders` · `down` สร้างตารางคืนจากคอลัมน์
- `leaderService` คง signature เดิม (`getLeaderGeneration`, `listLeaders`, `appoint`, `remove`) เปลี่ยนแค่ SQL
  - appoint: ล้างตำแหน่งเดิมของคนนี้ (ถ้าเป็นหัวหน้ารุ่นอื่น) แล้วตั้ง `leader_user_id` ของรุ่นเขา (แทนคนเดิมถ้ามี) ใน transaction เดียว
  - remove: ล้าง `leader_user_id` ที่เป็นของคนนั้น
- `notification.service` แจ้งหัวหน้ารุ่นผ่าน `ms_generations.leader_user_id` · สถิตินับ `leader_user_id IS NOT NULL`
- ER กลุ่มสมาชิก: เอากล่อง `ms_generation_leaders` ออก, เส้น `ms_users ||--o| ms_generations : "หัวหน้ารุ่น"`, ตัวอย่างข้อมูล, ความสัมพันธ์, หัวเรื่อง 41 ตาราง
- docs ประวัติชื่อ + memory

## เป้าหมายรอง / ไม่ทำ

- ไม่เปลี่ยน API/หน้าเว็บ (ชื่อ field เดิม `isGenerationLeader`, `leaderGeneration`)
- ไม่เพิ่มหัวหน้าหลายคน/รองหัวหน้า/ประวัติหัวหน้า (ประวัติยังอยู่ใน `tr_audit_logs`)

## ล้มเหลวถ้า

- หัวหน้ารุ่นเดิม 2 คนหายหรือย้ายรุ่น · แต่งตั้งคนที่อยู่ต่างรุ่นได้ · ลบสมาชิกที่เป็นหัวหน้าแล้ว error
