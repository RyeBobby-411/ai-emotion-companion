# ==================== 构建阶段 ====================
FROM node:20-alpine AS builder

WORKDIR /app

# 安装依赖（利用缓存层）
COPY package*.json ./
RUN npm ci --only=production=false

# 复制源码
COPY . .

# 生成 Prisma Client
RUN npx prisma generate

# 构建 Next.js
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ==================== 运行阶段 ====================
FROM node:20-alpine AS runner

# Prisma 引擎在 Alpine 上需要
RUN apk add --no-cache openssl libc6-compat

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# 容器内执行 db push 用（与 package.json 中 prisma 主版本一致）
RUN npm install -g prisma@6.4.0

# 创建非 root 用户
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# 复制必要文件
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# 启动前在 Railway 内网同步表结构；--skip-generate 因 client 已在 builder 生成
CMD ["sh", "-c", "prisma db push --skip-generate && node server.js"]
