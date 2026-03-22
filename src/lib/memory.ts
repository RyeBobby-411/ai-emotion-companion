/**
 * 记忆服务模块 V2
 *
 * 四层记忆架构：
 * ① 基础记忆   (profile / preference / relationship / habit)
 *    —— 用户是谁、喜欢什么、生活方式
 * ② 情绪记忆   (emotion_trigger / mental_health)
 *    —— 情绪规律、触发点、心理状态
 * ③ 主动跟进   (follow_up)
 *    —— 待关心的事件，带 followUpAt 时间戳，到期后 AI 主动发消息
 * ④ 成长记忆   (important_event)
 *    —— 共同经历的里程碑，支撑"关系感"
 *
 * 短期：Redis（会话缓存）
 * 长期：Qdrant 向量数据库
 * 摘要：PostgreSQL（每 50 次对话更新）
 */

import { QdrantClient } from "@qdrant/js-client-rest";
import { prisma } from "@/lib/prisma";

const COLLECTION_NAME = "user_memories";

/**
 * 与当前嵌入模型输出维度一致，须与 Qdrant 集合 `vectors.size` 相同。
 * DashScope `text-embedding-v3` 默认为 **1024** 维；OpenAI `text-embedding-3-small` 常为 **1536**。
 * 若曾用错误维度建过集合，请在 Qdrant 控制台删除 `user_memories` 后重启以重建。
 *
 * @see https://help.aliyun.com/zh/model-studio/developer-reference/text-embedding-synchronous-api
 */
export function getEmbeddingVectorSize(): number {
  const fromEnv = process.env.EMBEDDING_VECTOR_SIZE?.trim();
  if (fromEnv && /^\d+$/.test(fromEnv)) {
    return parseInt(fromEnv, 10);
  }
  const model = (process.env.EMBEDDING_MODEL || "").toLowerCase();
  if (model.includes("text-embedding-v3")) {
    return 1024;
  }
  return 1536;
}

/** 成长等级阈值（totalMessages）*/
export const GROWTH_THRESHOLDS = [0, 10, 30, 70, 150] as const;
export const GROWTH_LABELS = ["初识", "熟悉", "亲近", "默契", "知己"] as const;

/**
 * 连续未发言满该天数，展示关系降 1 档（不低于初识；累计条数不减少，恢复聊天后回升）。
 *
 * @see effectiveRelationshipLevel
 */
export const RELATIONSHIP_INACTIVITY_DAYS_PER_STEP = 14;

const globalForQdrant = globalThis as unknown as { qdrant: QdrantClient | undefined };
export const qdrant =
  globalForQdrant.qdrant ??
  new QdrantClient({
    url: process.env.QDRANT_URL || "http://localhost:6333",
    apiKey: process.env.QDRANT_API_KEY || undefined,
    checkCompatibility: false,
  });

if (process.env.NODE_ENV !== "production") globalForQdrant.qdrant = qdrant;

export const MEMORY_TYPES = [
  "profile",
  "preference",
  "emotion_trigger",
  "important_event",
  "relationship",
  "habit",
  "mental_health",
  "follow_up",
] as const;

export type MemoryType = (typeof MEMORY_TYPES)[number];

export interface MemoryItem {
  id: string;
  content: string;
  memoryType: MemoryType;
  importance: number;
  score?: number;
}

export interface GrowthInfo {
  /** 展示用等级（含冷落衰减） */
  level: number;
  /** 仅按累计条数计算的等级 */
  naturalLevel: number;
  label: string;
  totalMessages: number;
  nextLevelAt: number | null;
  /** 距上次用户发言的天数（向下取整） */
  inactiveDays: number;
  /** 因冷落下调的档位数 */
  decaySteps: number;
}

// ─────────────────────────────────────────────────────────────
// 内部工具
// ─────────────────────────────────────────────────────────────

/**
 * 创建 OpenAI 兼容客户端（记忆提取 / 摘要 / 嵌入）
 */
