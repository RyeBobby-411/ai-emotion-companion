import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { ChatInterface } from "@/components/chat/ChatInterface";
import { initQdrantCollection } from "@/lib/memory";

/** 聊天主页面（服务端组件，负责鉴权和数据获取）*/
export default async function ChatPage() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user) {
    redirect("/login");
  }

  initQdrantCollection().catch(console.error);

  const [profile, recentConversations] = await Promise.all([
    prisma.userProfile.findUnique({ where: { userId: session.user.id } }),
    prisma.conversation.findMany({
      where: { userId: session.user.id },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, title: true, updatedAt: true, messageCount: true },
    }),
  ]);

  return (
    <ChatInterface
      user={{
        id: session.user.id,
        name: session.user.name || "用户",
        email: session.user.email,
        image: session.user.image || undefined,
      }}
      assistantName={profile?.assistantName || "小灵"}
      growthLevel={profile?.growthLevel ?? 1}
      recentConversations={recentConversations.map((c) => ({
        ...c,
        updatedAt: c.updatedAt.toISOString(),
      }))}
    />
  );
}
