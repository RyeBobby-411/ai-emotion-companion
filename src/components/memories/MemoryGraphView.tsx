"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Brain,
  Pencil,
  Trash2,
  Check,
  X,
  Shield,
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
}

/** 图谱节点：固定顺序，与后端 memoryType 一致 */
const GRAPH_TYPES: Array<{
  key: string;
  label: string;
  short: string;
  fill: string;
  stroke: string;
}> = [
  { key: "profile", label: "个人档案", short: "档案", fill: "#a78bfa", stroke: "#7c3aed" },
  { key: "preference", label: "偏好", short: "偏好", fill: "#f472b6", stroke: "#db2777" },
  { key: "emotion_trigger", label: "情绪", short: "情绪", fill: "#fbbf24", stroke: "#d97706" },
  { key: "important_event", label: "事件", short: "事件", fill: "#60a5fa", stroke: "#2563eb" },
  { key: "relationship", label: "关系", short: "关系", fill: "#34d399", stroke: "#059669" },
  { key: "habit", label: "习惯", short: "习惯", fill: "#2dd4bf", stroke: "#0d9488" },
  { key: "mental_health", label: "心理", short: "心理", fill: "#c084fc", stroke: "#9333ea" },
  { key: "follow_up", label: "跟进", short: "跟进", fill: "#94a3b8", stroke: "#64748b" },
];

const CX = 200;
const CY = 200;
const RING = 118;
const NODE_R = 24;

/**
 * 记忆图谱页：中心「我」+ 分类卫星节点 + 可编辑列表
 * 增强用户对 AI 所记内容的**可见、可控、可删改**。
 */
