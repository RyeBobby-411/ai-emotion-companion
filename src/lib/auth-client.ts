import { createAuthClient } from "better-auth/react";

/**
 * 解析客户端认证请求基地址
 * 优先使用浏览器当前同源地址，避免 localhost/127.0.0.1 或端口不一致导致 CORS。
 */
function resolveAuthBaseURL(): string {
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

/** 客户端 better-auth 实例 */
export const authClient = createAuthClient({
  baseURL: resolveAuthBaseURL(),
});

export const { signIn, signOut, signUp, useSession } = authClient;
