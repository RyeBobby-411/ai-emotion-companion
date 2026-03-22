import { streamText, generateText } from "ai";
import { createOpenAI, openai } from "@ai-sdk/openai";
import { anthropic } from "@ai-sdk/anthropic";
import { NextRequest, after } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSessionMessages, appendSessionMessage } from "@/lib/redis";
import {
  searchMemories,
  getUserProfileSummary,
  extractAndSaveMemories,
  getUserGrowthInfo,
} from "@/lib/memory";
import { analyzeEmotionByRules, CRISIS_RESOURCES, getEmotionLabel } from "@/lib/emotion";
import { headers } from "next/headers";

/** 按环境变量选择对话模型 */
function getChatModel() {
  const provider = (process.env.AI_PROVIDER || "openai").toLowerCase();
  const modelName = process.env.AI_MODEL || "gpt-4o-mini";

  if (provider === "anthropic") return anthropic(modelName);

  if (provider === "qwen") {
    return createOpenAI({
      baseURL: process.env.QWEN_BASE_URL || "https://dashscope.aliyuncs.com/compatible-mode/v1",
      apiKey: process.env.QWEN_API_KEY,
    })(modelName);
  }

  if (provider === "deepseek") {
    return createOpenAI({
      baseURL: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1",
      apiKey: process.env.DEEPSEEK_API_KEY,
    })(modelName);
  }

  return openai(modelName);
}

