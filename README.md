# 心灵伴侣 (AI Emotion Companion)

> 具备长期记忆能力的 AI 情绪伴侣 —— 让每次对话都记住你

## ✨ 核心特性

- 🧠 **三层记忆系统**：短期（Redis）+ 长期（Qdrant 向量检索）+ 摘要（PostgreSQL）
- 💜 **情绪感知**：实时分析用户情绪，自适应回应风格
- 🆘 **危机干预**：自动检测高风险内容，立即提供帮助资源
- 🔒 **隐私保护**：记忆可查看/删除，用户完全掌控
- ⚡ **Token 稳定**：无论使用多久，每次对话输入 Token 稳定在 500-800

## 🚀 快速开始（本地开发）

### 前置条件
- Node.js 20+
- Docker & Docker Compose
- OpenAI API Key（或 Anthropic API Key）

### 1. 克隆并安装依赖

```bash
git clone <your-repo>
cd ai-emotion-companion
npm install
```

### 2. 配置环境变量

```bash
cp .env.example .env.local
# 编辑 .env.local，填写你的 API Key
```

**必填项：**
- `OPENAI_API_KEY` —— OpenAI API Key
- `BETTER_AUTH_SECRET` —— 随机32位字符串（用于认证加密）

### 3. 启动基础服务（PostgreSQL + Redis + Qdrant）

```bash
docker-compose up -d
```

### 4. 初始化数据库

```bash
npm run db:push
```

### 5. 启动开发服务器

```bash
npm run dev
```

访问 http://localhost:3000

## 🏗️ 技术栈

| 模块 | 技术 |
|------|------|
| 前端 | Next.js 15 + React 19 + TypeScript |
| 样式 | Tailwind CSS |
| 认证 | better-auth |
| 数据库 | PostgreSQL + Prisma |
| 向量数据库 | Qdrant |
| 会话缓存 | Redis |
| AI 对话 | Vercel AI SDK + OpenAI/Anthropic |
| 嵌入模型 | text-embedding-3-small |

## 📁 项目结构

```
src/
├── app/
│   ├── (auth)/login/        # 登录/注册页
│   ├── chat/                # 聊天主页
│   ├── memories/            # 记忆管理页
│   └── api/
│       ├── chat/            # 核心对话 API（流式）
│       ├── memories/        # 记忆 CRUD API
│       └── auth/[...all]/   # better-auth 路由
├── components/
│   ├── chat/                # 聊天界面组件
│   └── memories/            # 记忆管理组件
└── lib/
    ├── auth.ts              # better-auth 配置
    ├── emotion.ts           # 情绪分析模块
    ├── memory.ts            # 三层记忆服务
    ├── prisma.ts            # 数据库客户端
    └── redis.ts             # Redis 会话缓存
```

## ☁️ 云服务器部署

### 使用一键部署脚本（推荐）

```bash
# 1. 上传代码到服务器
scp -r . user@your-server:/app/emotion-companion

# 2. SSH 进入服务器
ssh user@your-server

# 3. 配置生产环境变量
cd /app/emotion-companion
cp .env.production.example .env.production
vim .env.production  # 填写生产配置

# 4. 执行部署
chmod +x deploy.sh
./deploy.sh
```

### 推荐云服务器配置
- **最低配置**：2核 4G RAM，40G SSD
- **推荐配置**：4核 8G RAM，80G SSD
- **操作系统**：Ubuntu 22.04 LTS

### 服务端口说明
- `3000`：Next.js 应用（内网）
- `5432`：PostgreSQL（内网）
- `6379`：Redis（内网）
- `6333`：Qdrant（内网）
- `80/443`：Nginx（对外）

## 🔒 安全注意事项

1. 永远不要将 `.env.local` 或 `.env.production` 提交到 Git
2. 生产环境务必设置强密码（数据库、Redis、Qdrant）
3. 定期备份 PostgreSQL 和 Qdrant 数据
4. 建议开启服务器防火墙，只暴露 80/443 端口

## 📝 开发进度

### Phase 1 - MVP ✅
- [x] 用户认证（邮箱注册/登录）
- [x] 基础聊天界面
- [x] Redis 短期记忆
- [x] Qdrant 向量长期记忆
- [x] 情绪关键词检测
- [x] 危机干预响应
- [x] 记忆查看/删除页面

### Phase 2 - 完善（进行中）
- [ ] LLM 辅助情绪分析（更精准）
- [ ] 用户画像摘要自动生成
- [ ] 多会话历史管理
- [ ] AI 伴侣名字/风格自定义

### Phase 3 - 扩展
- [ ] 移动端 PWA 适配
- [ ] 情绪趋势图表
- [ ] 订阅付费功能
- [ ] 多语言支持

## ⚠️ 免责声明

心灵伴侣是 AI 辅助工具，**不能替代专业心理治疗**。
如需专业帮助，请联系心理健康热线：
- 全国心理援助热线：**400-161-9995**
- 北京心理危机研究与干预中心：**010-82951332**
