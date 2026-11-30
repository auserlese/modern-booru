import { Logger } from "@nestjs/common";
import type { Redis } from "ioredis";
import { z } from "zod";

import { SourceError } from "./errors";
import { inMilliseconds, inSeconds, TIME_UNIT } from "../platform/duration";

export type CacheStore = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
};

export class RedisCacheStore implements CacheStore {
  constructor(private readonly redis: Redis) {}

  get(key: string) {
    return this.redis.get(`cache:${key}`);
  }

  async set(key: string, value: string, ttlSeconds: number) {
    await this.redis.set(`cache:${key}`, value, "EX", ttlSeconds);
  }

  async delete(key: string) {
    await this.redis.del(`cache:${key}`);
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
    this.entries.set(key, { value, expiresAt: this.now() + inMilliseconds(ttlSeconds, TIME_UNIT.SECOND) });
    return Promise.resolve();
  }

  delete(key: string) {
    this.entries.delete(key);
    return Promise.resolve();
  }
}

export type UpstreamCacheOptions = {
  /** How long past its TTL an entry is still served (while a refresh runs in the background). 0 turns stale serving off. */
  staleSeconds?: number;
  /** How long a "not found" answer is remembered. 0 turns negative caching off. */
  negativeSeconds?: number;
  now?: () => number;
  /** Told what happened to every read, for metrics: `resource` is the key's first segment (`post`, `comments`, ...). */
  observer?: CacheObserver;
};

export type RememberOptions = {
  /**
   * For a value that is the same for every reader but whose failures are not: the data lives under `key`, while a
   * remembered "not found" and the single flight live under this key, so one reader's miss (say, anonymous) is never
   * served to another who has a Credential.
   */
  failureKey?: string;
};

export type CacheResult = "hit" | "stale" | "negative" | "miss" | "coalesced";
export type CacheObserver = (event: { resource: string; result: CacheResult }) => void;

export const DEFAULT_STALE_SECONDS = inSeconds(10, TIME_UNIT.MINUTE);
export const DEFAULT_NEGATIVE_SECONDS = 30;

/** What the store holds: the value or a remembered "not found", and when it stops being fresh. */
const entrySchema = z.union([
  z.object({ fresh: z.number(), data: z.unknown() }),
  z.object({ fresh: z.number(), missing: z.string() }),
]);

/**
 * Upstream response cache. Values are re-validated on read (the store is a boundary), and a cache failure
 * is never a request failure: Redis down means every call goes upstream, still rate limited.
 *
 * - Concurrent misses on one key share one upstream call (single flight, per process).
 * - A past-TTL entry is served at once and refreshed in the background (stale-while-revalidate), so a rate
 *   limited or failing Source costs readers nothing until the stale window ends.
 * - An upstream failure is never stored as an answer. Only `not_found` is remembered, briefly.
 */
export class UpstreamCache {
  private readonly logger = new Logger("UpstreamCache");
  private readonly flights = new Map<string, Promise<unknown>>();
  private readonly staleSeconds: number;
  private readonly negativeSeconds: number;
  private readonly now: () => number;
  private readonly observer: CacheObserver | undefined;

  constructor(
    private readonly store: CacheStore,
    options: UpstreamCacheOptions = {}
  ) {
    this.staleSeconds = options.staleSeconds ?? DEFAULT_STALE_SECONDS;
    this.negativeSeconds = options.negativeSeconds ?? DEFAULT_NEGATIVE_SECONDS;
    this.now = options.now ?? (() => Date.now());
    this.observer = options.observer;
  }

  private observe(key: string, result: CacheResult) {
    this.observer?.({ resource: key.slice(0, key.indexOf(":")) || key, result });
  }

