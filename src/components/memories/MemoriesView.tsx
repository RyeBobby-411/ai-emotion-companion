"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Brain,
  ArrowLeft,
  Trash2,
  Star,
  Clock,
  BarChart3,
  User,
  Heart,
  Zap,
  CalendarDays,
  Users,
  Activity,
  Shield,
  Share2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { zhCN } from "date-fns/locale";

interface MemoryItem {
  id: string;
  content: string;
  memoryType: string;
  importance: number;
  accessCount: number;
  updatedAt: string;
}

interface Props {
  memories: MemoryItem[];
  stats: Array<{ type: string; count: number }>;
  profile: {
    profileSummary: unknown;
    conversationCount: number;
    riskLevel: string;
  } | null;
}

/** 记忆类型配置 */
const MEMORY_TYPE_CONFIG: Record<string, { label: string; icon: React.ReactNode; color: string }> =
  {
    profile: { label: "个人档案", icon: <User className="w-4 h-4" />, color: "violet" },
    preference: { label: "偏好设置", icon: <Heart className="w-4 h-4" />, color: "pink" },
    emotion_trigger: { label: "情绪触发点", icon: <Zap className="w-4 h-4" />, color: "amber" },
    important_event: {
      label: "重要事件",
      icon: <CalendarDays className="w-4 h-4" />,
      color: "blue",
    },
    relationship: { label: "人际关系", icon: <Users className="w-4 h-4" />, color: "green" },
    habit: { label: "生活习惯", icon: <Activity className="w-4 h-4" />, color: "teal" },
    mental_health: { label: "心理健康", icon: <Shield className="w-4 h-4" />, color: "purple" },
  };

/**
 * 记忆管理页面组件
 * 展示所有记忆条目，支持按类型筛选和删除
 */
