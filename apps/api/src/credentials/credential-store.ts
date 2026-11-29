import { type SourceId, sourceIdSchema } from "@unibooru/schemas";
import type { Redis } from "ioredis";
import { z } from "zod";

import { sourceCredentialSchema } from "../sources/credentials";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";

/** What the vault keeps per Source: the Credential as an adapter signs with it, who it belongs to, when it was tested. */
export const storedCredentialSchema = z.object({
  user: z.string(),
  credential: sourceCredentialSchema,
  /** Epoch milliseconds of the "Save & test" call that accepted it. */
  verifiedAt: z.number(),
});
export type StoredCredential = z.infer<typeof storedCredentialSchema>;

/** A set of Credentials behind one session id, one per Source, expiring together. */
export type CredentialSet = { entries: Partial<Record<SourceId, StoredCredential>>; expiresAt: number };

/**
 * Where ephemeral Credentials live (ADR 0005). A set has a random id and a sliding TTL: `use` pushes the expiry
 * back, `peek` never does, so asking what is connected does not keep a Credential alive.
 */
export type CredentialStore = {
  /** The Credential for one Source, expiry pushed back by `ttlSeconds`. Null when absent or lapsed. */
  use(id: string, source: SourceId, ttlSeconds: number): Promise<StoredCredential | null>;
  peek(id: string): Promise<CredentialSet | null>;
  put(id: string, source: SourceId, entry: StoredCredential, ttlSeconds: number): Promise<void>;
  remove(id: string, source: SourceId): Promise<void>;
};

const keyOf = (id: string) => `credentials:${id}`;

function parseEntry(raw: string | null): StoredCredential | null {
  if (raw === null) {
    return null;
  }

  try {
    const parsed = storedCredentialSchema.safeParse(JSON.parse(raw));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function entriesOf(fields: Record<string, string>): CredentialSet["entries"] {
  const entries: CredentialSet["entries"] = {};

  for (const [source, raw] of Object.entries(fields)) {
    const id = sourceIdSchema.safeParse(source);
    const entry = parseEntry(raw);

    if (id.success && entry) {
      entries[id.data] = entry;
    }
  }

  return entries;
}

/** One Redis hash per set, a field per Source, so two tabs adding two Sources never overwrite each other. */
export class RedisCredentialStore implements CredentialStore {
  constructor(
    private readonly redis: Redis,
    private readonly now: () => number = () => Date.now()
  ) {}

  async use(id: string, source: SourceId, ttlSeconds: number) {
    const entry = parseEntry(await this.redis.hget(keyOf(id), source));

    if (entry) {
      await this.redis.expire(keyOf(id), ttlSeconds);
    }

    return entry;
  }

  async peek(id: string) {
    const [fields, ttlMs] = await Promise.all([
      this.redis.hgetall(keyOf(id)),
      this.redis.pttl(keyOf(id)),
    ]);
    const entries = entriesOf(fields);

    return ttlMs > 0 && Object.keys(entries).length > 0
      ? { entries, expiresAt: this.now() + ttlMs }
      : null;
  }

  async put(id: string, source: SourceId, entry: StoredCredential, ttlSeconds: number) {
    await this.redis
      .multi()
      .hset(keyOf(id), source, JSON.stringify(entry))
      .expire(keyOf(id), ttlSeconds)
      .exec();
  }

  async remove(id: string, source: SourceId) {
    await this.redis.hdel(keyOf(id), source);
  }
}

/** The same behaviour in process memory, with a clock a test can move. */
export class MemoryCredentialStore implements CredentialStore {
  private readonly sets = new Map<string, { entries: CredentialSet["entries"]; expiresAt: number }>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  private live(id: string) {
    const set = this.sets.get(id);

    if (!set || set.expiresAt <= this.now()) {
      this.sets.delete(id);
      return null;
    }

    return set;
  }

  use(id: string, source: SourceId, ttlSeconds: number) {
    const set = this.live(id);
    const entry = set?.entries[source] ?? null;

    if (set && entry) {
      set.expiresAt = this.now() + inMilliseconds(ttlSeconds, TIME_UNIT.SECOND);
    }

    return Promise.resolve(entry);
  }

  peek(id: string) {
    const set = this.live(id);

    return Promise.resolve(set && Object.keys(set.entries).length > 0 ? { ...set } : null);
  }

  put(id: string, source: SourceId, entry: StoredCredential, ttlSeconds: number) {
    const set = this.live(id) ?? { entries: {}, expiresAt: 0 };

    set.entries[source] = entry;
    set.expiresAt = this.now() + inMilliseconds(ttlSeconds, TIME_UNIT.SECOND);
    this.sets.set(id, set);

    return Promise.resolve();
  }

  remove(id: string, source: SourceId) {
    const set = this.live(id);

    if (set) {
      delete set.entries[source];
    }

    return Promise.resolve();
  }
}
