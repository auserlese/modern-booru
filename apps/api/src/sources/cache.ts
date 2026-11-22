import { Logger } from "@nestjs/common";
import type { Redis } from "ioredis";
import type { z } from "zod";

export type CacheStore = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
};

export class RedisCacheStore implements CacheStore {
  constructor(private readonly redis: Redis) {}

  get(key: string) {
    return this.redis.get(`cache:${key}`);
  }

  async set(key: string, value: string, ttlSeconds: number) {
    await this.redis.set(`cache:${key}`, value, "EX", ttlSeconds);
  }
}

export class MemoryCacheStore implements CacheStore {
  private readonly entries = new Map<string, { value: string; expiresAt: number }>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  get(key: string) {
    const entry = this.entries.get(key);

    if (!entry || entry.expiresAt <= this.now()) {
      return Promise.resolve(null);
    }

    return Promise.resolve(entry.value);
  }

  set(key: string, value: string, ttlSeconds: number) {
    this.entries.set(key, { value, expiresAt: this.now() + ttlSeconds * 1000 });
    return Promise.resolve();
  }
}

/**
 * Upstream response cache. Values are re-validated on read (the store is a boundary), and a cache failure
 * is never a request failure: Redis down means every call goes upstream, still rate limited.
 */
export class UpstreamCache {
  private readonly logger = new Logger("UpstreamCache");

  constructor(private readonly store: CacheStore) {}

  async remember<TSchema extends z.ZodType>(
    key: string,
    ttlSeconds: number,
    schema: TSchema,
    load: () => Promise<z.input<TSchema>>
  ): Promise<z.output<TSchema>> {
    const cached = await this.read(key, schema);

    if (cached !== undefined) {
      return cached;
    }

    const fresh = schema.parse(await load());

    await this.store.set(key, JSON.stringify(fresh), ttlSeconds).catch((error: unknown) => {
      this.logger.warn(`Cache write failed: ${String(error)}`);
    });

    return fresh;
  }

  private async read<TSchema extends z.ZodType>(
    key: string,
    schema: TSchema
  ): Promise<z.output<TSchema> | undefined> {
    try {
      const raw = await this.store.get(key);

      if (raw === null) {
        return undefined;
      }

      const parsed = schema.safeParse(JSON.parse(raw));

      return parsed.success ? parsed.data : undefined;
    } catch (error) {
      this.logger.warn(`Cache read failed: ${String(error)}`);
      return undefined;
    }
  }
}
