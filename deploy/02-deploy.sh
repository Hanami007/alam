#!/bin/bash
# ==============================================================
# 02-deploy.sh — Deploy / Update ระบบ alam
# ปรับจาก template กลางให้ตรงกับ alam (Next.js เดี่ยว + Postgres, พอร์ต 4007)
# ==============================================================
# วิธีใช้:
#   bash deploy/02-deploy.sh              # Deploy ปกติ
#   bash deploy/02-deploy.sh --build      # Force rebuild image
#   bash deploy/02-deploy.sh --pull       # git pull ก่อน deploy
#
# สติกเกอร์ (ไม่บังคับ): ถ้ามี ~/sticker-import/stickers.json อยู่ สคริปต์จะนำเข้าให้เองหลัง deploy
#   (เปลี่ยนโฟลเดอร์ได้ด้วย STICKER_IMPORT_DIR=/path) — รูปไม่อยู่ใน git เพราะ repo เป็น public
#   ต้อง scp โฟลเดอร์ขึ้นมาเอง ชื่อซ้ำจะถูกข้าม จึง deploy ซ้ำกี่รอบก็ไม่เกิดของซ้ำ
# ==============================================================

set -euo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
COMPOSE_FILE="$PROJECT_DIR/docker-compose.prod.yml"
ENV_FILE="$PROJECT_DIR/.env"

DO_BUILD=false
DO_PULL=false
for arg in "$@"; do
    case $arg in
        --build) DO_BUILD=true ;;
        --pull)  DO_PULL=true ;;
        *) echo -e "${RED}Unknown option: $arg${NC}"; exit 1 ;;
    esac
done

echo -e "${BLUE}══════════════════════════════════════════════════${NC}"
echo -e "${BLUE}   alam Deploy — อัพเดทระบบ${NC}"
echo -e "${BLUE}══════════════════════════════════════════════════${NC}"
echo ""

if [ ! -f "$COMPOSE_FILE" ]; then
    echo -e "${RED}✗ ไม่พบ docker-compose.prod.yml ที่: $COMPOSE_FILE${NC}"
    exit 1
fi

if [ ! -f "$ENV_FILE" ]; then
    echo -e "${YELLOW}⚠️  ไม่พบ .env — กำลังคัดลอกจาก .env.production...${NC}"
    if [ -f "$PROJECT_DIR/.env.production" ]; then
        cp "$PROJECT_DIR/.env.production" "$ENV_FILE"
        echo -e "${YELLOW}  ⚠️  กรุณาแก้ไขค่า secrets ใน .env ก่อน deploy!${NC}"
        echo -e "${YELLOW}  แก้ไขด้วย: nano $ENV_FILE${NC}"
        exit 1
    else
        echo -e "${RED}✗ ไม่พบ .env.production — สร้างก่อน: cp .env.production.example .env.production${NC}"
        exit 1
    fi
fi

# ── ตรวจรหัสผ่าน DB: ห้ามว่าง / ห้ามเป็นค่าตัวอย่างหรือรหัส dev ที่อยู่ใน repo ──
DB_PW_LINE=$(grep -E '^POSTGRES_PASSWORD=' "$ENV_FILE" | tail -n1 | cut -d= -f2-)
if [ -z "$DB_PW_LINE" ]; then
    echo -e "${RED}✗ ยังไม่ได้ตั้ง POSTGRES_PASSWORD ใน .env${NC}"
    exit 1
fi
case "$DB_PW_LINE" in
    *changeme*|alumni_dev_password|postgres|password|123456)
        echo -e "${YELLOW}⚠️  POSTGRES_PASSWORD ใน .env ยังเป็นค่าตัวอย่าง/รหัสที่เดาง่าย — ควรเปลี่ยนเป็นรหัสสุ่ม เช่น: openssl rand -base64 24${NC}"
        echo -e "${YELLOW}   (DB ที่สร้างไปแล้วต้องเปลี่ยนด้วย ALTER USER ใน psql และแก้ DATABASE_URL ให้ตรงกันด้วย)${NC}"
        ;;
esac
unset DB_PW_LINE