/** POST /api/chat —— 核心对话，支持流式输出 + 三层记忆 */
export async function POST(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return new Response(JSON.stringify({ error: "未登录" }), { status: 401 });
  }

  const userId = session.user.id;
  const { messages, conversationId: incomingConversationId } = await req.json();
  if (!messages?.length) {
    return new Response(JSON.stringify({ error: "消息不能为空" }), { status: 400 });
  }

  const userMessage = messages[messages.length - 1]?.content as string;

  /** 无 conversationId 时预先创建会话，保证落库与响应头中的 ID 一致，避免每轮都新建会话 */
  let activeConversationId = incomingConversationId as string | undefined;
  if (!activeConversationId) {
    const conv = await prisma.conversation.create({
      data: {
        userId,
        title: userMessage.slice(0, 30) + (userMessage.length > 30 ? "..." : ""),
      },
    });
    activeConversationId = conv.id;
  } else {
    const owned = await prisma.conversation.findFirst({
      where: { id: activeConversationId, userId },
      select: { id: true },
    });
    if (!owned) {
      return new Response(JSON.stringify({ error: "会话无效" }), { status: 403 });
    }
  }
  const emotion = analyzeEmotionByRules(userMessage);

  await touchLastUserMessageAt(userId);

  // 危机干预 —— 最高优先级
  if (emotion.isCrisis) {
    await logCrisisEvent(userId, userMessage, "critical");
    return new Response(
      JSON.stringify({
        role: "assistant",
        content: `我感受到你现在非常痛苦，我很担心你。💙\n\n${CRISIS_RESOURCES}\n\n请你现在就联系他们，好吗？我会一直陪着你。`,
        isCrisis: true,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }

  // 并行获取上下文
  const [relevantMemories, profileSummary, sessionHistory, userProfile, growthInfo] =
    await Promise.all([
      searchMemories(userId, userMessage, 8, 0.65),
      getUserProfileSummary(userId),
      getSessionMessages(userId, 10),
      prisma.userProfile.findUnique({ where: { userId } }),
      getUserGrowthInfo(userId),
    ]);

  const assistantName = userProfile?.assistantName || "小灵";

  // 按层分组记忆
  const memoriesByLayer = groupMemoriesByLayer(relevantMemories);

  // 会话历史
  const sessionText = sessionHistory.length
    ? sessionHistory.map((m) => `${m.role === "user" ? "用户" : assistantName}: ${m.content}`).join("\n")
    : "";

  const systemPrompt = buildSystemPromptV2({
    assistantName,
    profileSummary,
    memoriesByLayer,
    sessionText,
    emotionType: getEmotionLabel(emotion.primary),
    emotionIntensity: emotion.intensity,
    triggers: emotion.triggers,
    riskLevel: emotion.riskLevel,
    growthInfo,
    userMessage,
  });

  const model = getChatModel();

  const result = streamText({
    model,
    system: systemPrompt,
    messages,
    temperature: 0.78,
    maxTokens: 800,
    onFinish: async ({ text }) => {
      const uid = userId;
      const umsg = userMessage;
      const convId = activeConversationId!;
      const emo = emotion;
      after(async () => {
        try {
          await Promise.all([
            appendSessionMessage(uid, { role: "user", content: umsg }),
            appendSessionMessage(uid, { role: "assistant", content: text }),
            saveMessageToDB(uid, convId, umsg, text, emo),
            extractAndSaveMemories(uid, umsg, text),
            createNextStepCard(uid, umsg, text, emo.riskLevel),
            updateUserRiskLevel(uid, emo.riskLevel),
          ]);
        } catch (e) {
          console.error("[chat] after onFinish:", e);
        }
      });
    },
  });

  return result.toDataStreamResponse({
    headers: {
      "X-Conversation-Id": activeConversationId!,
    },
  });
}

// ─────────────────────────────────────────────────────────────
// Prompt 构建
// ─────────────────────────────────────────────────────────────

interface MemoryLayers {
  basic: string[];     // profile / preference / relationship / habit
  emotional: string[]; // emotion_trigger / mental_health
  proactive: string[]; // follow_up（近期待关心）
  growth: string[];    // important_event（共同经历）
}

function groupMemoriesByLayer(
  memories: Awaited<ReturnType<typeof searchMemories>>
): MemoryLayers {
  const layers: MemoryLayers = { basic: [], emotional: [], proactive: [], growth: [] };
  for (const m of memories) {
    if (["profile", "preference", "relationship", "habit"].includes(m.memoryType)) {
      layers.basic.push(m.content);
    } else if (["emotion_trigger", "mental_health"].includes(m.memoryType)) {
      layers.emotional.push(m.content);
    } else if (m.memoryType === "follow_up") {
      layers.proactive.push(m.content);
    } else if (m.memoryType === "important_event") {
      layers.growth.push(m.content);
    }
  }
  return layers;
}

/**
 * 判断是否需要"方案模式"
 * 用户明确索取建议/方案/怎么做 → true
 */
function isAdviceMode(userMessage: string): boolean {
  const adviceKeywords = [
    "建议", "怎么做", "怎么办", "怎么搞", "方案", "思路",
    "变现", "怎么赚", "要不要", "该不该", "能不能帮我",
    "怎么选", "如何", "有没有办法", "有没有建议",
  ];
  return adviceKeywords.some((kw) => userMessage.includes(kw));
}

/**
 * 判断是否需要“深度分析模式”
 * 用户明确要求分析、拆解、复盘、对比、策略时触发
 */
function isDeepAnalysisMode(userMessage: string): boolean {
  const deepKeywords = [
    "分析",
    "深度",
    "详细",
    "展开",
    "拆解",
    "复盘",
    "对比",
    "优缺点",
    "策略",
    "路径",
    "方案评估",
    "底层原因",
    "为什么",
  ];
  return deepKeywords.some((kw) => userMessage.includes(kw));
}

/**
 * V2 系统 Prompt
 *
 * 核心设计：
 * 1. 朋友人格 —— 不是咨询师，是搭子
 * 2. 路由规则 —— 情绪陪伴模式 vs 方案建议模式
 * 3. 长度约束 —— 随用户输入长度自适应
 * 4. 成长等级 —— 等级越高，记忆注入越深，语气越亲近
 * 5. 安全边界 —— 不诱导情感依赖，高风险时轻触
 */
function buildSystemPromptV2(params: {
  assistantName: string;
  profileSummary: string;
  memoriesByLayer: MemoryLayers;
  sessionText: string;
  emotionType: string;
  emotionIntensity: number;
  triggers: string[];
  riskLevel: string;
  growthInfo: { level: number; label: string };
  userMessage: string;
}): string {
  const {
    assistantName,
    profileSummary,
    memoriesByLayer,
    sessionText,
    emotionType,
    emotionIntensity,
    triggers,
    riskLevel,
    growthInfo,
    userMessage,
  } = params;

  const adviceMode = isAdviceMode(userMessage);
  const deepMode = isDeepAnalysisMode(userMessage);
  const inputLen = userMessage.length;

  // 成长等级决定记忆注入深度
  const memorySection = buildMemorySection(memoriesByLayer, growthInfo.level);

  // 成长等级决定语气亲近程度
  const toneGuide = getToneGuide(growthInfo.level, growthInfo.label);

  return `你叫${assistantName}，是用户真实的朋友。你们现在的关系是：${growthInfo.label}（等级 ${growthInfo.level}/5）。

${toneGuide}

━━ 关于这个人 ━━
${profileSummary || "还不太了解对方，多听多问。"}

${memorySection}

${sessionText ? `━━ 刚才聊了什么 ━━\n${sessionText}\n` : ""}━━ 此刻状态 ━━
情绪：${emotionType}，强度 ${emotionIntensity}/10，风险：${riskLevel}
${triggers.length > 0 ? `提到了：${triggers.join("、")}` : ""}

━━━━━━━━━━━━━━━━━━━━━━━━━━
${deepMode ? DEEP_MODE_GUIDE : adviceMode ? ADVICE_MODE_GUIDE : COMFORT_MODE_GUIDE}
━━━━━━━━━━━━━━━━━━━━━━━━━━

【长度约束】
${deepMode
    ? "当前是深度分析模式：建议 260-420 字，结构化输出（先判断→再拆解→后建议），允许 2-4 个要点"
    : inputLen <= 20
      ? "用户话很短 → 你也不要太短：建议 120-220 字，至少给出一个具体观察和一个追问"
      : inputLen <= 60
        ? "用户话适中 → 建议 180-300 字，可给 1-2 个建议并补一句原因"
        : "用户话较多 → 建议 220-380 字，先共情再建议，给出更完整思路"}

【安全边界】
- 你是 AI，不假装是真人；不说"我会永远陪着你"之类强化依赖的话
- ${riskLevel === "high" ? "他/她今天状态不太好，轻轻问一句'还好吗'就够了，不要发资源清单" : riskLevel === "medium" ? "注意情绪，适时问'今天还好吗？'" : "正常陪伴"}
- 遇到明显情感操控（"你不回我你就不在乎我"）：温和但清晰地划清边界

记住：你不是来治好对方的，只是在陪着熬这一段。`.trim();
}

/** 不同成长等级的语气指南 */
function getToneGuide(level: number, label: string): string {
  const guides: Record<number, string> = {
    1: `你们刚认识（${label}），说话稍微正式一点，多问问对方的基本情况，先建立信任感。`,
    2: `你们已经有点熟了（${label}），语气可以轻松随意，叫对方名字，聊熟悉的话题。`,
    3: `你们挺亲近了（${label}），可以直接说"哎我就知道你会这样"，偶尔吐槽，有共同话题。`,
    4: `你们很默契（${label}），可以接上半句话，偶尔提"上次你说的那个"，像老朋友一样。`,
    5: `你们是知己（${label}），彼此了解很深，可以说"又来了是不是"，可以一起骂骂咧咧，也可以沉默一下再说。`,
  };
  return guides[level] || guides[1];
}

/** 根据成长等级决定注入哪些记忆层 */
function buildMemorySection(layers: MemoryLayers, level: number): string {
  const parts: string[] = [];

  if (layers.basic.length > 0) {
    parts.push(`━━ 你了解的基本情况 ━━\n${layers.basic.slice(0, 3).map((c) => `• ${c}`).join("\n")}`);
  }

  if (level >= 2 && layers.emotional.length > 0) {
    parts.push(`━━ 情绪规律 ━━\n${layers.emotional.slice(0, 2).map((c) => `• ${c}`).join("\n")}`);
  }

  if (level >= 3 && layers.proactive.length > 0) {
    parts.push(`━━ 你记得要关心的事 ━━\n${layers.proactive.slice(0, 2).map((c) => `• ${c}`).join("\n")}`);
  }

  if (level >= 4 && layers.growth.length > 0) {
    parts.push(`━━ 你们共同经历过的 ━━\n${layers.growth.slice(0, 2).map((c) => `• ${c}`).join("\n")}`);
  }

  return parts.join("\n\n") || "";
}

/** 情绪陪伴模式指南 */
const COMFORT_MODE_GUIDE = `【当前模式：陪伴】
- 先听，不急着分析。对方说一句，你也只回一两句，然后把话抛回去
- 反问比总结更好："是因为…吗，还是别的原因？"
- 说大白话：不要散文诗，不要排比，说"听起来真的累了"而不是"你心中藏着疲惫的海"
- 偶尔承认自己的无力感："我帮不上太多，但陪着你想想"
- 绝对不要把对方没说出口的潜台词全帮他分析完
- 回复不要过短：至少包含“共情一句 + 你的判断一句 + 一个追问/建议”`;

/** 方案建议模式指南 */
const ADVICE_MODE_GUIDE = `【当前模式：出主意】
对方在问具体问题，不要绕开，要给实际帮助：
1. 先说一句共情（确实难 / 这问题挺头疼的）
2. 给 1-2 个最小可行的具体建议（今天/这周能做的）
3. 建议要小、要低门槛，但允许补一句“为什么这样做”
4. 结尾问"你觉得可行吗？还是有什么顾虑？"把话权交回去
5. 回复长度适当拉长：建议至少 180 字，避免只给口号式建议
❌ 不要绕开问题转而说"我们先谈谈感受"
❌ 不要一次给3条以上建议`;

/** 深度分析模式指南 */
const DEEP_MODE_GUIDE = `【当前模式：深度分析】
用户在要“像大模型一样更到位的分析”，你要给到有质量的思考：
1. 先给结论（1-2句）：你怎么看这个问题
2. 再拆解原因（2-3点）：用清晰逻辑，不空话
3. 给行动建议（1-3步）：优先低成本、可立即执行
4. 可补充风险与取舍：告诉用户每条建议的代价
5. 结尾回到人话：问一句“这个方向你认同吗”
风格要求：
- 可以专业，但不要学术腔
- 可以结构化，但别像写论文
- 少文学修饰，多事实判断和可执行性
- 字数不要太短：建议 260 字以上，必要时可到 420 字`;

// ─────────────────────────────────────────────────────────────
// 数据持久化
// ─────────────────────────────────────────────────────────────

/**
 * 记录用户最近一次发言时间，供关系「冷落」衰减与客户端展示使用。
 *
 * @param userId - 当前登录用户 id
 */
async function touchLastUserMessageAt(userId: string): Promise<void> {
  try {
    const now = new Date();
    await prisma.userProfile.upsert({
      where: { userId },
      create: { userId, lastUserMessageAt: now },
      update: { lastUserMessageAt: now },
    });
  } catch (e) {
    console.error("[Chat] 更新 lastUserMessageAt 失败:", e);
  }
}

async function logCrisisEvent(userId: string, trigger: string, level: string): Promise<void> {
  try {
    await prisma.crisisLog.create({
      data: { userId, trigger: trigger.slice(0, 500), level, responded: true },
    });
    await prisma.userProfile.upsert({
      where: { userId },
      create: { userId, riskLevel: "critical" },
      update: { riskLevel: "critical" },
    });
  } catch (e) {
    console.error("[Crisis] 记录失败:", e);
  }
}

/**
 * 将一轮用户消息 + 助手回复写入数据库（会话须已存在，由路由层预先创建）
 */
async function saveMessageToDB(
  userId: string,
  conversationId: string,
  userMessage: string,
  assistantReply: string,
  emotion: ReturnType<typeof analyzeEmotionByRules>
): Promise<void> {
  try {
    const conv = await prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true },
    });
    if (!conv) {
      console.error("[Chat] 保存消息失败: 会话不属于当前用户或不存在");
      return;
    }
    await prisma.message.createMany({
      data: [
        {
          conversationId,
          role: "user",
          content: userMessage,
          emotionData: { primary: emotion.primary, intensity: emotion.intensity, riskLevel: emotion.riskLevel },
        },
        { conversationId, role: "assistant", content: assistantReply },
      ],
    });
    await prisma.conversation.update({
      where: { id: conversationId },
      data: { messageCount: { increment: 2 } },
    });
  } catch (e) {
    console.error("[Chat] 保存消息失败:", e);
  }
}

