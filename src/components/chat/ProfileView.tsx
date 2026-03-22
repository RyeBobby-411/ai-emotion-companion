"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  Heart,
  Brain,
  LogOut,
  ChevronRight,
  Check,
  Pencil,
  Share2,
} from "lucide-react";
import { APP_NAME } from "@/lib/app-brand";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { authClient } from "@/lib/auth-client";

/** 可选头像 emoji 列表 */
const AVATAR_OPTIONS = [
  "🐱", "🐶", "🐼", "🐨", "🦊", "🐸",
  "🌸", "🌻", "🌈", "⭐", "🍀", "🎵",
  "🦋", "🐬", "🦄", "🍑", "🍉", "🧸",
  "😊", "😎", "🥰", "🤗", "🌙", "☀️",
];

/** 可选头像背景色 */
const BG_OPTIONS = [
  { value: "bg-violet-400", label: "紫" },
  { value: "bg-pink-400", label: "粉" },
  { value: "bg-blue-400", label: "蓝" },
  { value: "bg-green-400", label: "绿" },
  { value: "bg-amber-400", label: "橙" },
  { value: "bg-rose-400", label: "红" },
];

interface Props {
  user: {
    id: string;
    name: string;
    email: string;
    image?: string;
  };
  assistantName: string;
  onAvatarChange: (avatar: string) => void;
  onAssistantNameChange: (name: string) => void;
  onSignOut: () => void;
}

/**
 * 解析 avatar 字符串
 * 格式：`emoji:🐱:bg-violet-400` 或 空字符串
 */
function parseAvatar(image?: string) {
  if (!image) return { emoji: "", bg: "bg-violet-400" };
  const parts = image.split(":");
  if (parts[0] === "emoji") {
    return { emoji: parts[1] || "", bg: parts[2] || "bg-violet-400" };
  }
  return { emoji: "", bg: "bg-violet-400" };
}

function encodeAvatar(emoji: string, bg: string) {
  return `emoji:${emoji}:${bg}`;
}

/**
 * 用户"我的"页面
 * 含头像选择、改名、AI 伴侣改名、记忆管理入口、退出登录
 */