# ── 1. Git Pull (ถ้าใช้ --pull) ──
if [ "$DO_PULL" = true ]; then
    echo -e "${YELLOW}[1/6] Git Pull — ดึงโค้ดล่าสุด...${NC}"
    cd "$PROJECT_DIR"
    git pull origin master
    echo -e "${GREEN}✓ Git pull เสร็จสิ้น${NC}"
    echo ""
else
    echo -e "${YELLOW}[1/6] ข้ามขั้นตอน Git Pull (ใช้ --pull เพื่อ pull)${NC}"
    echo ""
fi

# ── 2. สร้างโฟลเดอร์ data ──
echo -e "${YELLOW}[2/6] ตรวจสอบโฟลเดอร์ data...${NC}"
mkdir -p "$PROJECT_DIR/data/db"
mkdir -p "$PROJECT_DIR/data/backups"
# รูปโปรไฟล์ที่อัปโหลด — app รันเป็น uid 1001 (user nextjs ใน Dockerfile) ต้องเขียนได้
mkdir -p "$PROJECT_DIR/data/uploads/avatars" "$PROJECT_DIR/data/uploads/posts"
# ตั้ง owner เป็น uid 1001 — ลองตามลำดับ: chown ตรง → sudo (ถ้าใช้ได้โดยไม่ต้องถามรหัส) → ผ่าน container
# user บนเซิร์ฟเวอร์จริง (alumni) ไม่มีสิทธิ์ sudo แต่อยู่ในกลุ่ม docker จึงให้ container ทำแทน
if ! chown -R 1001:1001 "$PROJECT_DIR/data/uploads" 2>/dev/null; then
    if sudo -n true 2>/dev/null; then
        sudo chown -R 1001:1001 "$PROJECT_DIR/data/uploads"
    else
        docker run --rm -v "$PROJECT_DIR/data/uploads:/u" alpine chown -R 1001:1001 /u
    fi
fi
echo -e "${GREEN}✓ โฟลเดอร์ data พร้อม${NC}"
echo ""

# ── 3. Build + Migration + Deploy ──
# ลำดับสำคัญ (แก้ 8 ธ.ค. 2569 หลังเว็บล่มทั้งเว็บ: login/register ตอบ 500 "relation ... does not exist")
#   1) build image app และ migrate
#   2) รัน migration — ล้ม = หยุดทันที ไม่เปิดแอปเวอร์ชันใหม่ (container เดิมยังรันต่อ เว็บไม่ล่ม)
#   3) ค่อย up -d แอปเวอร์ชันใหม่ ซึ่งตอนนี้ฐานข้อมูลพร้อมแล้ว
# ปัญหาเดิม: service migrate อยู่ใน profile "tools" → `up -d --build` ไม่ build image ของ migrate ให้
# run --rm migrate เลยใช้ image เก่า (migration เก่า) → "No migrations to run!" ทั้งที่มีตัวใหม่ค้าง
# แถมสคริปต์เปิดแอปใหม่ก่อน migrate และทำต่อแม้ migrate ล้ม → แอปใหม่ชนฐานข้อมูลเก่า
cd "$PROJECT_DIR"
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env)

echo -e "${YELLOW}[3/6] กำลัง Build image...${NC}"
if [ "$DO_BUILD" = true ]; then
    "${COMPOSE[@]}" build app
fi
# migrate ต้อง build ทุกครั้งที่มีการ pull (ไฟล์ migration อยู่ใน image) — cache ทำให้เร็วถ้าไม่มีอะไรเปลี่ยน
"${COMPOSE[@]}" build migrate
echo -e "${GREEN}✓ Build เสร็จสิ้น${NC}"
echo ""

echo -e "${YELLOW}[4/6] กำลังรัน Migration...${NC}"
# depends_on: condition: service_healthy ทำให้คำสั่งนี้รอ db พร้อมเอง (เปิด db ให้ด้วยถ้ายังไม่รัน)
# node-pg-migrate ไม่มีอะไรให้รัน = exit 0 ดังนั้น exit ไม่ใช่ 0 คือล้มจริงเสมอ
if ! "${COMPOSE[@]}" run --rm migrate; then
    echo -e "${RED}✗ Migration ล้ม — หยุด deploy โดยไม่เปิดแอปเวอร์ชันใหม่ (เว็บเดิมยังทำงานอยู่)${NC}"
    echo -e "${YELLOW}  ดู error ด้านบน แก้แล้วรันสคริปต์นี้ใหม่${NC}"
    echo -e "${YELLOW}  ถ้าเป็น 'Not run migration ... is preceding' ให้รัน: ${COMPOSE[*]} run --rm migrate --no-check-order${NC}"
    exit 1
