"use client";

import { useMemo, useState } from "react";
import {
  Plus,
  MessageSquareText,
  Search,
  Sparkles,
  ChevronRight,
  Inbox,
} from "lucide-react";
import { format, isToday, isYesterday } from "date-fns";
import { zhCN } from "date-fns/locale";
import { cn } from "@/lib/utils";

interface ConversationItem {
  id: string;
  title: string | null;
  updatedAt: string;
  messageCount: number;
}

interface Props {
  conversations: ConversationItem[];
  onNewChat: () => void;
  /** 选中某条会话，传入会话 id（用于续聊绑定 conversationId） */
  onSelectConversation: (conversationId: string) => void;
}

/**
 * 按更新时间倒序后，为列表生成分组标签（今天 / 昨天 / 本月 / 更早月份）
 *
 * @param date - 会话最后活动时间
 */
function getSectionKey(date: Date): string {
  if (isToday(date)) return "today";
  if (isYesterday(date)) return "yesterday";
  const now = new Date();
  const sameMonth =
    date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  if (sameMonth) return "this_month";
  return format(date, "yyyy-MM");
}

/**
 * 分组展示用中文标题
 *
 * @param key - getSectionKey 返回值
 */
function sectionTitle(key: string): string {
  if (key === "today") return "今天";
  if (key === "yesterday") return "昨天";
  if (key === "this_month") return "本月";
  const [y, m] = key.split("-").map(Number);
  if (y && m) return `${y}年${m}月`;
  return "更早";
}

/**
 * 将对话列表按时间维度分组，保持各组内仍按时间倒序
 *
 * @param items - 原始会话数组
 */
function groupConversations(items: ConversationItem[]): { key: string; items: ConversationItem[] }[] {
  const sorted = [...items].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  const out: { key: string; items: ConversationItem[] }[] = [];
  for (const c of sorted) {
    const k = getSectionKey(new Date(c.updatedAt));
    const last = out[out.length - 1];
    if (last?.key === k) last.items.push(c);
    else out.push({ key: k, items: [c] });
  }
  return out;
}

/** 根据 id 稳定映射一条渐变色，让列表更有辨识度 */
function gradientForId(id: string): string {
  const palettes = [
    "from-violet-500 to-indigo-600",
    "from-fuchsia-500 to-rose-600",
    "from-sky-500 to-cyan-600",
    "from-amber-500 to-orange-600",
    "from-emerald-500 to-teal-600",
  ];
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return palettes[Math.abs(h) % palettes.length];
}

/**
 * 历史对话列表页 —— 分组时间轴 + 搜索 + 规整卡片
 */
