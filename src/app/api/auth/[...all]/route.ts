import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";

/** better-auth 路由处理器 */
export const { POST, GET } = toNextJsHandler(auth);
