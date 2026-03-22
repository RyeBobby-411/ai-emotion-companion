#!/bin/bash
# ==================== 云服务器部署脚本 ====================
# 适用：Ubuntu 22.04 / Debian 12
# 用法：chmod +x deploy.sh && ./deploy.sh

set -e

echo "🚀 开始部署 AI情绪伴侣..."

# ===== 1. 检查 Docker =====
if ! command -v docker &> /dev/null; then
    echo "📦 安装 Docker..."
    curl -fsSL https://get.docker.com | sh
    systemctl enable docker
    systemctl start docker
fi

if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
    echo "📦 安装 Docker Compose..."
    apt-get update && apt-get install -y docker-compose-plugin
fi

echo "✅ Docker 版本: $(docker --version)"

# ===== 2. 检查 .env.production =====
if [ ! -f ".env.production" ]; then
    echo "❌ 缺少 .env.production 文件！"
    echo "请先复制 .env.example 并填写生产环境配置："
    echo "  cp .env.example .env.production"
    echo "  vim .env.production"
    exit 1
fi

# ===== 3. 安装 SSL 证书（Certbot）=====
DOMAIN=$(grep "NEXT_PUBLIC_APP_URL" .env.production | cut -d'/' -f3)
echo "🔒 域名: $DOMAIN"

if [ ! -f "nginx/ssl/fullchain.pem" ]; then
    echo "📜 申请 SSL 证书..."
    mkdir -p nginx/ssl
    
    if ! command -v certbot &> /dev/null; then
        apt-get update && apt-get install -y certbot
    fi
    
    # 临时停止 80 端口占用
    certbot certonly --standalone \
        -d "$DOMAIN" \
        --non-interactive \
        --agree-tos \
        --email "admin@${DOMAIN}" \
        --no-eff-email
    
    cp /etc/letsencrypt/live/$DOMAIN/fullchain.pem nginx/ssl/
    cp /etc/letsencrypt/live/$DOMAIN/privkey.pem nginx/ssl/
    echo "✅ SSL 证书申请完成"
fi

# ===== 4. 构建并启动服务 =====
echo "🔨 构建 Docker 镜像..."
docker compose -f docker-compose.prod.yml build --no-cache

echo "🚀 启动服务..."
docker compose -f docker-compose.prod.yml up -d

# ===== 5. 等待数据库就绪 =====
echo "⏳ 等待数据库启动..."
sleep 10

# ===== 6. 执行数据库迁移 =====
echo "🗄️ 执行数据库迁移..."
docker compose -f docker-compose.prod.yml exec app npx prisma migrate deploy

# ===== 7. 检查服务状态 =====
echo "📊 服务状态："
docker compose -f docker-compose.prod.yml ps

# ===== 8. 配置自动证书续期 =====
CRON_JOB="0 0 * * * certbot renew --quiet && cp /etc/letsencrypt/live/${DOMAIN}/fullchain.pem $(pwd)/nginx/ssl/ && cp /etc/letsencrypt/live/${DOMAIN}/privkey.pem $(pwd)/nginx/ssl/ && docker compose -f $(pwd)/docker-compose.prod.yml restart nginx"

(crontab -l 2>/dev/null | grep -v "certbot renew"; echo "$CRON_JOB") | crontab -

echo ""
echo "🎉 部署完成！"
echo "=============================="
echo "🌐 访问地址: https://${DOMAIN}"
echo "📊 查看日志: docker compose -f docker-compose.prod.yml logs -f app"
echo "🔄 更新应用: git pull && ./deploy.sh"
echo "=============================="