async function createCompatibleClient(provider?: string) {
  const { default: OpenAI } = await import("openai");
  const p = (provider || process.env.AI_PROVIDER || "openai").toLowerCase();

  if (p === "qwen") {
    return new OpenAI({
      apiKey: process.env.QWEN_API_KEY,
      baseURL: process.env.QWEN_BASE_URL || "https://dashscope.aliyuncs.com/compatible-mode/v1",
    });
  }
  if (p === "deepseek") {
    return new OpenAI({
      apiKey: process.env.DEEPSEEK_API_KEY,
      baseURL: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1",
    });
  }
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

/** 根据重要性计算 TTL */
function getTtlDays(importance: number): number | null {
  const map: Record<number, number | null> = { 1: 7, 2: 30, 3: 90, 4: 365, 5: null };
  return map[importance] ?? 90;
}

/**
 * 将模型返回的 type 规范为 Prisma / 图谱使用的 MemoryType。
 * 避免因拼写别名或中英文导致整条记忆被静默丢弃。
 *
 * @param raw - LLM 输出的 type 字段
 * @returns 合法类型，或无法识别时返回 null
 */
export function normalizeMemoryType(raw: unknown): MemoryType | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if ((MEMORY_TYPES as readonly string[]).includes(t)) {
    return t as MemoryType;
  }
  /** 常见别名（模型易写错） */
  const aliases: Record<string, MemoryType> = {
    emotion: "emotion_trigger",
    emotions: "emotion_trigger",
    emotional: "emotion_trigger",
    mood: "emotion_trigger",
    event: "important_event",
    events: "important_event",
    milestone: "important_event",
    relation: "relationship",
    relations: "relationship",
    people: "relationship",
    pref: "preference",
    prefs: "preference",
    mental: "mental_health",
    mentalhealth: "mental_health",
    psychology: "mental_health",
    followup: "follow_up",
    follow: "follow_up",
    reminder: "follow_up",
    // 个别中文键（少数模型会输出）
    档案: "profile",
    偏好: "preference",
    情绪: "emotion_trigger",
    事件: "important_event",
    关系: "relationship",
    习惯: "habit",
    心理: "mental_health",
    跟进: "follow_up",
  };
  return aliases[t] ?? null;
}

/** 根据累计消息数计算成长等级（1–5） */
export function calcGrowthLevel(totalMessages: number): number {
  for (let i = GROWTH_THRESHOLDS.length - 1; i >= 0; i--) {
    if (totalMessages >= GROWTH_THRESHOLDS[i]) return i + 1;
  }
  return 1;
}

export interface RelationshipActivityResult {
  naturalLevel: number;
  effectiveLevel: number;
  inactiveDays: number;
  decaySteps: number;
}

/**
 * 结合累计条数与上次发言时间，计算展示用关系等级（冷落衰减）。
 *
 * - `lastUserMessageAt` 为空时视为尚未记录，不做衰减（兼容旧数据）。
 * - 每满 {@link RELATIONSHIP_INACTIVITY_DAYS_PER_STEP} 天无用户发言，展示等级降 1 档。
 *
 * @param totalMessages - UserProfile.totalMessages
 * @param lastUserMessageAt - 最近一次用户发言时间
 */
export function effectiveRelationshipLevel(
  totalMessages: number,
  lastUserMessageAt: Date | null
): RelationshipActivityResult {
  const naturalLevel = Math.min(Math.max(calcGrowthLevel(totalMessages), 1), 5);
  if (!lastUserMessageAt) {
    return {
      naturalLevel,
      effectiveLevel: naturalLevel,
      inactiveDays: 0,
      decaySteps: 0,
    };
  }
  const inactiveDays = Math.max(
    0,
    Math.floor((Date.now() - lastUserMessageAt.getTime()) / 86_400_000)
  );
  const decaySteps = Math.floor(inactiveDays / RELATIONSHIP_INACTIVITY_DAYS_PER_STEP);
  const effectiveLevel = Math.max(1, naturalLevel - decaySteps);
  return { naturalLevel, effectiveLevel, inactiveDays, decaySteps };
}

// ─────────────────────────────────────────────────────────────
// 公开 API
// ─────────────────────────────────────────────────────────────

/**
 * 读取 Qdrant 集合中默认向量的维度（单向量配置）
 *
 * @param params - `getCollection` 返回的 `config.params.vectors`
 */
function readCollectionVectorSize(params: unknown): number | undefined {
  if (!params || typeof params !== "object") return undefined;
  const v = params as Record<string, unknown>;
  if (typeof v.size === "number") return v.size;
  const first = Object.values(v).find(
    (x) => x && typeof x === "object" && "size" in (x as object)
  ) as { size?: number } | undefined;
  return typeof first?.size === "number" ? first.size : undefined;
}