export function MemoryGraphView({ memories: initialMemories, stats }: Props) {
  const router = useRouter();
  const [memories, setMemories] = useState(initialMemories);
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const countMap = useMemo(() => {
    const m: Record<string, number> = {};
    for (const s of stats) m[s.type] = s.count;
    return m;
  }, [stats]);

  const positions = useMemo(() => {
    const n = GRAPH_TYPES.length;
    return GRAPH_TYPES.map((t, i) => {
      const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
      return {
        ...t,
        x: CX + RING * Math.cos(angle),
        y: CY + RING * Math.sin(angle),
      };
    });
  }, []);

  const filtered = useMemo(() => {
    if (!selectedType) return memories;
    return memories.filter((m) => m.memoryType === selectedType);
  }, [memories, selectedType]);

  const startEdit = (m: MemoryItem) => {
    setEditingId(m.id);
    setDraft(m.content);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft("");
  };

  const saveEdit = async (id: string) => {
    const text = draft.trim();
    if (!text) {
      toast.error("内容不能为空");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/memories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, content: text }),
      });
      if (!res.ok) throw new Error("save");
      setMemories((prev) =>
        prev.map((x) => (x.id === id ? { ...x, content: text, updatedAt: new Date().toISOString() } : x))
      );
      setEditingId(null);
      setDraft("");
      toast.success("已保存，向量库已同步");
    } catch {
      toast.error("保存失败");
    } finally {
      setSaving(false);
    }
  };

  const deleteMemory = async (id: string) => {
    setDeleting(id);
    try {
      const res = await fetch("/api/memories", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error("del");
      setMemories((prev) => prev.filter((m) => m.id !== id));
      if (editingId === id) cancelEdit();
      toast.success("已删除该条记忆");
    } catch {
      toast.error("删除失败");
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="min-h-screen bg-background pb-8">
      <header className="sticky top-0 z-10 bg-card/90 backdrop-blur-md border-b border-border px-4 py-3">
        <div className="max-w-lg mx-auto flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.push("/chat")}
            className="p-2 rounded-xl hover:bg-muted transition-colors"
            aria-label="返回聊天"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <Brain className="w-5 h-5 text-violet-500" />
          <div className="flex-1 min-w-0">
            <h1 className="font-semibold truncate">记忆图谱</h1>
            <p className="text-[11px] text-muted-foreground truncate">
              中心是你，周围是 AI 记住的信息类型；点选分类后可在下方编辑或删除
            </p>
          </div>
        </div>
      </header>

      <div className="max-w-lg mx-auto px-4 pt-4 space-y-6">
        {/* SVG 图谱 */}
        <div className="rounded-3xl border border-border bg-card/50 p-3 shadow-sm">
          <svg viewBox="0 0 400 400" className="w-full h-auto max-h-[min(85vw,380px)]" role="img" aria-label="记忆关系图">
            <defs>
              <linearGradient id="centerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#a78bfa" />
                <stop offset="100%" stopColor="#7c3aed" />
              </linearGradient>
              <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* 连线：中心 → 各类型 */}
            {positions.map((p) => (
              <line
                key={`line-${p.key}`}
                x1={CX}
                y1={CY}
                x2={p.x}
                y2={p.y}
                stroke="hsl(var(--border))"
                strokeWidth={selectedType === p.key ? 3 : 1.5}
                strokeOpacity={selectedType === null || selectedType === p.key ? 0.9 : 0.35}
              />
            ))}

            {/* 中心：我 */}
            <circle
              cx={CX}
              cy={CY}
              r={36}
              fill="url(#centerGrad)"
              stroke="#7c3aed"
              strokeWidth={2}
              className="cursor-pointer"
              onClick={() => setSelectedType(null)}
            />
            <text x={CX} y={CY + 6} textAnchor="middle" className="fill-white text-[15px] font-bold pointer-events-none">
              我
            </text>

            {/* 分类节点 */}
            {positions.map((p) => {
              const cnt = countMap[p.key] ?? 0;
              const active = selectedType === p.key;
              return (
                <g key={p.key}>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={NODE_R}
                    fill={p.fill}
                    stroke={active ? "#fff" : p.stroke}
                    strokeWidth={active ? 3 : 2}
                    className="cursor-pointer transition-all hover:opacity-90"
                    filter={active ? "url(#glow)" : undefined}
                    onClick={() => setSelectedType((t) => (t === p.key ? null : p.key))}
                  />
                  <text
                    x={p.x}
                    y={p.y - 4}
                    textAnchor="middle"
                    className="fill-white text-[11px] font-semibold pointer-events-none"
                  >
                    {p.short}
                  </text>
                  <text
                    x={p.x}
                    y={p.y + 10}
                    textAnchor="middle"
                    className="fill-white/90 text-[9px] pointer-events-none"
                  >
                    {cnt}条
                  </text>
                </g>
              );
            })}
          </svg>
          <p className="text-center text-[11px] text-muted-foreground mt-2 px-2">
            点击彩色圆点筛选类型；点中间「我」查看全部。你的修改会同步到数据库与向量检索。
          </p>
        </div>

        {/* 隐私提示 */}
        <div className="flex gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/80 dark:bg-amber-950/20 dark:border-amber-800/50 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-100">
          <Shield className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <p>
            你拥有这些数据的控制权：可随时修改或删除单条记忆。删除后对话中 AI 将更难再引用该细节。
          </p>
        </div>

        {/* 筛选标签 */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedType(null)}
            className={cn(
              "px-3 py-1.5 rounded-full text-xs font-medium border transition-colors",
              selectedType === null
                ? "bg-violet-500 text-white border-violet-500"
                : "bg-muted text-muted-foreground border-transparent"
            )}
          >
            全部 ({memories.length})
          </button>
          {GRAPH_TYPES.map((t) => {
            const c = countMap[t.key] ?? 0;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setSelectedType((x) => (x === t.key ? null : t.key))}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-medium border transition-colors",
                  selectedType === t.key
                    ? "text-white border-transparent"
                    : "bg-muted/60 text-muted-foreground border-transparent",
                )}
                style={
                  selectedType === t.key
                    ? { backgroundColor: t.stroke, borderColor: t.stroke }
                    : undefined
                }
              >
                {t.label} ({c})
              </button>
            );
          })}
        </div>

        {/* 可编辑列表 */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">
            {selectedType ? `${GRAPH_TYPES.find((g) => g.key === selectedType)?.label ?? ""} · 明细` : "全部记忆"}
          </h2>
          {filtered.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-sm border border-dashed rounded-2xl">
              暂无此类记忆，多聊聊天后这里会逐渐丰富起来。
            </div>
          ) : (
            filtered.map((m) => {
              const meta = GRAPH_TYPES.find((g) => g.key === m.memoryType);
              const isEditing = editingId === m.id;
              return (
                <div
                  key={m.id}
                  className="rounded-2xl border border-border bg-card p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className="text-[10px] px-2 py-0.5 rounded-full text-white font-medium"
                      style={{ backgroundColor: meta?.stroke ?? "#64748b" }}
                    >
                      {meta?.label ?? m.memoryType}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {format(new Date(m.updatedAt), "yyyy-MM-dd HH:mm", { locale: zhCN })}
                    </span>
                  </div>
                  {isEditing ? (
                    <>
                      <textarea
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        rows={4}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm resize-y min-h-[88px]"
                        maxLength={2000}
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs border border-border hover:bg-muted"
                        >
                          <X className="w-3.5 h-3.5" />
                          取消
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => saveEdit(m.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs bg-violet-500 text-white hover:bg-violet-600 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          保存
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{m.content}</p>
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => startEdit(m)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-950/30"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          编辑
                        </button>
                        <button
                          type="button"
                          disabled={deleting === m.id}
                          onClick={() => deleteMemory(m.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          删除
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        <p className="text-center text-[11px] text-muted-foreground">
          也可在「我的记忆」里用列表视图浏览 →{" "}
          <button type="button" className="text-violet-600 underline" onClick={() => router.push("/memories")}>
            打开列表页
          </button>
        </p>
      </div>
    </div>
  );
}