fi
echo -e "${GREEN}✓ Migration เสร็จสิ้น${NC}"
echo ""

echo -e "${YELLOW}[5/6] กำลังเปิดแอปเวอร์ชันใหม่...${NC}"
"${COMPOSE[@]}" up -d
echo -e "${GREEN}✓ Deploy เสร็จสิ้น${NC}"
echo ""

# ── 6. นำเข้าสติกเกอร์ (เฉพาะเมื่อมีโฟลเดอร์ ~/sticker-import) ──
# ทำหลังเปิดแอปแล้ว: สติกเกอร์เป็นข้อมูล ไม่ใช่โค้ด — ล้มก็แค่เตือน ไม่ทำให้ deploy ล้ม
# ใช้ image ของ migrate (มี scripts/ + sharp + pg และ mount data/uploads ไว้แล้ว)
STICKER_SRC="${STICKER_IMPORT_DIR:-$HOME/sticker-import}"
if [ -f "$STICKER_SRC/stickers.json" ]; then
    STICKER_SRC="$(cd "$STICKER_SRC" && pwd)"   # docker -v ต้องเป็น path เต็ม
    echo -e "${YELLOW}[6/6] พบ $STICKER_SRC/stickers.json — กำลังนำเข้าสติกเกอร์...${NC}"
    if "${COMPOSE[@]}" run --rm -v "$STICKER_SRC:/import:ro" --entrypoint node migrate \
        scripts/import-stickers.mjs /import; then
        echo -e "${GREEN}✓ นำเข้าสติกเกอร์เสร็จ — ลบโฟลเดอร์ต้นฉบับได้: rm -rf $STICKER_SRC${NC}"
    else
        echo -e "${RED}⚠️  นำเข้าสติกเกอร์ไม่ครบ (ดูบรรทัด \"ล้ม\" ด้านบน) — เว็บยังทำงานปกติ แก้แล้ว deploy ซ้ำได้ ตัวที่เพิ่มแล้วจะถูกข้าม${NC}"
    fi
else
    echo -e "${YELLOW}[6/6] ไม่มีสติกเกอร์ให้นำเข้า (ไม่พบ $STICKER_SRC/stickers.json) — ข้าม${NC}"
fi
echo ""

# ── 4. ตรวจสอบสถานะ ──
echo -e "${YELLOW}ตรวจสอบสถานะ Containers...${NC}"
echo ""
sleep 3
docker compose -f docker-compose.prod.yml ps
echo ""

UNHEALTHY=$(docker ps --filter "name=alam" --filter "health=unhealthy" --format "{{.Names}}" 2>/dev/null || true)
if [ -n "$UNHEALTHY" ]; then
    echo -e "${RED}✗ Containers ที่มีปัญหา:${NC} $UNHEALTHY"
    echo -e "${YELLOW}ดู logs ด้วย: docker compose -f docker-compose.prod.yml logs <service>${NC}"
else
    echo -e "${GREEN}✓ ทุก Container ทำงานปกติ${NC}"
fi

APP_PORT="$(grep -E '^APP_PORT=' "$ENV_FILE" | tail -1 | cut -d= -f2)"
APP_PORT="${APP_PORT:-4007}"

echo ""
echo -e "${BLUE}══════════════════════════════════════════════════${NC}"
echo -e "${GREEN}✅ Deploy เสร็จสิ้น!${NC}"
echo -e "${BLUE}══════════════════════════════════════════════════${NC}"
echo ""
echo -e "📡 เว็บไซต์: ${BLUE}http://$(hostname -I | awk '{print $1}'):${APP_PORT}${NC}"
echo ""
echo -e "คำสั่งที่มีประโยชน์:"
echo -e "  ดู logs    : ${BLUE}docker compose -f docker-compose.prod.yml logs -f${NC}"
echo -e "  หยุดระบบ   : ${BLUE}docker compose -f docker-compose.prod.yml down${NC}"
echo -e "  restart    : ${BLUE}docker compose -f docker-compose.prod.yml restart${NC}"
