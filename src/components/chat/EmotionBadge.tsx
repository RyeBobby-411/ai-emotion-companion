"use client";

import { getEmotionLabel, type EmotionResult } from "@/lib/emotion";
import { cn } from "@/lib/utils";

interface Props {
  emotion: EmotionResult;
}

/** 情绪状态徽章，显示在顶部导航栏 */
export function EmotionBadge({ emotion }: Props) {
  const EMOTION_COLORS: Record<string, string> = {
    sadness: "bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300",
    anxiety: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
    anger: "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300",
    joy: "bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-300",
    fear: "bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300",
    surprise: "bg-pink-100 text-pink-700 dark:bg-pink-950/50 dark:text-pink-300",
    neutral: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
  };

  const EMOTION_EMOJIS: Record<string, string> = {
    sadness: "😢",
    anxiety: "😰",
    anger: "😠",
    joy: "😊",
    fear: "😨",
    surprise: "😲",
    neutral: "😐",
  };

  return (
    <div
      className={cn(
        "flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium",
        EMOTION_COLORS[emotion.primary] || EMOTION_COLORS.neutral
      )}
    >
      <span>{EMOTION_EMOJIS[emotion.primary] || "😐"}</span>
      <span>{getEmotionLabel(emotion.primary)}</span>
      <span className="opacity-60">{emotion.intensity}/10</span>
    </div>
  );
}
