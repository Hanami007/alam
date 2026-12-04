# syntax=docker/dockerfile:1

# ─────────────────────────────────────────────────────────────────
# Stage 1: ติดตั้ง dependencies
# ─────────────────────────────────────────────────────────────────
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
# Next.js build ด้วย Turbopack ต้องใช้คอมไพเลอร์ SWC แบบ native ของ Alpine (musl) แต่ package-lock.json
# ที่สร้างบน Windows ไม่มีข้อมูล libc ทำให้ npm ci บน Alpine ติดตั้งตัว gnu (glibc) ซึ่งโหลดไม่ได้
# → build ล้มด้วย "Turbopack is not supported on this platform ... Only WebAssembly bindings were loaded"
# (พบ 4 ธ.ค. 2569) ติดตั้งตัว musl ที่ตรงกับเวอร์ชัน next เพิ่มเสมอ — ไม่ขึ้นกับว่า lockfile ถูกสร้างจากเครื่องไหน
RUN npm install --no-save --no-audit --no-fund \
      "@next/swc-linux-$(node -p "process.arch === 'arm64' ? 'arm64' : 'x64'")-musl@$(node -p "require('next/package.json').version")"

# ─────────────────────────────────────────────────────────────────
# Stage 2: build แอป (Next.js standalone output)
# ─────────────────────────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# ตัวแปรฝั่ง build เท่านั้น ค่าจริงตอนรันจะมาจาก --env-file ตอน docker run
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ─────────────────────────────────────────────────────────────────
# Stage 3: production image ขนาดเล็ก มีแค่ไฟล์ที่ standalone ต้องใช้
# ─────────────────────────────────────────────────────────────────
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

CMD ["node", "server.js"]