/** 初始化 Qdrant 集合，并校验维度与当前嵌入模型一致 */
export async function initQdrantCollection(): Promise<void> {
  const needed = getEmbeddingVectorSize();
  try {
    const collections = await qdrant.getCollections();
    const exists = collections.collections.some((c) => c.name === COLLECTION_NAME);
    if (!exists) {
      await qdrant.createCollection(COLLECTION_NAME, {
        vectors: { size: needed, distance: "Cosine" },
        optimizers_config: { default_segment_number: 2 },
        replication_factor: 1,
      });
      await qdrant.createPayloadIndex(COLLECTION_NAME, { field_name: "user_id", field_schema: "keyword" });
      await qdrant.createPayloadIndex(COLLECTION_NAME, { field_name: "memory_type", field_schema: "keyword" });
      console.log("[Qdrant] 集合初始化完成:", COLLECTION_NAME, "dim=", needed);
      return;
    }

    const info = await qdrant.getCollection(COLLECTION_NAME);
    const actual = readCollectionVectorSize(info.config?.params?.vectors);
    if (actual != null && actual !== needed) {
      console.error(
        `[Qdrant] 集合「${COLLECTION_NAME}」向量维度为 ${actual}，当前嵌入期望 ${needed}，` +
          `记忆无法写入。请在 Qdrant Dashboard 删除该集合后重启应用，或设置 EMBEDDING_VECTOR_SIZE=${actual} 并换用匹配的嵌入模型。`
      );
    }
  } catch (e) {
    console.error("[Qdrant] 初始化失败:", e);
  }
}

/** 获取文本嵌入向量 */
async function getEmbedding(text: string): Promise<number[]> {
  const embeddingProvider = (process.env.EMBEDDING_PROVIDER || "qwen").toLowerCase();
  const openai = await createCompatibleClient(embeddingProvider);
  const response = await openai.embeddings.create({
    model: process.env.EMBEDDING_MODEL || "text-embedding-v3",
    input: text,
  });
  return response.data[0].embedding;
}

/** 基于嵌入与向量库的语义检索（与 `saveMemory` 写入链路一致） */
export async function searchMemories(
  userId: string,
  query: string,
  topK = 8,
  threshold = 0.65
): Promise<MemoryItem[]> {
  try {
    const vector = await getEmbedding(query);
    const result = await qdrant.search(COLLECTION_NAME, {
      vector,
      limit: topK,
      score_threshold: threshold,
      filter: { must: [{ key: "user_id", match: { value: userId } }] },
      with_payload: true,
    });
    return result.map((hit) => ({
      id: hit.id as string,
      content: hit.payload?.content as string,
      memoryType: hit.payload?.memory_type as MemoryType,
      importance: hit.payload?.importance as number,
      score: hit.score,
    }));
  } catch (e) {
    console.error("[Memory] searchMemories:", e);
    return [];
  }
}

/**
 * 存储记忆（智能去重：相似记忆更新而非新增）
 * 嵌入写入与 Qdrant 点同步成功后，再写入 Postgres，保持与检索链路一致。
 *
 * @param extra - follow_up 类型可传 followUpAt / followUpContent
 */
