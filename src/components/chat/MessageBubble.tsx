"use client";

import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { zhCN } from "date-fns/locale";
import type { Message } from "ai";

interface Props {
  message: Message;
  assistantName: string;
  userName: string;
  /** 格式: `emoji:🐱:bg-violet-400` 或 空字符串 */
  userAvatar?: string;
}

/** 解析头像字符串 */
function parseAvatar(avatar?: string): { emoji: string; bg: string } {
  if (!avatar) return { emoji: "", bg: "bg-violet-400" };
  const parts = avatar.split(":");
  if (parts[0] === "emoji") return { emoji: parts[1] || "", bg: parts[2] || "bg-violet-400" };
  return { emoji: "", bg: "bg-violet-400" };
}

/**
 * 消息气泡
 * 用户消息右对齐（紫色渐变），助手消息左对齐（白色卡片）
 */
export function MessageBubble({ message, assistantName, userName, userAvatar }: Props) {
  const isUser = message.role === "user";
  const { emoji, bg } = parseAvatar(userAvatar);

  return (
    <div className={cn("flex gap-2.5 animate-fade-in", isUser ? "flex-row-reverse" : "flex-row")}>
      {/* 头像 */}
      <div className="flex-shrink-0 self-end mb-1">
        {isUser ? (
          /* 用户头像：emoji 或首字母 */
          <div className={cn("w-8 h-8 rounded-full flex items-center justify-center text-base shadow-sm", bg)}>
            {emoji || <span className="text-white text-xs font-bold">{userName.slice(0, 1)}</span>}
          </div>
        ) : (
          /* AI 头像 */
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shadow-sm">
            <span className="text-base">🫧</span>
          </div>
        )}
      </div>

      {/* 消息体 */}
      <div className={cn("max-w-[78%] space-y-1", isUser ? "items-end" : "items-start")}>
        {/* 名字 */}
        <p className={cn("text-[11px] text-muted-foreground px-1", isUser ? "text-right" : "")}>
          {isUser ? userName : assistantName}
        </p>

        {/* 气泡 */}
        <div
          className={cn(
            "px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words shadow-sm",
            isUser
              ? "bubble-user text-white rounded-2xl rounded-br-sm"
              : "bubble-assistant text-foreground rounded-2xl rounded-bl-sm"
          )}
        >
          {message.content.includes("🆘") ? (
            <div className="space-y-1.5">
              {message.content.split("\n").map((line, i) => (
                <p key={i} className={cn(line.includes("📞") && "font-medium")}>{line}</p>
              ))}
            </div>
          ) : message.content}
        </div>

        {/* 时间 */}
        <p className={cn("text-[11px] text-muted-foreground/50 px-1", isUser ? "text-right" : "")}>
          {message.createdAt ? format(new Date(message.createdAt), "HH:mm", { locale: zhCN }) : ""}
        </p>
      </div>
    </div>
  );
}