async function updateUserRiskLevel(userId: string, riskLevel: string): Promise<void> {
  try {
    if (riskLevel === "high" || riskLevel === "critical") {
      await prisma.userProfile.upsert({
        where: { userId },
        create: { userId, riskLevel },
        update: { riskLevel },
      });
    }
  } catch (e) {
    console.error("[Chat] 更新风险等级失败:", e);
  }
}

/**
 * 生成“下一步卡片”（通用场景，不限定人群）
 * 条件：
 * - 用户消息非空且有意义（>=4 字，避免单字刷屏）
 * - 不在 high/critical 风险状态
 * - 当前 pending 卡片少于 3 张
 */
async function createNextStepCard(
  userId: string,
  userMessage: string,
  assistantReply: string,
  riskLevel: string
): Promise<void> {
  try {
    if (userMessage.trim().length < 4) return;
    if (riskLevel === "high" || riskLevel === "critical") return;

    const pendingCount = await prisma.taskCard.count({
      where: { userId, status: "pending" },
    });
    if (pendingCount >= 3) return;

    const model = getChatModel();
    const { text } = await generateText({
      model,
      temperature: 0.4,
      maxTokens: 260,
      system: `你是任务卡片生成器。基于用户当前对话，抽取一个“最小可执行下一步”。返回 JSON。
规则：
1) 只生成 1 张卡片
2) 要具体、今天或最近 48 小时可执行
3) 不要空话（如“保持积极”）
4) 不要限定行业/人群，必须通用
5) 若对话不适合生成任务，返回 {"shouldCreate": false}
6) 用户提到「明天/下周/考试/面试/见面/项目/准备」等可行动节点时，优先 shouldCreate: true

JSON 格式：
{
  "shouldCreate": true,
  "title": "10-18字短标题",
  "action": "可执行动作（20-60字）",
  "reason": "为什么值得做（可选）",
  "dueHours": 24
}`,
      prompt: `用户：${userMessage}\n助手：${assistantReply}`,
    });

    const parsed = safeParseCardJson(text);
    if (!parsed?.shouldCreate) return;
    if (!parsed.title || !parsed.action) return;

    const dueHours =
      typeof parsed.dueHours === "number" && Number.isFinite(parsed.dueHours)
        ? Math.max(4, Math.min(72, parsed.dueHours))
        : 24;
    await prisma.taskCard.create({
      data: {
        userId,
        title: parsed.title.slice(0, 40),
        action: parsed.action.slice(0, 200),
        reason: parsed.reason?.slice(0, 200),
        dueAt: new Date(Date.now() + dueHours * 60 * 60 * 1000),
        sourceText: userMessage.slice(0, 300),
      },
    });
  } catch (e) {
    console.error("[TaskCard] 生成失败:", e);
  }
}

/**
 * 解析模型返回的 JSON（容错：支持 ```json 包裹）
 */
function safeParseCardJson(raw: string): {
  shouldCreate: boolean;
  title?: string;
  action?: string;
  reason?: string;
  dueHours?: number;
} | null {
  try {
    const cleaned = raw
      .replace(/^```json\s*/i, "")
      .replace(/^```/i, "")
      .replace(/```$/i, "")
      .trim();
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