export function HistoryView({ conversations, onNewChat, onSelectConversation }: Props) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => (c.title || "新对话").toLowerCase().includes(q));
  }, [conversations, query]);

  const groups = useMemo(() => groupConversations(filtered), [filtered]);

  return (
    <div className="mobile-page flex flex-col bg-gradient-to-b from-violet-50/80 via-background to-background dark:from-violet-950/30 dark:via-background min-h-0">
      {/* 顶栏：标题区 + 渐变装饰 */}
      <header className="safe-top shrink-0 px-4 pt-3 pb-4 border-b border-border/50 bg-background/80 backdrop-blur-md">
        <div className="relative overflow-hidden rounded-2xl border border-violet-200/60 dark:border-violet-800/50 bg-gradient-to-br from-white/90 to-violet-50/90 dark:from-zinc-900/90 dark:to-violet-950/40 px-4 py-4 shadow-sm">
          <div
            className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-violet-400/20 blur-2xl"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute -bottom-6 left-1/4 h-20 w-20 rounded-full bg-fuchsia-400/15 blur-xl"
            aria-hidden
          />

          <div className="relative flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-md shadow-violet-500/25">
                  <Sparkles className="h-4 w-4" aria-hidden />
                </span>
                <div>
                  <h1 className="text-lg font-bold tracking-tight text-foreground">历史对话</h1>
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                    按时间整理，点选即可回到对应会话继续聊
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                共{" "}
                <span className="font-semibold tabular-nums text-foreground">{conversations.length}</span>{" "}
                场对话
              </p>
            </div>

            <button
              type="button"
              onClick={onNewChat}
              className={cn(
                "shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2",
                "bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-semibold shadow-lg shadow-violet-500/25",
                "active:scale-[0.97] transition-transform"
              )}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
              新对话
            </button>
          </div>

          {/* 搜索 */}
          <label className="relative mt-4 block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/70" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索标题…"
              className={cn(
                "w-full rounded-xl border border-border/80 bg-background/90 py-2.5 pl-9 pr-3 text-sm",
                "placeholder:text-muted-foreground/60 outline-none ring-0",
                "focus:border-violet-400 focus:ring-2 focus:ring-violet-500/20 dark:focus:border-violet-600"
              )}
              autoComplete="off"
            />
          </label>
        </div>
      </header>

      {/* 列表 */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-28 space-y-6">
        {conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-muted/20 px-6 py-16 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-100 to-purple-100 dark:from-violet-900/40 dark:to-purple-900/30">
              <Inbox className="h-8 w-8 text-violet-500/80" />
            </div>
            <p className="text-sm font-medium text-foreground">还没有对话记录</p>
            <p className="mt-1 text-xs text-muted-foreground max-w-[240px]">
              去「聊天」里发送第一条消息，会话会出现在这里
            </p>
            <button
              type="button"
              onClick={onNewChat}
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-violet-600 px-5 py-2.5 text-sm font-medium text-white shadow-md active:scale-[0.98] transition-transform"
            >
              <Plus className="h-4 w-4" />
              开始聊天
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-border/60 bg-card/50 px-4 py-12 text-center">
            <p className="text-sm text-muted-foreground">没有匹配的「{query}」</p>
            <button
              type="button"
              onClick={() => setQuery("")}
              className="mt-3 text-xs font-medium text-violet-600 hover:underline"
            >
              清空搜索
            </button>
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.key} className="space-y-3">
              <div className="flex items-center gap-2 px-0.5">
                <span className="h-px flex-1 bg-gradient-to-r from-transparent via-border to-transparent" />
                <h2 className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                  {sectionTitle(group.key)}
                </h2>
                <span className="h-px flex-1 bg-gradient-to-r from-transparent via-border to-transparent" />
              </div>

              <ul className="space-y-2.5">
                {group.items.map((conv) => {
                  const g = gradientForId(conv.id);
                  const timeStr = format(new Date(conv.updatedAt), "HH:mm", { locale: zhCN });
                  const dateStr = isToday(new Date(conv.updatedAt))
                    ? "今天"
                    : isYesterday(new Date(conv.updatedAt))
                      ? "昨天"
                      : format(new Date(conv.updatedAt), "M月d日", { locale: zhCN });

                  return (
                    <li key={conv.id}>
                      <button
                        type="button"
                        onClick={() => onSelectConversation(conv.id)}
                        className={cn(
                          "group relative w-full overflow-hidden rounded-2xl border border-border/60 bg-card text-left",
                          "shadow-sm transition-all duration-200",
                          "hover:border-violet-300/80 hover:shadow-md dark:hover:border-violet-700/60",
                          "active:scale-[0.99]"
                        )}
                      >
                        {/* 左侧色条 */}
                        <span
                          className={cn(
                            "absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b opacity-90",
                            g
                          )}
                          aria-hidden
                        />

                        <div className="flex items-stretch gap-3 pl-4 pr-3 py-3.5">
                          <div
                            className={cn(
                              "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-inner",
                              g
                            )}
                          >
                            <MessageSquareText className="h-5 w-5 opacity-95" strokeWidth={2} />
                          </div>

                          <div className="min-w-0 flex-1 py-0.5">
                            <p className="text-[15px] font-semibold leading-snug text-foreground line-clamp-2 pr-1">
                              {conv.title || "新对话"}
                            </p>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center rounded-md bg-muted/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                                {dateStr} {timeStr}
                              </span>
                              {conv.messageCount > 0 && (
                                <span className="inline-flex items-center rounded-md border border-border/80 bg-background/80 px-2 py-0.5 text-[11px] text-muted-foreground">
                                  {conv.messageCount} 条消息
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-col items-end justify-center gap-1">
                            <ChevronRight className="h-4 w-4 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5 group-hover:text-violet-500/80" />
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
