import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  calcGrowthLevel,
  effectiveRelationshipLevel,
  GROWTH_THRESHOLDS,
  RELATIONSHIP_INACTIVITY_DAYS_PER_STEP,
} from "@/lib/memory";
import { headers } from "next/headers";
import { z } from "zod";

const updateProfileSchema = z.object({
  assistantName: z.string().min(1).max(20).optional(),
});

/** GET /api/user/profile —— 获取用户档案 */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const row = await prisma.userProfile.findUnique({
    where: { userId: session.user.id },
  });

  if (!row) {
    return NextResponse.json({ profile: null });
  }

  /** 以 totalMessages 为准校正「条数对应等级」，写入库；接口返回的 growthLevel 为展示用（含冷落衰减） */
  const naturalGrowthLevel = calcGrowthLevel(row.totalMessages);
  if (naturalGrowthLevel !== row.growthLevel) {
    await prisma.userProfile.update({
      where: { userId: session.user.id },
      data: { growthLevel: naturalGrowthLevel },
    });
  }

  const { effectiveLevel, inactiveDays, decaySteps } = effectiveRelationshipLevel(
    row.totalMessages,
    row.lastUserMessageAt
  );

  const profile = {
    ...row,
    growthLevel: effectiveLevel,
    naturalGrowthLevel,
    /** 与网页版字段对齐：移动端曾误用 messageCount，此处同时给出 */
    messageCount: row.totalMessages,
    growthThresholds: [...GROWTH_THRESHOLDS],
    inactiveDays,
    relationshipDecaySteps: decaySteps,
    inactivityDaysPerDecayStep: RELATIONSHIP_INACTIVITY_DAYS_PER_STEP,
  };

  return NextResponse.json({ profile });
}

/** PATCH /api/user/profile —— 更新用户档案 */
export async function PATCH(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = updateProfileSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "参数错误" }, { status: 400 });
  }

  const profile = await prisma.userProfile.upsert({
    where: { userId: session.user.id },
    create: { userId: session.user.id, ...parsed.data },
    update: parsed.data,
  });

  return NextResponse.json({ profile });
}