export function MemoriesView({ memories: initialMemories, stats, profile }: Props) {
  const router = useRouter();
  const [memories, setMemories] = useState(initialMemories);
  const [activeType, setActiveType] = useState<string>("all");
  const [deleting, setDeleting] = useState<string | null>(null);

  /** 筛选后的记忆列表 */
  const filtered = activeType === "all" ? memories : memories.filter((m) => m.memoryType === activeType);

  /** 删除记忆 */
  const deleteMemory = async (id: string) => {
    setDeleting(id);
    try {
      const res = await fetch("/api/memories", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });

      if (!res.ok) throw new Error("删除失败");

      setMemories((prev) => prev.filter((m) => m.id !== id));
      toast.success("记忆已删除");
    } catch {
      toast.error("删除失败，请重试");
    } finally {
      setDeleting(null);
    }
  };

  const summary = profile?.profileSummary as Record<string, string> | null;

  return (
    <div className="min-h-screen bg-background">
      {/* 顶部导航 */}
      <header className="sticky top-0 z-10 bg-card/80 backdrop-blur-sm border-b border-border px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <button
            onClick={() => router.push("/chat")}
            className="p-2 rounded-xl hover:bg-muted transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <Brain className="w-5 h-5 text-violet-500" />
          <h1 className="font-semibold">我的记忆</h1>
          <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
            {memories.length} 条
          </span>
          <button
            type="button"
            onClick={() => router.push("/memory-graph")}
            className="ml-auto flex items-center gap-1 text-xs text-violet-600 hover:text-violet-700 font-medium"
          >
            <Share2 className="w-3.5 h-3.5" />
            图谱
          </button>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        {/* 统计卡片 */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-card rounded-2xl border border-border p-4 text-center">
            <p className="text-2xl font-bold text-violet-500">{memories.length}</p>
            <p className="text-xs text-muted-foreground mt-1">记忆总数</p>
          </div>
          <div className="bg-card rounded-2xl border border-border p-4 text-center">
            <p className="text-2xl font-bold text-purple-500">
              {profile?.conversationCount || 0}
            </p>
            <p className="text-xs text-muted-foreground mt-1">对话次数</p>
          </div>
          <div className="bg-card rounded-2xl border border-border p-4 text-center">
            <p
              className={cn(
                "text-2xl font-bold",
                profile?.riskLevel === "low" ? "text-green-500" : "text-amber-500"
              )}
            >
              {profile?.riskLevel === "low"
                ? "良好"
                : profile?.riskLevel === "medium"
                ? "关注"
                : "注意"}
            </p>
            <p className="text-xs text-muted-foreground mt-1">心理状态</p>
          </div>
        </div>

        {/* 用户画像摘要 */}
        {summary && (
          <div className="bg-gradient-to-br from-violet-50 to-purple-50 dark:from-violet-950/20 dark:to-purple-950/20 rounded-2xl border border-violet-200/50 dark:border-violet-800/30 p-5">
            <div className="flex items-center gap-2 mb-3">
              <BarChart3 className="w-4 h-4 text-violet-500" />
              <h2 className="text-sm font-semibold text-violet-700 dark:text-violet-300">
                AI 生成的用户画像
              </h2>
            </div>
            <div className="grid gap-2 text-sm">
              {summary.core_profile && (
                <div className="flex gap-2">
                  <span className="text-muted-foreground w-20 flex-shrink-0">基本情况</span>
                  <span className="text-foreground">{summary.core_profile}</span>
                </div>
              )}
              {summary.current_focus && (
                <div className="flex gap-2">
                  <span className="text-muted-foreground w-20 flex-shrink-0">当前关注</span>
                  <span className="text-foreground">{summary.current_focus}</span>
                </div>
              )}
              {summary.emotion_pattern && (
                <div className="flex gap-2">
                  <span className="text-muted-foreground w-20 flex-shrink-0">情绪规律</span>
                  <span className="text-foreground">{summary.emotion_pattern}</span>
                </div>
              )}
              {summary.conversation_style && (
                <div className="flex gap-2">
                  <span className="text-muted-foreground w-20 flex-shrink-0">聊天偏好</span>
                  <span className="text-foreground">{summary.conversation_style}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 类型筛选 */}
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
          <button
            onClick={() => setActiveType("all")}
            className={cn(
              "flex-shrink-0 px-3 py-1.5 rounded-xl text-xs font-medium transition-all",
              activeType === "all"
                ? "bg-violet-500 text-white"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            )}
          >
            全部 ({memories.length})
          </button>
          {stats.map((s) => (
            <button
              key={s.type}
              onClick={() => setActiveType(s.type)}
              className={cn(
                "flex-shrink-0 px-3 py-1.5 rounded-xl text-xs font-medium transition-all whitespace-nowrap",
                activeType === s.type
                  ? "bg-violet-500 text-white"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              )}
            >
              {MEMORY_TYPE_CONFIG[s.type]?.label || s.type} ({s.count})
            </button>
          ))}
        </div>

        {/* 记忆列表 */}
        {filtered.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <Brain className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p>暂无记忆</p>
            <p className="text-xs mt-1">开始聊天后，AI 会自动提取并记住你的信息</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((memory) => {
              const config = MEMORY_TYPE_CONFIG[memory.memoryType];
              return (
                <div
                  key={memory.id}
                  className="bg-card rounded-2xl border border-border p-4 flex gap-3 group hover:border-violet-200 dark:hover:border-violet-800 transition-all animate-fade-in"
                >
                  {/* 类型图标 */}
                  <div className="w-8 h-8 rounded-xl bg-violet-100 dark:bg-violet-900/30 text-violet-500 flex items-center justify-center flex-shrink-0 mt-0.5">
                    {config?.icon || <Brain className="w-4 h-4" />}
                  </div>

                  {/* 内容 */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm text-foreground leading-relaxed">{memory.content}</p>
                      <button
                        onClick={() => deleteMemory(memory.id)}
                        disabled={deleting === memory.id}
                        className="flex-shrink-0 p-1.5 rounded-lg text-muted-foreground hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 opacity-0 group-hover:opacity-100 transition-all"
                        title="删除此记忆"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-3 mt-2">
                      <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                        {config?.label || memory.memoryType}
                      </span>

                      {/* 重要性星级 */}
                      <div className="flex items-center gap-0.5">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={cn(
                              "w-3 h-3",
                              i < memory.importance
                                ? "text-amber-400 fill-amber-400"
                                : "text-muted-foreground/30"
                            )}
                          />
                        ))}
                      </div>

                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {format(new Date(memory.updatedAt), "M月d日", { locale: zhCN })}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
