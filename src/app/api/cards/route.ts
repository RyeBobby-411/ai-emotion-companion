/**
 * 下一步任务卡片 API
 *
 * - GET：拉取待展示卡片（pending 且未处于延后隐藏期）
 * - PATCH：完成 / 忽略 / 稍后提醒（6 小时或次日 9:00）
 *
 * 完成时返回 AI 生成的「复盘追问」，供前端展示并引导连续对话。
 */
import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { createOpenAI, openai } from "@ai-sdk/openai";
import { anthropic } from "@ai-sdk/anthropic";
import { generateText } from "ai";

/** 与 proactive/chat 一致：按环境变量选模型 */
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

const patchSchema = z.discriminatedUnion("action", [
  z.object({ id: z.string().min(1), action: z.literal("complete") }),
  z.object({ id: z.string().min(1), action: z.literal("dismiss") }),
  z.object({
    id: z.string().min(1),
    action: z.literal("snooze"),
    snoozePreset: z.enum(["6h", "tomorrow"]),
  }),
]);

/**
 * GET /api/cards
 * 待办卡片：pending 且（未延后或延后已到期）
 */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return NextResponse.json({ error: "未登录" }, { status: 401 });

  const now = new Date();
  const cards = await prisma.taskCard.findMany({
    where: {
      userId: session.user.id,
      status: "pending",
      AND: [{ OR: [{ snoozeUntil: null }, { snoozeUntil: { lte: now } }] }],
    },
    orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
    take: 3,
    select: {
      id: true,
      title: true,
      action: true,
      reason: true,
      dueAt: true,
      snoozeUntil: true,
      status: true,
    },
  });

  return NextResponse.json({
    cards: cards.map((c) => ({
      ...c,
      dueAt: c.dueAt?.toISOString() || null,
      snoozeUntil: c.snoozeUntil?.toISOString() || null,
    })),
  });
}

/**
 * 计算「明天 9:00」提醒时间（基于服务器本地时区）
 */
function getTomorrowNineAm(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d;
}

/**
 * 生成完成后的复盘追问（通用、口语、推进感）
 */
async function generateFollowUpQuestion(title: string, action: string): Promise<string> {
  try {
    const { text } = await generateText({
      model: getChatModel(),
      temperature: 0.75,
      maxTokens: 120,
      system: `你是用户的陪伴型朋友。对方刚完成一件小事。
要求：只输出一句或两句口语化的复盘追问，帮对方继续往前走。
禁止：套话、鸡汤、说教、超过 90 字。`,
      prompt: `完成的任务标题：${title}\n具体动作：${action}\n\n请输出复盘追问：`,
    });
    const q = text.trim().replace(/^["'「]|["'」]$/g, "");
    return q.length > 0 ? q.slice(0, 200) : "做完这一步，你最先想调整的是什么？";
  } catch {
    return "做完这一步，你最先想调整的是什么？";
  }
}

/**
 * PATCH /api/cards
 * complete | dismiss | snooze（6h / 明天 9:00）
 */
export async function PATCH(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return NextResponse.json({ error: "未登录" }, { status: 401 });

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "参数错误" }, { status: 400 });

  const { id, action } = parsed.data;

  if (action === "snooze") {
    const { snoozePreset } = parsed.data;
    const snoozeUntil =
      snoozePreset === "6h"
        ? new Date(Date.now() + 6 * 60 * 60 * 1000)
        : getTomorrowNineAm();

    const updated = await prisma.taskCard.updateMany({
      where: { id, userId: session.user.id, status: "pending" },
      data: { snoozeUntil },
    });

    if (updated.count === 0) {
      return NextResponse.json({ error: "卡片不存在或已处理" }, { status: 404 });
    }

    return NextResponse.json({
      ok: true,
      snoozeUntil: snoozeUntil.toISOString(),
    });
  }

  if (action === "dismiss") {
    const card = await prisma.taskCard.updateMany({
      where: { id, userId: session.user.id, status: "pending" },
      data: { status: "dismissed", completedAt: null },
    });
    if (card.count === 0) {
      return NextResponse.json({ error: "卡片不存在或已处理" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  }

  // complete
  const existing = await prisma.taskCard.findFirst({
    where: { id, userId: session.user.id, status: "pending" },
    select: { title: true, action: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "卡片不存在或已处理" }, { status: 404 });
  }

  const done = await prisma.taskCard.updateMany({
    where: { id, userId: session.user.id, status: "pending" },
    data: { status: "completed", completedAt: new Date() },
  });
  if (done.count === 0) {
    return NextResponse.json({ error: "卡片不存在或已处理" }, { status: 404 });
  }

  const followUpQuestion = await generateFollowUpQuestion(existing.title, existing.action);

  return NextResponse.json({ ok: true, followUpQuestion });
}
