import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { MemoriesView } from "@/components/memories/MemoriesView";

/** 记忆管理页面 */
export default async function MemoriesPage() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user) {
    redirect("/login");
  }

  const userId = session.user.id;

  // 统计各类型记忆数量
  const stats = await prisma.memory.groupBy({
    by: ["memoryType"],
    where: { userId },
    _count: { memoryType: true },
    orderBy: { _count: { memoryType: "desc" } },
  });

  // 获取记忆列表
  const memories = await prisma.memory.findMany({
    where: { userId },
    orderBy: [{ importance: "desc" }, { updatedAt: "desc" }],
    take: 50,
  });

  // 获取用户画像摘要
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { profileSummary: true, conversationCount: true, riskLevel: true },
  });

  return (
    <MemoriesView
      memories={memories.map((m) => ({
        id: m.id,
        content: m.content,
        memoryType: m.memoryType,
        importance: m.importance,
        accessCount: m.accessCount,
        updatedAt: m.updatedAt.toISOString(),
      }))}
      stats={stats.map((s) => ({
        type: s.memoryType,
        count: s._count.memoryType,
      }))}
      profile={profile}
    />
  );
}
