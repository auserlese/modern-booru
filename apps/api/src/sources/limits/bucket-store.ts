import type { Redis } from "ioredis";

import { type BucketConfig, type BucketState, type Reservation, reserve } from "./token-bucket";

export type BucketStore = {
  reserve(
    key: string,
    config: BucketConfig,
    nowMs: number,
    maxWaitMs: number
  ): Promise<Reservation>;
};

export class MemoryBucketStore implements BucketStore {
  private readonly buckets = new Map<string, BucketState>();

  reserve(
    key: string,
    config: BucketConfig,
    nowMs: number,
    maxWaitMs: number
  ): Promise<Reservation> {
    const result = reserve(this.buckets.get(key) ?? null, config, nowMs, maxWaitMs);

    if (!result.granted) {
      return Promise.resolve(result);
    }

    this.buckets.set(key, result.state);
    return Promise.resolve({ granted: true, waitMs: result.waitMs });
  }
}

// The same arithmetic as `reserve`, atomic in Redis so several API instances share one budget per Source.
const RESERVE_SCRIPT = `
local capacity = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local maxWait = tonumber(ARGV[4])
local state = redis.call('HMGET', KEYS[1], 'tokens', 'updated')
local available = capacity
if state[1] then
  local elapsed = math.max(0, now - tonumber(state[2])) / 1000
  available = math.min(capacity, tonumber(state[1]) + elapsed * rate)
end
local remaining = available - 1
local wait = 0
if remaining < 0 then wait = math.ceil(-remaining / rate * 1000) end
if wait > maxWait then return {0, wait} end
redis.call('HSET', KEYS[1], 'tokens', tostring(remaining), 'updated', tostring(now))
redis.call('PEXPIRE', KEYS[1], math.ceil(capacity / rate * 1000) + maxWait + 1000)
return {1, wait}
`;

export class RedisBucketStore implements BucketStore {
  constructor(private readonly redis: Redis) {}

  async reserve(
    key: string,
    config: BucketConfig,
    nowMs: number,
    maxWaitMs: number
  ): Promise<Reservation> {
    const raw: unknown = await this.redis.eval(
      RESERVE_SCRIPT,
      1,
      `ratelimit:${key}`,
      config.capacity,
      config.refillPerSecond,
      nowMs,
      maxWaitMs
    );

    if (!Array.isArray(raw) || typeof raw[0] !== "number" || typeof raw[1] !== "number") {
      throw new Error("Unexpected reply from the rate limit script.");
    }

    return raw[0] === 1
      ? { granted: true, waitMs: raw[1] }
      : { granted: false, retryAfterMs: raw[1] };
  }
}
