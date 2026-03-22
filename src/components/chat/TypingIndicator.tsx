"use client";

import { Heart } from "lucide-react";

interface Props {
  assistantName: string;
}

/** 助手正在输入的打字指示器 */
export function TypingIndicator({ assistantName }: Props) {
  return (
    <div className="flex gap-3 animate-fade-in">
      <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center flex-shrink-0">
        <Heart className="w-4 h-4 text-white" fill="white" />
      </div>
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">{assistantName}</p>
        <div className="px-4 py-3 rounded-2xl rounded-tl-sm bg-card border border-border inline-flex items-center gap-1 h-10">
          <span className="typing-dot" />
          <span className="typing-dot" />
          <span className="typing-dot" />
        </div>
      </div>
    </div>
  );
}
