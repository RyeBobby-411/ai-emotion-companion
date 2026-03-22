import Redis from "ioredis";

/** Redis 单例，用于短期会话缓存 */
const globalForRedis = globalThis as unknown as { redis: Redis | undefined };

function createRedisClient(): Redis {
  const client = new Redis(process.env.REDIS_URL || "redis://localhost:6379", {
    maxRetriesPerRequest: 3,
    lazyConnect: true,
  });

  client.on("error", (err) => {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[Redis] 连接错误（开发环境可忽略）:", err.message);
    }
  });

  return client;
}

export const redis = globalForRedis.redis ?? createRedisClient();

if (process.env.NODE_ENV !== "production") globalForRedis.redis = redis;

/** 会话消息缓存 Key 前缀 */
const SESSION_KEY = (userId: string) => `session:${userId}:messages`;

/** 获取用户最近 N 条会话消息 */
export async function getSessionMessages(
  userId: string,
  limit = 10
): Promise<Array<{ role: string; content: string; timestamp: number }>> {
  try {
    const raw = await redis.lrange(SESSION_KEY(userId), -limit, -1);
    return raw.map((item) => JSON.parse(item));
  } catch {
    return [];
  }
}

/** 追加一条消息到会话缓存 */
export async function appendSessionMessage(
  userId: string,
  message: { role: string; content: string }
): Promise<void> {
  try {
    const key = SESSION_KEY(userId);
    await redis.rpush(key, JSON.stringify({ ...message, timestamp: Date.now() }));
    // 只保留最近 50 条
    await redis.ltrim(key, -50, -1);
    // TTL 24 小时
    await redis.expire(key, 24 * 60 * 60);
  } catch (e) {
    console.error("[Redis] 追加消息失败:", e);
  }
}

/** 清空用户会话缓存 */
export async function clearSessionMessages(userId: string): Promise<void> {
  try {
    await redis.del(SESSION_KEY(userId));
  } catch (e) {
    console.error("[Redis] 清空会话失败:", e);
  }
}
