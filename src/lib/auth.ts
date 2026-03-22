import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { bearer } from "better-auth/plugins";
import { prisma } from "@/lib/prisma";

/**
 * 解析受信任来源，解决本地 127.0.0.1 / localhost / 多端口开发导致的 Invalid origin。
 */
function resolveTrustedOrigins(): string[] {
  const envOrigins = (process.env.BETTER_AUTH_TRUSTED_ORIGINS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  return Array.from(
    new Set([
      process.env.BETTER_AUTH_URL || "http://localhost:3000",
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "http://localhost:3001",
      "http://127.0.0.1:3001",
      ...envOrigins,
    ])
  );
}

/**
 * better-auth 配置
 * 支持邮箱密码登录，后续可扩展 OAuth（GitHub、Google）
 */
export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 天
    updateAge: 60 * 60 * 24, // 每天刷新 session
  },
  user: {
    additionalFields: {
      image: {
        type: "string",
        required: false,
      },
    },
  },
  /** 允许 React Native 使用 `Authorization: Bearer <token>`（与登录 JSON 中的 token 一致） */
  plugins: [bearer()],
  secret: process.env.BETTER_AUTH_SECRET!,
  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:3000",
  trustedOrigins: resolveTrustedOrigins(),
});

export type Session = typeof auth.$Infer.Session;
