/**
 * 应用品牌常量（忆伴AI）
 * 可通过环境变量覆盖，便于不同部署环境使用不同文案
 */

/** 应用简称，用于标题、导航、登录页等 */
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME ?? "忆伴AI";

/**
 * 品牌 Slogan：忆伴，记得你的所有
 */
export const APP_TAGLINE = process.env.NEXT_PUBLIC_APP_TAGLINE ?? "忆伴，记得你的所有";

/** 用于 meta description、副文案等 */
export const APP_DESCRIPTION =
  process.env.NEXT_PUBLIC_APP_DESCRIPTION ??
  `${APP_TAGLINE}。具备长期记忆与情绪陪伴，让对话有温度、有延续。`;