export function ProfileView({
  user,
  assistantName,
  onAvatarChange,
  onAssistantNameChange,
  onSignOut,
}: Props) {
  const router = useRouter();
  const parsed = parseAvatar(user.image);
  const [selectedEmoji, setSelectedEmoji] = useState(parsed.emoji || "🐱");
  const [selectedBg, setSelectedBg] = useState(parsed.bg || "bg-violet-400");
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);

  /** 保存头像到服务器 */
  const handleSaveAvatar = async (emoji: string, bg: string) => {
    setSavingAvatar(true);
    try {
      const avatarStr = encodeAvatar(emoji, bg);
      await authClient.updateUser({ image: avatarStr });
      onAvatarChange(avatarStr);
      setShowAvatarPicker(false);
      toast.success("头像已更新 " + emoji);
    } catch {
      toast.error("保存失败，请重试");
    } finally {
      setSavingAvatar(false);
    }
  };

  /** 修改 AI 伴侣名字 */
  const handleRenameAssistant = async () => {
    const next = window.prompt("给你的 AI 伴侣起个名字（1-20字）", assistantName);
    if (!next?.trim()) return;
    if (next.trim().length > 20) { toast.error("名字最多 20 字"); return; }
    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assistantName: next.trim() }),
      });
      if (!res.ok) { toast.error("修改失败"); return; }
      onAssistantNameChange(next.trim());
      toast.success(`伴侣改名为 ${next.trim()} 💜`);
    } catch {
      toast.error("修改失败，请重试");
    }
  };

  // ==================== 当前头像预览 ====================
  const avatarPreview = (
    <div className={cn("w-20 h-20 rounded-3xl flex items-center justify-center text-4xl shadow-lg", selectedBg)}>
      {selectedEmoji}
    </div>
  );

  return (
    <div className="mobile-page flex flex-col bg-background">
      {/* 顶部 */}
      <header className="mobile-header safe-top">
        <p className="text-base font-semibold flex-1 text-center">我的</p>
      </header>

      <div className="flex-1 overflow-y-auto pb-28">
        {/* 用户信息卡 */}
        <div className="flex flex-col items-center px-6 pt-6 pb-4">
          {/* 头像 */}
          <button
            onClick={() => setShowAvatarPicker(true)}
            className="relative group active:scale-95 transition-transform"
          >
            {avatarPreview}
            <div className="absolute inset-0 rounded-3xl bg-black/30 opacity-0 group-hover:opacity-100 group-active:opacity-100 transition-opacity flex items-center justify-center">
              <Pencil className="w-6 h-6 text-white" />
            </div>
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-violet-500 flex items-center justify-center shadow-md">
              <Pencil className="w-3 h-3 text-white" />
            </div>
          </button>

          <p className="text-lg font-bold mt-3">{user.name}</p>
          <p className="text-sm text-muted-foreground">{user.email}</p>
        </div>

        {/* 功能列表 */}
        <div className="px-4 space-y-3 mt-2">
          {/* AI 伴侣设置 */}
          <div className="rounded-2xl bg-card border border-border overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">AI 伴侣</p>
            </div>
            <button
              onClick={handleRenameAssistant}
              className="w-full flex items-center gap-3 px-4 py-4 hover:bg-muted/50 active:bg-muted transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-violet-100 dark:bg-violet-900/30 flex items-center justify-center">
                <Heart className="w-4 h-4 text-violet-500" />
              </div>
              <div className="flex-1 text-left">
                <p className="text-sm font-medium">伴侣名字</p>
                <p className="text-xs text-muted-foreground mt-0.5">{assistantName}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground/50" />
            </button>
          </div>

          {/* 数据 */}
          <div className="rounded-2xl bg-card border border-border overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">数据</p>
            </div>
            <button
              onClick={() => router.push("/memories")}
              className="w-full flex items-center gap-3 px-4 py-4 hover:bg-muted/50 active:bg-muted transition-colors border-b border-border"
            >
              <div className="w-9 h-9 rounded-xl bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center">
                <Brain className="w-4 h-4 text-purple-500" />
              </div>
              <div className="flex-1 text-left">
                <p className="text-sm font-medium">我的记忆</p>
                <p className="text-xs text-muted-foreground mt-0.5">列表查看、删除</p>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground/50" />
            </button>
            <button
              onClick={() => router.push("/memory-graph")}
              className="w-full flex items-center gap-3 px-4 py-4 hover:bg-muted/50 active:bg-muted transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center">
                <Share2 className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="flex-1 text-left">
                <p className="text-sm font-medium">记忆图谱</p>
                <p className="text-xs text-muted-foreground mt-0.5">可视化关系 + 编辑正文</p>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground/50" />
            </button>
          </div>

          {/* 账号 */}
          <div className="rounded-2xl bg-card border border-border overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">账号</p>
            </div>
            <button
              onClick={onSignOut}
              className="w-full flex items-center gap-3 px-4 py-4 hover:bg-red-50 dark:hover:bg-red-950/20 active:bg-red-100 transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
                <LogOut className="w-4 h-4 text-red-500" />
              </div>
              <div className="flex-1 text-left">
                <p className="text-sm font-medium text-red-500">退出登录</p>
              </div>
            </button>
          </div>

          {/* 免责声明 */}
          <p className="text-center text-xs text-muted-foreground/50 py-2 leading-relaxed px-4">
            {APP_NAME} 是 AI 工具，不能替代专业心理治疗。<br />
            危机援助热线：400-161-9995
          </p>
        </div>
      </div>

      {/* ===== 头像选择弹层 ===== */}
      {showAvatarPicker && (
        <div className="fixed inset-0 z-50 flex items-end" onClick={() => setShowAvatarPicker(false)}>
          <div
            className="w-full bg-card rounded-t-3xl shadow-2xl p-5 pb-8 animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 弹层头部 */}
            <div className="flex items-center justify-between mb-4">
              <p className="text-base font-semibold">选择头像</p>
              <button
                onClick={() => setShowAvatarPicker(false)}
                className="text-sm text-muted-foreground hover:text-foreground"
              >
                取消
              </button>
            </div>

            {/* 预览 */}
            <div className="flex justify-center mb-5">
              <div className={cn("w-16 h-16 rounded-2xl flex items-center justify-center text-3xl shadow-md", selectedBg)}>
                {selectedEmoji}
              </div>
            </div>

            {/* 背景色选择 */}
            <p className="text-xs text-muted-foreground mb-2">背景颜色</p>
            <div className="flex gap-2.5 mb-4">
              {BG_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setSelectedBg(opt.value)}
                  className={cn(
                    "w-9 h-9 rounded-full transition-all active:scale-90 flex items-center justify-center",
                    opt.value,
                    selectedBg === opt.value && "ring-2 ring-offset-2 ring-violet-500"
                  )}
                >
                  {selectedBg === opt.value && <Check className="w-4 h-4 text-white" />}
                </button>
              ))}
            </div>

            {/* Emoji 选择 */}
            <p className="text-xs text-muted-foreground mb-2">表情头像</p>
            <div className="grid grid-cols-8 gap-1.5 mb-5">
              {AVATAR_OPTIONS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => setSelectedEmoji(emoji)}
                  className={cn(
                    "w-10 h-10 rounded-xl text-2xl flex items-center justify-center transition-all active:scale-90",
                    selectedEmoji === emoji
                      ? "bg-violet-100 dark:bg-violet-900/40 ring-2 ring-violet-400"
                      : "hover:bg-muted"
                  )}
                >
                  {emoji}
                </button>
              ))}
            </div>

            {/* 保存按钮 */}
            <button
              onClick={() => handleSaveAvatar(selectedEmoji, selectedBg)}
              disabled={savingAvatar}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-500 to-purple-600 text-white font-medium text-sm active:scale-[0.98] transition-all disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {savingAvatar ? (
                <><span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> 保存中…</>
              ) : (
                "保存头像"
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
