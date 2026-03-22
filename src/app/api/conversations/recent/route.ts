import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { headers } from "next/headers";

/**
 * GET /api/conversations/recent
 * 返回当前用户最近会话，供前端实时刷新侧边栏。
 */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const conversations = await prisma.conversation.findMany({
    where: { userId: session.user.id },
    orderBy: { updatedAt: "desc" },
    take: 8,
    select: {
      id: true,
      title: true,
      updatedAt: true,
      messageCount: true,
    },
  });

  return NextResponse.json({
    conversations: conversations.map((c) => ({
      ...c,
      updatedAt: c.updatedAt.toISOString(),
    })),
  });
}

