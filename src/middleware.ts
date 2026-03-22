import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/** 需要登录才能访问的路径 */
const PROTECTED_PATHS = ["/chat", "/memories", "/memory-graph", "/settings"];

/** 已登录用户不应访问的路径 */
const AUTH_PATHS = ["/login"];

/**
 * 路由中间件
 * 统一处理认证跳转
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionToken =
    request.cookies.get("better-auth.session_token")?.value ||
    request.cookies.get("__Secure-better-auth.session_token")?.value;

  const isProtected = PROTECTED_PATHS.some((p) => pathname.startsWith(p));
  const isAuthPage = AUTH_PATHS.some((p) => pathname.startsWith(p));

  if (isProtected && !sessionToken) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (isAuthPage && sessionToken) {
    return NextResponse.redirect(new URL("/chat", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
