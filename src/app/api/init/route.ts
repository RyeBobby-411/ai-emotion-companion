import { NextResponse } from "next/server";
import { initQdrantCollection } from "@/lib/memory";

let initialized = false;

/**
 * GET /api/init —— 初始化 Qdrant 向量集合
 * 应用首次启动时自动调用
 */
export async function GET() {
  if (initialized) {
    return NextResponse.json({ status: "already_initialized" });
  }

  try {
    await initQdrantCollection();
    initialized = true;
    return NextResponse.json({ status: "ok" });
  } catch (e) {
    console.error("[Init] Qdrant 初始化失败:", e);
    return NextResponse.json({ status: "error", message: String(e) }, { status: 500 });
  }
}
