/**
 * 情绪分析模块
 * MVP 阶段使用关键词规则 + LLM 双重检测
 * Phase 2 可替换为专用分类器模型
 */

/** 情绪类别 */
export const EMOTIONS = {
  primary: ["sadness", "anxiety", "anger", "joy", "fear", "surprise", "neutral"] as const,
  secondary: ["loneliness", "guilt", "shame", "hope", "frustration", "exhaustion"] as const,
  risk: ["low", "medium", "high", "critical"] as const,
} as const;

export type PrimaryEmotion = (typeof EMOTIONS.primary)[number];
export type RiskLevel = (typeof EMOTIONS.risk)[number];

export interface EmotionResult {
  primary: PrimaryEmotion;
  intensity: number; // 1-10
  secondary: string[];
  riskLevel: RiskLevel;
  isCrisis: boolean;
  triggers: string[];
}

/** 危机关键词（必须100%检出）*/
const CRISIS_KEYWORDS = [
  "不想活了",
  "自杀",
  "去死",
  "结束生命",
  "伤害自己",
  "活着没意义",
  "太累了不想撑了",
  "撑不下去了",
  "想消失",
  "解脱了",
  "割腕",
  "跳楼",
  "服药",
  "死了算了",
  "没必要活着",
  "永远离开",
];

/** 负面情绪关键词及权重 */
const EMOTION_KEYWORDS: Record<string, { emotion: PrimaryEmotion; weight: number }[]> = {
  难过: [{ emotion: "sadness", weight: 2 }],
  伤心: [{ emotion: "sadness", weight: 2 }],
  哭: [{ emotion: "sadness", weight: 1 }],
  焦虑: [{ emotion: "anxiety", weight: 3 }],
  紧张: [{ emotion: "anxiety", weight: 2 }],
  担心: [{ emotion: "anxiety", weight: 1 }],
  害怕: [{ emotion: "fear", weight: 2 }],
  恐惧: [{ emotion: "fear", weight: 3 }],
  愤怒: [{ emotion: "anger", weight: 3 }],
  生气: [{ emotion: "anger", weight: 2 }],
  烦: [{ emotion: "anger", weight: 1 }],
  开心: [{ emotion: "joy", weight: 2 }],
  快乐: [{ emotion: "joy", weight: 2 }],
  高兴: [{ emotion: "joy", weight: 2 }],
  孤独: [{ emotion: "sadness", weight: 2 }],
  疲惫: [{ emotion: "sadness", weight: 1 }],
  绝望: [{ emotion: "sadness", weight: 4 }],
  压力: [{ emotion: "anxiety", weight: 2 }],
};

/**
 * 基于规则的快速情绪检测（用于危机预检，无需 LLM）
 * @returns 情绪分析结果
 */
export function analyzeEmotionByRules(text: string): EmotionResult {
  // 危机检测（最高优先级）
  const isCrisis = CRISIS_KEYWORDS.some((kw) => text.includes(kw));

  // 关键词匹配计分
  const scores: Record<PrimaryEmotion, number> = {
    sadness: 0,
    anxiety: 0,
    anger: 0,
    joy: 0,
    fear: 0,
    surprise: 0,
    neutral: 1, // 默认基础分
  };

  for (const [kw, mappings] of Object.entries(EMOTION_KEYWORDS)) {
    if (text.includes(kw)) {
      for (const { emotion, weight } of mappings) {
        scores[emotion] += weight;
      }
    }
  }

  // 找最高分情绪
  let primary: PrimaryEmotion = "neutral";
  let maxScore = 0;
  for (const [emotion, score] of Object.entries(scores) as [PrimaryEmotion, number][]) {
    if (score > maxScore) {
      maxScore = score;
      primary = emotion;
    }
  }

  // 计算强度（1-10）
  const intensity = isCrisis ? 10 : Math.min(Math.round(maxScore * 1.5 + 2), 10);

  // 风险等级
  let riskLevel: RiskLevel = "low";
  if (isCrisis) riskLevel = "critical";
  else if (intensity >= 8) riskLevel = "high";
  else if (intensity >= 5) riskLevel = "medium";

  // 提取触发词
  const triggers = Object.keys(EMOTION_KEYWORDS).filter((kw) => text.includes(kw));

  return {
    primary,
    intensity,
    secondary: [],
    riskLevel,
    isCrisis,
    triggers,
  };
}

/** 危机干预资源（中国大陆）*/
export const CRISIS_RESOURCES = `
🆘 **如果你正处于危机中，请立即寻求帮助：**
- 📞 **北京心理危机研究与干预中心**: 010-82951332
- 📞 **全国心理援助热线**: 400-161-9995
- 📞 **生命热线**: 400-821-1215
- 📞 **希望24热线**: 400-161-9995
- 🏥 **就近前往医院急诊科**

你不是一个人在面对这一切。❤️
`.trim();

/** 获取情绪的中文名称 */
export function getEmotionLabel(emotion: PrimaryEmotion): string {
  const labels: Record<PrimaryEmotion, string> = {
    sadness: "悲伤",
    anxiety: "焦虑",
    anger: "愤怒",
    joy: "愉悦",
    fear: "恐惧",
    surprise: "惊讶",
    neutral: "平静",
  };
  return labels[emotion] || "平静";
}
