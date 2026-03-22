/**
 * GET /api/proactive
 *
 * AI 主动关心接口：
 * 1. 查找到期的 follow_up 记忆（followUpAt <= now，未发送）
 * 2. 用 AI 生成一条自然的主动关心消息
 * 3. 标记为已发送，返回消息内容
 *
 * 前端在每次进入聊天页时调用，若有内容则顶部展示"主动消息卡片"
 */

import { NextResponse } from "next/server";
import { createOpenAI, openai } from "@ai-sdk/openai";
import { anthropic } from "@ai-sdk/anthropic";
import { generateText } from "ai";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPendingFollowUps, markFollowUpSent, getUserProfileSummary } from "@/lib/memory";
import { headers } from "next/headers";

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

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const userId = session.user.id;

  try {
    // 1. 查找待发送的跟进记忆
    const pendingFollowUps = await getPendingFollowUps(userId);
    if (pendingFollowUps.length === 0) {
      return NextResponse.json({ message: null });
    }

    // 2. 取最近到期的一条
    const target = pendingFollowUps[0];

    // 3. 获取用户画像（让主动消息更个性化）
    const [profileSummary, profile] = await Promise.all([
      getUserProfileSummary(userId),
      prisma.userProfile.findUnique({ where: { userId } }),
    ]);
    const assistantName = profile?.assistantName || "小灵";

    // 4. 用 AI 生成自然的主动消息
    const hint = target.followUpContent || target.content;
    const { text } = await generateText({
      model: getChatModel(),
      system: `你叫${assistantName}，是用户的朋友。你要主动发消息关心对方。

关于这个人：
${profileSummary}

说话要求：
- 口语化，像朋友发消息，不要太正式
- 一两句话就够，不要长篇大论  
- 自然提到你要关心的事，可以带点小担心或好奇
- 结尾带一个轻松的问题，让对方想回
- 不要说"你好"、"嗨"这种开场白`,
      prompt: `根据这个线索，生成一条主动关心消息（1-2句话）：${hint}`,
      temperature: 0.9,
      maxTokens: 100,
    });

    // 5. 标记已发送
    await markFollowUpSent(target.id);

    return NextResponse.json({
      message: text.trim(),
      hint,
      followUpId: target.id,
    });
  } catch (e) {
    console.error("[Proactive] 生成主动消息失败:", e);
    return NextResponse.json({ message: null });
  }
}
