import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";

/**
 * 根页面 —— 自动跳转
 * 已登录 → 聊天页
 * 未登录 → 登录页
 */
export default async function HomePage() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (session?.user) {
    redirect("/chat");
  } else {
    redirect("/login");
  }
}