export async function saveMemory(
  userId: string,
  content: string,
  memoryType: MemoryType,
  importance = 3,
  extra?: { followUpAt?: Date; followUpContent?: string }
): Promise<string | null> {
  const ttlDays = getTtlDays(importance);
  const trimmed = content.trim();
  if (!trimmed) return null;

  try {
    const vector = await getEmbedding(trimmed);
    const dimExpected = getEmbeddingVectorSize();
    if (vector.length !== dimExpected) {
      console.error(
        `[Memory] 嵌入输出维度 ${vector.length} 与当前配置 ${dimExpected} 不一致，请设置 EMBEDDING_VECTOR_SIZE=${vector.length} 或更换嵌入模型`
      );
    }

    const similar = await qdrant.search(COLLECTION_NAME, {
      vector,
      limit: 1,
      score_threshold: 0.85,
      filter: {
        must: [
          { key: "user_id", match: { value: userId } },
          { key: "memory_type", match: { value: memoryType } },
        ],
      },
      with_payload: true,
    });

    const now = new Date().toISOString();

    if (similar.length > 0 && memoryType !== "follow_up") {
      const existingId = similar[0].id as string;
      const existingCount = (similar[0].payload?.access_count as number) || 0;
      await qdrant.overwritePayload(COLLECTION_NAME, {
        points: [existingId],
        payload: {
          content: trimmed,
          updated_at: now,
          access_count: existingCount + 1,
          importance: Math.max(importance, (similar[0].payload?.importance as number) || 1),
        },
      });
      await prisma.memory.updateMany({
        where: { vectorId: existingId, userId },
        data: {
          content: trimmed,
          updatedAt: new Date(),
          accessCount: existingCount + 1,
        },
      });
      return existingId;
    }

    const memoryId = crypto.randomUUID();
    await qdrant.upsert(COLLECTION_NAME, {
      wait: true,
      points: [
        {
          id: memoryId,
          vector,
          payload: {
            user_id: userId,
            content: trimmed,
            memory_type: memoryType,
            importance,
            access_count: 0,
            created_at: now,
            updated_at: now,
          },
        },
      ],
    });
    await prisma.memory.create({
      data: {
        userId,
        vectorId: memoryId,
        memoryType,
        content: trimmed,
        importance,
        expiresAt: ttlDays ? new Date(Date.now() + ttlDays * 86400_000) : undefined,
        followUpAt: extra?.followUpAt,
        followUpContent: extra?.followUpContent,
      },
    });
    return memoryId;
  } catch (e) {
    console.error("[Memory] saveMemory:", e);
    return null;
  }
}

/**
 * 获取用户画像摘要（注入 Prompt 用）
 */