  async remember<TSchema extends z.ZodType>(
    key: string,
    ttlSeconds: number,
    schema: TSchema,
    load: () => Promise<z.input<TSchema>>,
    options: RememberOptions = {}
  ): Promise<z.output<TSchema>> {
    const failureKey = options.failureKey ?? key;
    const stored = await this.read(key);
    const entry = stored && "data" in stored ? stored : (await this.readFailure(key, failureKey, stored));
    const fresh = entry !== undefined && entry.fresh > this.now();

    if (entry && "missing" in entry) {
      if (fresh) {
        this.observe(key, "negative");
        throw new SourceError("not_found", entry.missing);
      }
    } else if (entry) {
      const parsed = schema.safeParse(entry.data);

      if (parsed.success) {
        this.observe(key, fresh ? "hit" : "stale");

        if (!fresh) {
          void this.fill(key, ttlSeconds, schema, load, failureKey).catch((error: unknown) => {
            this.logger.warn(`Background refresh of ${key} failed: ${String(error)}`);
          });
        }

        return parsed.data;
      }
    }

    this.observe(key, this.flights.has(failureKey) ? "coalesced" : "miss");

    return this.fill(key, ttlSeconds, schema, load, failureKey);
  }

  /** What is stored under `key`, fresh or past its TTL, or null. Never asks the Source and never refreshes. */
  async peek<TSchema extends z.ZodType>(key: string, schema: TSchema): Promise<z.output<TSchema> | null> {
    const entry = await this.read(key);

    if (!entry || !("data" in entry)) {
      return null;
    }

    const parsed = schema.safeParse(entry.data);

    return parsed.success ? parsed.data : null;
  }

  /** Stores state that is ours, not a copy of the Source: it is never refreshed in the background and is gone `ttlSeconds` after the write. */
  async put(key: string, ttlSeconds: number, value: unknown): Promise<void> {
    await this.write(key, ttlSeconds, { data: value }, ttlSeconds);
  }

  /** Drops an entry that a write has made untrue. */
  async forget(key: string): Promise<void> {
    await this.store.delete(key).catch((error: unknown) => {
      this.logger.warn(`Cache delete failed: ${String(error)}`);
    });
  }

  private fill<TSchema extends z.ZodType>(
    key: string,
    ttlSeconds: number,
    schema: TSchema,
    load: () => Promise<z.input<TSchema>>,
    failureKey: string
  ): Promise<z.output<TSchema>> {
    const running = this.flights.get(failureKey);

    if (running) {
      return running.then((value) => schema.parse(value));
    }

    const flight = this.load(key, ttlSeconds, schema, load, failureKey).finally(() => {
      this.flights.delete(failureKey);
    });

    this.flights.set(failureKey, flight);

    return flight;
  }

  private async load<TSchema extends z.ZodType>(
    key: string,
    ttlSeconds: number,
    schema: TSchema,
    load: () => Promise<z.input<TSchema>>,
    failureKey: string
  ): Promise<z.output<TSchema>> {
    let fresh: z.output<TSchema>;

    try {
      fresh = schema.parse(await load());
    } catch (error) {
      if (error instanceof SourceError && error.code === "not_found" && this.negativeSeconds > 0) {
        await this.write(failureKey, this.negativeSeconds, { missing: error.message }, this.negativeSeconds);
      }

      throw error;
    }

    await this.write(key, ttlSeconds, { data: fresh }, ttlSeconds + this.staleSeconds);

    return fresh;
  }

  private async write(
    key: string,
    freshSeconds: number,
    outcome: { data: unknown } | { missing: string },
    keepSeconds: number
  ): Promise<void> {
    await this.store
      .set(key, JSON.stringify({ fresh: this.now() + inMilliseconds(freshSeconds, TIME_UNIT.SECOND), ...outcome }), keepSeconds)
      .catch((error: unknown) => {
        this.logger.warn(`Cache write failed: ${String(error)}`);
      });
  }

  /** The remembered "not found" for a shared-data key, which lives under its own key; the stored entry itself when they are one. */
  private async readFailure(key: string, failureKey: string, stored: z.infer<typeof entrySchema> | undefined) {
    return stored ?? (failureKey === key ? undefined : await this.read(failureKey));
  }

  private async read(key: string): Promise<z.infer<typeof entrySchema> | undefined> {
    try {
      const raw = await this.store.get(key);

      if (raw === null) {
        return undefined;
      }

      const parsed = entrySchema.safeParse(JSON.parse(raw));

      return parsed.success ? parsed.data : undefined;
    } catch (error) {
      this.logger.warn(`Cache read failed: ${String(error)}`);
      return undefined;
    }
  }
}
