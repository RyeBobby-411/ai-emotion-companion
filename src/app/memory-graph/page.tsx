import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { MemoryGraphView } from "@/components/memories/MemoryGraphView";

/**
 * 记忆图谱页（服务端拉取数据，客户端可视化 + 编辑）
 */
export default async function MemoryGraphPage() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user) {
    redirect("/login");
  }

  const userId = session.user.id;

  const [stats, memories] = await Promise.all([
    prisma.memory.groupBy({
      by: ["memoryType"],
      where: { userId },
      _count: { memoryType: true },
      orderBy: { _count: { memoryType: "desc" } },
    }),
    prisma.memory.findMany({
      where: { userId },
      orderBy: [{ importance: "desc" }, { updatedAt: "desc" }],
      take: 100,
    }),
  ]);

  return (
    <MemoryGraphView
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
    />
  );
}
