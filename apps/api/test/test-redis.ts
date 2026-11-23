import { randomBytes } from "node:crypto";

import { Redis } from "ioredis";

/** The compose Redis (`pnpm dev:services`); override with TEST_REDIS_URL. */
export const TEST_REDIS_URL = process.env.TEST_REDIS_URL ?? "redis://localhost:6380";

export type TestRedis = {
  url: string;
  /** Namespaces every key a test writes (BullMQ's `prefix` option). */
  prefix: string;
  /** Deletes every key under the prefix, so a run leaves nothing in the shared Redis. */
  clear: () => Promise<void>;
};

export function createTestRedis(): TestRedis {
  const prefix = `test-${randomBytes(4).toString("hex")}`;

  return {
    url: TEST_REDIS_URL,
    prefix,
    clear: async () => {
      const redis = new Redis(TEST_REDIS_URL);

      try {
        const keys = await redis.keys(`${prefix}:*`);

        if (keys.length > 0) {
          await redis.del(...keys);
        }
      } finally {
        redis.disconnect();
      }
    },
  };
}