export async function getUserProfileSummary(userId: string): Promise<string> {
  const profile = await prisma.userProfile.findUnique({ where: { userId } });
  if (!profile?.profileSummary) {
    return "这是与用户的早期对话，尚不了解对方的详细情况。";
  }
  const s = profile.profileSummary as Record<string, string>;
  return [
    s.core_profile && `基本情况：${s.core_profile}`,
    s.current_focus && `最近关注：${s.current_focus}`,
    s.emotion_pattern && `情绪规律：${s.emotion_pattern}`,
    s.conversation_style && `聊天偏好：${s.conversation_style}`,
    s.risk_level && `心理状态：${s.risk_level}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * 获取用户成长信息
 */
export async function getUserGrowthInfo(userId: string): Promise<GrowthInfo> {
  const profile = await prisma.userProfile.findUnique({ where: { userId } });
  const totalMessages = profile?.totalMessages ?? 0;
  const lastAt = profile?.lastUserMessageAt ?? null;
  const { naturalLevel, effectiveLevel, inactiveDays, decaySteps } = effectiveRelationshipLevel(
    totalMessages,
    lastAt
  );
  const level = effectiveLevel;
  const nextThreshold = naturalLevel >= 5 ? null : GROWTH_THRESHOLDS[naturalLevel];
  return {
    level,
    naturalLevel,
    label: GROWTH_LABELS[level - 1],
    totalMessages,
    nextLevelAt: nextThreshold,
    inactiveDays,
    decaySteps,
  };
}

/**
 * 查找待主动发送的跟进消息（followUpAt <= now，且未发送）
 */
export async function getPendingFollowUps(userId: string) {
  return prisma.memory.findMany({
    where: {
      userId,
      memoryType: "follow_up",
      followUpSent: false,
      followUpAt: { lte: new Date() },
    },
    orderBy: { followUpAt: "asc" },
    take: 3,
  });
}

/**
 * 标记跟进消息已发送
 */
export async function markFollowUpSent(memoryId: string): Promise<void> {
  await prisma.memory.update({
    where: { id: memoryId },
    data: { followUpSent: true },
  });
}

/** 记忆提取模型返回的 JSON 结构 */
interface MemoryExtractPayload {
  memories?: Array<{ type: string; content: string; importance: number }>;
  follow_ups?: Array<{ content: string; follow_up_at: string; follow_up_content: string }>;
}

/**
 * 解析记忆提取模型的 JSON 输出（兼容裸 JSON、markdown 代码块）
 *
 * @param raw - 模型原文
 */
function parseMemoryExtractJson(raw: string): MemoryExtractPayload | null {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as MemoryExtractPayload;
  } catch {
    const block = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (block?.[1]) {
      try {
        return JSON.parse(block[1].trim()) as MemoryExtractPayload;
      } catch {
        return null;
      }
    }
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as MemoryExtractPayload;
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * 从对话中提取并保存记忆（异步后台，不阻塞流式输出）
 * 含 follow_up 跟进事件；写入前会确保 Qdrant 集合存在且校验维度。
 */
export async function extractAndSaveMemories(
  userId: string,
  userMessage: string,
  assistantReply: string
): Promise<void> {
  try {
    await initQdrantCollection();

    const openai = await createCompatibleClient();

    const today = new Date().toISOString().split("T")[0];
    const extractPrompt = `你是一个记忆提取助手。今天是 ${today}。

从以下对话中提取两类信息，以 JSON 格式返回。

对话：
用户：${userMessage}
助手：${assistantReply}

---

【A. 常规记忆】
用户若提到**可复述的事实**（职业、地点、行程、情绪状态、具体计划、人际关系等），应写入 memories；不要过度推测，但若对话里已有明确信息，**不要留空**（至少 1 条为宜）。

每条记忆的 type 字段**必须是下列英文小写之一**（不可自造）：
profile, preference, emotion_trigger, important_event, relationship, habit, mental_health

含义：
- profile：姓名、年龄、职业、城市/地点
- preference：喜好、聊天偏好
- emotion_trigger：情绪低落或波动的诱因
- important_event：项目、考试、出差、考察等节点
- relationship：家人、朋友、同事等
- habit：作息、运动等习惯
- mental_health：焦虑、压力、睡眠等心理状态

【B. 跟进事件】（未来要关心的事）
- follow_ups 数组，每项含 content、follow_up_at（ISO8601）、follow_up_content（AI 主动开口的一句话）

返回格式（严格 JSON）：
{
  "memories": [{"type": "profile", "content": "...", "importance": 3}],
  "follow_ups": [{"content": "...", "follow_up_at": "2025-03-22T18:00:00.000Z", "follow_up_content": "..."}]
}
若无跟进则 follow_ups 为 []；若确实无任何可记信息则 memories 为 []。`;

    const extractModel = process.env.MEMORY_EXTRACT_MODEL || process.env.AI_MODEL || "qwen-plus";

    let raw = "{}";
    let parsed: MemoryExtractPayload | null = null;

    const fetchPlainCompletion = async (): Promise<void> => {
      const response = await openai.chat.completions.create({
        model: extractModel,
        messages: [{ role: "user", content: extractPrompt }],
        temperature: 0.1,
        max_tokens: 600,
      });
      raw = response.choices[0].message.content || "{}";
      parsed = parseMemoryExtractJson(raw);
    };

    try {
      const response = await openai.chat.completions.create({
        model: extractModel,
        messages: [{ role: "user", content: extractPrompt }],
        temperature: 0.1,
        response_format: { type: "json_object" },
        max_tokens: 600,
      });
      raw = response.choices[0].message.content || "{}";
      parsed = parseMemoryExtractJson(raw);
    } catch (apiErr) {
      console.warn("[Memory] 结构化 JSON 补全不可用，改用普通补全:", apiErr);
      try {
        await fetchPlainCompletion();
      } catch (e) {
        console.error("[Memory] 记忆提取失败:", e);
        return;
      }
    }

    if (!parsed) {
      try {
        await fetchPlainCompletion();
      } catch (retryErr) {
        console.error("[Memory] 记忆提取重试失败:", retryErr);
        return;
      }
    }

    if (!parsed) {
      console.warn("[Memory] 无法解析记忆 JSON，原文片段:", raw.slice(0, 280));
      return;
    }

    const tasks: Promise<unknown>[] = [];

    // 常规记忆（类型规范化，避免无效 type 导致整条被跳过）
    for (const item of parsed.memories || []) {
      if (!item?.content || typeof item.content !== "string") continue;
      const mt = normalizeMemoryType(item.type);
      if (!mt) {
        console.warn("[Memory] 丢弃无法识别的记忆类型:", item.type, item.content?.slice(0, 40));
        continue;
      }
      tasks.push(saveMemory(userId, item.content, mt, item.importance || 3));
    }

    // 跟进事件
    (parsed.follow_ups || [])
      .filter((item) => item.content && item.follow_up_at)
      .forEach((item) => {
        const followUpAt = new Date(item.follow_up_at);
        if (!isNaN(followUpAt.getTime())) {
          tasks.push(
            saveMemory(userId, item.content, "follow_up", 4, {
              followUpAt,
              followUpContent: item.follow_up_content,
            })
          );
        }
      });

    const saveResults = (await Promise.all(tasks)) as (string | null)[];
    const failedSaves = saveResults.filter((r) => r === null).length;
    if (failedSaves > 0) {
      console.error(`[Memory] 本批共 ${failedSaves} 条记忆未写入成功，请检查嵌入 API、Qdrant 及集合维度`);
    }

    // 更新对话计数 & 成长值
    await updateGrowthAndCount(userId);
  } catch (e) {
    console.error("[Memory] 记忆提取失败:", e);
  }
}

/**
 * 更新成长值、消息总数、触发画像摘要
 */
async function updateGrowthAndCount(userId: string): Promise<void> {
  const now = new Date();
  const profile = await prisma.userProfile.upsert({
    where: { userId },
    create: { userId, conversationCount: 1, totalMessages: 1, growthXP: 5, lastUserMessageAt: now },
    update: {
      conversationCount: { increment: 1 },
      totalMessages: { increment: 1 },
      growthXP: { increment: 5 },
      lastUserMessageAt: now,
    },
  });

  // 计算并更新成长等级
  const newLevel = Math.min(calcGrowthLevel(profile.totalMessages + 1), 5);
  if (newLevel !== profile.growthLevel) {
    await prisma.userProfile.update({
      where: { userId },
      data: { growthLevel: newLevel },
    });
  }

  // 每 50 次对话更新摘要
  if (profile.conversationCount % 50 === 0) {
    generateProfileSummary(userId).catch(console.error);
  }
}

/** 生成用户画像摘要（异步后台）*/
async function generateProfileSummary(userId: string): Promise<void> {
  try {
    const openai = await createCompatibleClient();
    const memories = await prisma.memory.findMany({
      where: { userId },
      orderBy: [{ importance: "desc" }, { accessCount: "desc" }],
      take: 100,
    });
    if (memories.length === 0) return;

    const memoriesText = memories.map((m) => `[${m.memoryType}] ${m.content}`).join("\n");
    const response = await openai.chat.completions.create({
      model: process.env.MEMORY_EXTRACT_MODEL || process.env.AI_MODEL || "qwen-plus",
      messages: [{
        role: "user",
        content: `根据以下用户记忆，生成结构化用户画像（JSON格式）：

${memoriesText}

返回：
{
  "core_profile": "基本情况一句话",
  "current_focus": "当前主要关注",
  "emotion_pattern": "情绪规律",
  "conversation_style": "聊天偏好",
  "risk_level": "心理风险评估"
}`,
      }],
      temperature: 0.3,
      response_format: { type: "json_object" },
      max_tokens: 300,
    });

    const summary = JSON.parse(response.choices[0].message.content || "{}");
    await prisma.userProfile.update({ where: { userId }, data: { profileSummary: summary } });
  } catch (e) {
    console.error("[Memory] 摘要生成失败:", e);
  }
}

/**
 * 用户编辑记忆正文：先完成嵌入与向量点写入，再更新数据库，保证与语义检索一致。
 *
 * @param userId 用户 ID
 * @param memoryId Prisma 记忆主键 `Memory.id`
 * @param newContent 新正文
 * @returns 是否成功
 */
export async function updateMemoryContentAfterEdit(
  userId: string,
  memoryId: string,
  newContent: string
): Promise<{ ok: boolean; error?: "empty" | "not_found" | "sync_failed" }> {
  const trimmed = newContent.trim();
  if (!trimmed) return { ok: false, error: "empty" };

  const row = await prisma.memory.findFirst({
    where: { id: memoryId, userId },
  });
  if (!row) return { ok: false, error: "not_found" };

  try {
    const vector = await getEmbedding(trimmed);
    const now = new Date().toISOString();
    await qdrant.upsert(COLLECTION_NAME, {
      wait: true,
      points: [
        {
          id: row.vectorId,
          vector,
          payload: {
            user_id: userId,
            content: trimmed,
            memory_type: row.memoryType,
            importance: row.importance,
            updated_at: now,
            access_count: row.accessCount,
          },
        },
      ],
    });
    await prisma.memory.update({
      where: { id: memoryId },
      data: { content: trimmed, updatedAt: new Date() },
    });
    return { ok: true };
  } catch (e) {
    console.error("[Memory] updateMemoryContentAfterEdit:", e);
    return { ok: false, error: "sync_failed" };
  }
}
