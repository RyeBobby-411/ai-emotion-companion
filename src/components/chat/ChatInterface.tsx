"use client";

import { useChat } from "ai/react";
import { useState, useRef, useEffect, useCallback } from "react";
import { toast } from "sonner";
import {
  MessageCircle,
  Clock,
  User,
  Send,
  Loader2,
  Plus,
  AlertTriangle,
  X,
  Sparkles,
  CheckCircle2,
  CircleSlash2,
  AlarmClock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { signOut } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { MessageBubble } from "./MessageBubble";
import { TypingIndicator } from "./TypingIndicator";
import { EmotionBadge } from "./EmotionBadge";
import { HistoryView } from "./HistoryView";
import { ProfileView } from "./ProfileView";
import { analyzeEmotionByRules } from "@/lib/emotion";
import { APP_NAME, APP_TAGLINE } from "@/lib/app-brand";

type Tab = "chat" | "history" | "profile";

interface ConversationItem {
  id: string;
  title: string | null;
  updatedAt: string;
  messageCount: number;
}

interface Props {
  user: { id: string; name: string; email: string; image?: string };
  assistantName: string;
  growthLevel: number;
  recentConversations: ConversationItem[];
}

interface TaskCardItem {
  id: string;
  title: string;
  action: string;
  reason?: string | null;
  dueAt?: string | null;
  snoozeUntil?: string | null;
  status: string;
}

/** 成长等级信息 */
const GROWTH_INFO = [
  { label: "初识", color: "bg-slate-400", emoji: "🌱" },
  { label: "熟悉", color: "bg-blue-400", emoji: "🌿" },
  { label: "亲近", color: "bg-violet-400", emoji: "🌸" },
  { label: "默契", color: "bg-purple-500", emoji: "✨" },
  { label: "知己", color: "bg-gradient-to-r from-violet-500 to-pink-500", emoji: "💜" },
];

/**
 * 聊天主界面 —— 手机 App 布局
 * 底部 Tab 导航：聊天 / 历史 / 我的
 * 新增：主动消息卡片、成长等级徽章
 */
export function ChatInterface({ user, assistantName, growthLevel, recentConversations }: Props) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>("chat");
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [assistantDisplayName, setAssistantDisplayName] = useState(assistantName);
  const [userAvatar, setUserAvatar] = useState(user.image || "");
  const [conversationList, setConversationList] = useState(recentConversations);
  const [currentEmotion, setCurrentEmotion] = useState<ReturnType<typeof analyzeEmotionByRules> | null>(null);
  const [currentGrowthLevel, setCurrentGrowthLevel] = useState(Math.min(Math.max(growthLevel, 1), 5));
  /** 主动消息（AI 主动关心） */
  const [proactiveMessage, setProactiveMessage] = useState<string | null>(null);
  /** 下一步卡片 */
  const [taskCards, setTaskCards] = useState<TaskCardItem[]>([]);
  /** 完成卡片后的复盘追问（顶部横幅） */
  const [followUpBanner, setFollowUpBanner] = useState<string | null>(null);
  /** 从历史列表进入会话时拉取消息 */
  const [historyLoading, setHistoryLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const gInfo = GROWTH_INFO[currentGrowthLevel - 1];

  /** 刷新历史对话列表 */
  const refreshConversations = useCallback(async () => {
    try {
      const res = await fetch("/api/conversations/recent", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json() as { conversations: ConversationItem[] };
      setConversationList(data.conversations || []);
    } catch { /* 静默失败 */ }
  }, []);

  /** 拉取 AI 主动消息（进入聊天 tab 时执行） */
  const fetchProactiveMessage = useCallback(async () => {
    try {
      const res = await fetch("/api/proactive");
      if (!res.ok) return;
      const data = await res.json() as { message: string | null };
      if (data.message) setProactiveMessage(data.message);
    } catch { /* 静默失败 */ }
  }, []);

  /** 拉取下一步卡片 */
  const fetchTaskCards = useCallback(async () => {
    try {
      const res = await fetch("/api/cards", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { cards: TaskCardItem[] };
      setTaskCards(data.cards || []);
    } catch {
      // 静默失败
    }
  }, []);

  /**
   * 处理卡片动作：完成 / 忽略 / 稍后提醒
   */
  const handleCardAction = useCallback(
    async (
      id: string,
      action: "complete" | "dismiss" | "snooze",
      snoozePreset?: "6h" | "tomorrow"
    ) => {
      try {
        const body =
          action === "snooze" && snoozePreset
            ? { id, action: "snooze", snoozePreset }
            : { id, action };
        const res = await fetch("/api/cards", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          toast.error("操作失败，请重试");
          return;
        }
        const data = (await res.json()) as {
          followUpQuestion?: string;
          snoozeUntil?: string;
        };
        setTaskCards((prev) => prev.filter((card) => card.id !== id));
        if (action === "complete") {
          toast.success("已完成，做得很好！");
          if (data.followUpQuestion) {
            setFollowUpBanner(data.followUpQuestion);
          }
        } else if (action === "dismiss") {
          toast.success("已忽略这张卡片");
        } else {
          toast.success(
            snoozePreset === "6h" ? "6 小时后再提醒你" : "明天早上 9 点再提醒你"
          );
        }
      } catch {
        toast.error("操作失败，请重试");
      }
    },
    []
  );

  // 首次加载拉取主动消息 & 成长等级
  useEffect(() => {
    fetchProactiveMessage();
    fetchTaskCards();
  }, [fetchProactiveMessage, fetchTaskCards]);

  const { messages, input, handleInputChange, handleSubmit, isLoading, setMessages } = useChat({
    api: "/api/chat",
    body: { conversationId },
    onResponse: (response) => {
      const cid = response.headers.get("x-conversation-id");
      if (cid) setConversationId(cid);
    },
    onError: (error) => toast.error("发送失败：" + error.message),
    onFinish: async () => {
      await refreshConversations();
      await fetchTaskCards();
      // 刷新成长等级
      try {
        const res = await fetch("/api/user/profile");
        if (res.ok) {
          const data = await res.json() as { profile?: { growthLevel?: number } };
          if (data.profile?.growthLevel) {
            const newLevel = Math.min(Math.max(data.profile.growthLevel, 1), 5);
            if (newLevel !== currentGrowthLevel) {
              setCurrentGrowthLevel(newLevel);
              toast.success(`关系升级！${GROWTH_INFO[newLevel - 1].emoji} ${GROWTH_INFO[newLevel - 1].label}`);
            }
          }
        }
      } catch { /* 静默 */ }
      inputRef.current?.focus();
    },
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  useEffect(() => {
    if (activeTab !== "chat") return;
    const t = setInterval(refreshConversations, 4000);
    return () => clearInterval(t);
  }, [activeTab, refreshConversations]);

  /** 延后到期的卡片每分钟刷新一次 */
  useEffect(() => {
    if (activeTab !== "chat") return;
    const t = setInterval(() => {
      fetchTaskCards();
    }, 60_000);
    return () => clearInterval(t);
  }, [activeTab, fetchTaskCards]);

  useEffect(() => {
    setCurrentEmotion(input.length > 5 ? analyzeEmotionByRules(input) : null);
  }, [input]);

  const startNewChat = useCallback(() => {
    setMessages([]);
    setConversationId(undefined);
    setCurrentEmotion(null);
    setHistoryLoading(false);
    setActiveTab("chat");
    setTimeout(() => inputRef.current?.focus(), 100);
  }, [setMessages]);

  /**
   * 打开历史会话：拉取服务端消息并注入 useChat，保证与数据库一致
   *
   * @param id - Conversation.id
   */
  const openConversationFromHistory = useCallback(
    async (id: string) => {
      setActiveTab("chat");
      setHistoryLoading(true);
      setConversationId(id);
      try {
        const res = await fetch(`/api/conversations/${id}/messages`, { cache: "no-store" });
        if (!res.ok) {
          throw new Error("load failed");
        }
        const data = (await res.json()) as {
          messages: Array<{ id: string; role: string; content: string }>;
        };
        setMessages(
          data.messages.map((m) => ({
            id: m.id,
            role: m.role as "user" | "assistant",
            content: m.content,
          }))
        );
      } catch {
        toast.error("加载历史消息失败，请重试");
        setMessages([]);
        setConversationId(undefined);
      } finally {
        setHistoryLoading(false);
      }
      setTimeout(() => inputRef.current?.focus(), 120);
    },
    [setMessages]
  );

  const handleSignOut = async () => {
    await signOut();
    router.push("/login");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !isLoading) handleSubmit(e as unknown as React.FormEvent);
    }
  };

  const hasMessages = messages.length > 0;
  /** 无消息且非历史加载中 —— 用于欢迎页与顶部卡片展示判断 */
  const showWelcomeLayout = !hasMessages && !historyLoading;

  // ─── 渲染当前 tab 页 ───
  const renderActivePage = () => {
    if (activeTab === "history") {
      return (
        <HistoryView
          conversations={conversationList}
          onNewChat={startNewChat}
          onSelectConversation={openConversationFromHistory}
        />
      );
    }
    if (activeTab === "profile") {
      return (
        <ProfileView
          user={{ ...user, image: userAvatar }}
          assistantName={assistantDisplayName}
          onAvatarChange={setUserAvatar}
          onAssistantNameChange={setAssistantDisplayName}
          onSignOut={handleSignOut}
        />
      );
    }

    return (
      <div className="mobile-page">
        {/* 顶部 header */}
        <header className="mobile-header safe-top">
          <div className="flex items-center gap-3 flex-1">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shadow-md flex-shrink-0">
              <span className="text-lg">🫧</span>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-base font-semibold leading-tight">{assistantDisplayName}</p>
                {/* 成长等级徽章 */}
                <span className={cn(
                  "inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] text-white font-medium",
                  gInfo.color
                )}>
                  {gInfo.emoji} {gInfo.label}
                </span>
              </div>
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />
                在线陪伴中
              </p>
            </div>
          </div>

          {currentEmotion && currentEmotion.primary !== "neutral" && (
            <EmotionBadge emotion={currentEmotion} />
          )}

          <button
            onClick={startNewChat}
            className="w-9 h-9 rounded-full bg-muted flex items-center justify-center hover:bg-violet-100 dark:hover:bg-violet-900/30 transition-colors"
            title="新对话"
          >
            <Plus className="w-4 h-4 text-muted-foreground" />
          </button>
        </header>

        {/*
          固定在标题下方：复盘 / 主动关心 / 下一步卡片
          不随聊天记录滚动，避免「有消息就看不到卡片」
        */}
        {(followUpBanner || (proactiveMessage && showWelcomeLayout) || taskCards.length > 0) ? (
        <div className="flex-shrink-0 max-h-[42vh] overflow-y-auto border-b border-border/70 bg-background/98 backdrop-blur-md z-10 px-3 pt-2 pb-2 space-y-2">
          {followUpBanner && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800 relative">
              <button
                type="button"
                onClick={() => setFollowUpBanner(null)}
                className="absolute top-2 right-2 p-1 rounded-full hover:bg-amber-100 dark:hover:bg-amber-900/40"
                aria-label="关闭"
              >
                <X className="w-3.5 h-3.5 text-amber-600" />
              </button>
              <p className="text-xs text-amber-700 dark:text-amber-300 font-medium mb-1">复盘一下</p>
              <p className="text-sm text-foreground leading-relaxed pr-6">{followUpBanner}</p>
              <button
                type="button"
                onClick={() => {
                  handleInputChange({
                    target: { value: followUpBanner },
                  } as React.ChangeEvent<HTMLTextAreaElement>);
                  setFollowUpBanner(null);
                  setTimeout(() => inputRef.current?.focus(), 50);
                }}
                className="mt-2 text-xs text-amber-700 dark:text-amber-400 font-medium"
              >
                填入输入框继续聊 →
              </button>
            </div>
          )}

          {proactiveMessage && !hasMessages && (
            <div className="p-3 rounded-2xl bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 relative animate-fade-in">
              <button
                type="button"
                onClick={() => setProactiveMessage(null)}
                className="absolute top-2 right-2 p-1 rounded-full hover:bg-violet-100 dark:hover:bg-violet-900/40"
              >
                <X className="w-3.5 h-3.5 text-violet-400" />
              </button>
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4 text-white" />
                </div>
                <div>
                  <p className="text-xs text-violet-500 dark:text-violet-400 font-medium mb-1">
                    {assistantDisplayName} 想到你了
                  </p>
                  <p className="text-sm text-foreground leading-relaxed">{proactiveMessage}</p>
                  <button
                    type="button"
                    onClick={() => {
                      handleInputChange({ target: { value: proactiveMessage } } as React.ChangeEvent<HTMLTextAreaElement>);
                      setProactiveMessage(null);
                      setTimeout(() => inputRef.current?.focus(), 50);
                    }}
                    className="mt-2 text-xs text-violet-500 hover:text-violet-700 dark:text-violet-400"
                  >
                    回复 →
                  </button>
                </div>
              </div>
            </div>
          )}

          {taskCards.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 px-0.5">
                <span className="text-xs font-semibold text-violet-600 dark:text-violet-400">下一步</span>
                <span className="text-[11px] text-muted-foreground">AI 根据你们刚才的对话生成，可完成或延后</span>
              </div>
              {taskCards.map((card) => (
                <div
                  key={card.id}
                  className="rounded-2xl border border-violet-200/80 dark:border-violet-800/80 bg-card p-3 shadow-sm"
                >
                  <p className="text-sm font-semibold text-foreground">{card.title}</p>
                  <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{card.action}</p>
                  {card.reason ? (
                    <p className="text-xs text-muted-foreground/80 mt-1.5">为什么：{card.reason}</p>
                  ) : null}
                  <div className="mt-2.5 flex flex-col gap-2">
                    <span className="text-[11px] text-muted-foreground">
                      {card.dueAt ? `建议完成：${new Date(card.dueAt).toLocaleString()}` : "建议尽快完成"}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCardAction(card.id, "snooze", "6h")}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] border border-border bg-muted/40 hover:bg-muted"
                      >
                        <AlarmClock className="w-3 h-3" />
                        6小时后再说
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCardAction(card.id, "snooze", "tomorrow")}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] border border-border bg-muted/40 hover:bg-muted"
                      >
                        <AlarmClock className="w-3 h-3" />
                        明天提醒
                      </button>
                    </div>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCardAction(card.id, "dismiss")}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border border-border hover:bg-muted"
                      >
                        <CircleSlash2 className="w-3.5 h-3.5" />
                        忽略
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCardAction(card.id, "complete")}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-violet-500 text-white hover:bg-violet-600"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        完成
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        ) : null}

        {/* 消息区（仅聊天内容滚动） */}
        <div className="mobile-content">
          {historyLoading ? (
            <div className="flex flex-col items-center justify-center h-full gap-3 px-6">
              <Loader2 className="w-9 h-9 animate-spin text-violet-500" />
              <p className="text-sm text-muted-foreground">正在加载历史消息…</p>
            </div>
          ) : !hasMessages ? (
            /* 欢迎页 */
            <div className="flex flex-col items-center justify-center h-full px-6 text-center select-none">
              <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center mb-5 shadow-2xl shadow-violet-500/30">
                <span className="text-4xl">🫧</span>
              </div>
              <h2 className="text-2xl font-bold mb-2">你好，{user.name}！</h2>
              <p className="text-muted-foreground text-sm leading-relaxed mb-1">
                我是{assistantDisplayName}，来自「{APP_NAME}」。
              </p>
              <p className="text-xs text-violet-600/90 dark:text-violet-400/90 font-medium mb-2">
                {APP_TAGLINE}
              </p>
              {/* 成长进度提示 */}
              <div className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs text-white mb-6 font-medium",
                gInfo.color
              )}>
                {gInfo.emoji} 我们的关系：{gInfo.label}
              </div>

              <div className="grid grid-cols-2 gap-2.5 w-full max-w-xs">
                {[
                  { text: "今天有点累，想聊聊", emoji: "😮‍💨" },
                  { text: "我最近压力很大", emoji: "😰" },
                  { text: "心情不太好", emoji: "😔" },
                  { text: "我有些焦虑", emoji: "😟" },
                ].map((item) => (
                  <button
                    key={item.text}
                    onClick={() => {
                      handleInputChange({ target: { value: item.text } } as React.ChangeEvent<HTMLTextAreaElement>);
                      setTimeout(() => handleSubmit({ preventDefault: () => {} } as React.FormEvent), 80);
                    }}
                    className="px-3 py-3 text-sm text-left rounded-2xl border border-border bg-card hover:border-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/20 transition-all active:scale-95"
                  >
                    <span className="block text-lg mb-1">{item.emoji}</span>
                    <span className="text-muted-foreground text-xs leading-tight">{item.text}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="px-4 py-4 space-y-4">
              {messages.map((m) => (
                <MessageBubble
                  key={m.id}
                  message={m}
                  assistantName={assistantDisplayName}
                  userName={user.name}
                  userAvatar={userAvatar}
                />
              ))}
              {isLoading && <TypingIndicator assistantName={assistantDisplayName} />}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* 输入区 */}
        <div className="mobile-input-bar safe-bottom">
          {currentEmotion?.isCrisis && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 mb-2 text-xs text-red-600 dark:text-red-400">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
              检测到高风险内容，发送后会立即给你提供帮助资源
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="flex items-end gap-2 bg-muted/60 rounded-3xl border border-border px-4 py-2.5 focus-within:border-violet-400 focus-within:bg-background transition-all"
          >
            <textarea
              ref={inputRef}
              value={input}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              placeholder="说说你现在的感受…"
              rows={1}
              className="flex-1 bg-transparent resize-none text-sm text-foreground placeholder-muted-foreground outline-none min-h-[28px] max-h-[100px] py-0.5 leading-relaxed"
              onInput={(e) => {
                const el = e.target as HTMLTextAreaElement;
                el.style.height = "auto";
                el.style.height = Math.min(el.scrollHeight, 100) + "px";
              }}
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              className={cn(
                "w-9 h-9 rounded-full flex-shrink-0 flex items-center justify-center transition-all",
                input.trim() && !isLoading
                  ? "bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-md shadow-violet-500/25 active:scale-95"
                  : "bg-muted text-muted-foreground"
              )}
            >
              {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>

          <p className="text-center text-xs text-muted-foreground/50 mt-1.5">
            AI 工具，不替代专业心理治疗 · 危机求助 400-161-9995
          </p>
        </div>
      </div>
    );
  };

  return (
    <div className="mobile-app">
      {renderActivePage()}

      {/* 底部导航 */}
      <nav className="mobile-tabbar safe-bottom">
        <TabItem
          icon={<MessageCircle className="w-5 h-5" />}
          label="聊天"
          active={activeTab === "chat"}
          onClick={() => setActiveTab("chat")}
        />
        <TabItem
          icon={<Clock className="w-5 h-5" />}
          label="历史"
          active={activeTab === "history"}
          badge={conversationList.length > 0 ? conversationList.length : undefined}
          onClick={() => { refreshConversations(); setActiveTab("history"); }}
        />
        <TabItem
          icon={<User className="w-5 h-5" />}
          label="我的"
          active={activeTab === "profile"}
          onClick={() => setActiveTab("profile")}
        />
      </nav>
    </div>
  );
}

function TabItem({
  icon, label, active, badge, onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex-1 flex flex-col items-center justify-center gap-1 py-2 transition-all relative active:scale-95",
        active ? "text-violet-600 dark:text-violet-400" : "text-muted-foreground"
      )}
    >
      <span className="relative">
        {icon}
        {badge && badge > 0 && (
          <span className="absolute -top-1 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-violet-500 text-white text-[10px] flex items-center justify-center font-medium">
            {badge > 99 ? "99+" : badge}
          </span>
        )}
      </span>
      <span className={cn("text-[10px] font-medium", active ? "text-violet-600 dark:text-violet-400" : "")}>
        {label}
      </span>
      {active && (
        <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-violet-500" />
      )}
    </button>
  );
}
