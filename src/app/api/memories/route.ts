import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { qdrant, updateMemoryContentAfterEdit } from "@/lib/memory";
import { headers } from "next/headers";
import { z } from "zod";

const patchMemorySchema = z.object({
  id: z.string().min(1),
  content: z.string().min(1).max(2000),
});

/** GET /api/memories —— 获取用户所有记忆 */
export async function GET(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const memoryType = searchParams.get("type") || undefined;
  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "20");
  const graph = searchParams.get("graph") === "1";

  /** 记忆图谱：一次返回统计 + 最多 100 条，供 App 原生页使用 */
  if (graph) {
    const [stats, memories] = await Promise.all([
      prisma.memory.groupBy({
        by: ["memoryType"],
        where: { userId: session.user.id },
        _count: { memoryType: true },
        orderBy: { _count: { memoryType: "desc" } },
      }),
      prisma.memory.findMany({
        where: { userId: session.user.id },
        orderBy: [{ importance: "desc" }, { updatedAt: "desc" }],
        take: 100,
      }),
    ]);
    const total = await prisma.memory.count({ where: { userId: session.user.id } });
    return NextResponse.json({
      memories,
      total,
      stats: stats.map((s) => ({ type: s.memoryType, count: s._count.memoryType })),
    });
  }

  const memories = await prisma.memory.findMany({
    where: {
      userId: session.user.id,
      ...(memoryType ? { memoryType } : {}),
    },
    orderBy: [{ importance: "desc" }, { updatedAt: "desc" }],
    skip: (page - 1) * limit,
    take: limit,
  });

  const total = await prisma.memory.count({
    where: {
      userId: session.user.id,
      ...(memoryType ? { memoryType } : {}),
    },
  });

  return NextResponse.json({ memories, total, page, limit });
}

/** DELETE /api/memories/:id —— 删除指定记忆 */
export async function DELETE(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const { id } = await req.json();
  if (!id) {
    return NextResponse.json({ error: "缺少记忆 ID" }, { status: 400 });
  }

  const memory = await prisma.memory.findFirst({
    where: { id, userId: session.user.id },
  });

  if (!memory) {
    return NextResponse.json({ error: "记忆不存在" }, { status: 404 });
  }

  try {
    await qdrant.delete("user_memories", {
      points: [memory.vectorId],
    });
  } catch (e) {
    console.error("[Memory] DELETE memory:", e);
    return NextResponse.json({ error: "删除失败，请稍后重试" }, { status: 503 });
  }

  await prisma.memory.delete({ where: { id } });

  return NextResponse.json({ success: true });
}

/**
 * PATCH /api/memories —— 编辑记忆正文（同步向量库）
 */
export async function PATCH(req: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = patchMemorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "参数错误" }, { status: 400 });
  }

  const result = await updateMemoryContentAfterEdit(
    session.user.id,
    parsed.data.id,
    parsed.data.content
  );

  if (!result.ok) {
    if (result.error === "not_found") {
      return NextResponse.json({ error: "记忆不存在" }, { status: 404 });
    }
    if (result.error === "sync_failed") {
      return NextResponse.json({ error: "保存失败，请稍后重试" }, { status: 503 });
    }
    return NextResponse.json({ error: "内容不能为空" }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
