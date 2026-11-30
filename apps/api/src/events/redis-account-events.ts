import { Logger, type OnApplicationShutdown } from "@nestjs/common";
import { accountEventSchema, type AccountEvent } from "@unibooru/schemas";
import { Redis } from "ioredis";

import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import type { AccountEventListener, AccountEvents } from "./account-events";

const PREFIX = "unibooru:events:";
const WARN_EVERY_MS = inMilliseconds(30, TIME_UNIT.SECOND);

/**
 * Account events over Redis pub/sub, so a worker that steps an import reaches the API that holds the page's
 * stream. One subscription per Account that has a stream open in this process, dropped with the last one.
 * Connections open when first needed.
 */
export class RedisAccountEvents implements AccountEvents, OnApplicationShutdown {
  private readonly log = new Logger("Events");
  private publisher: Redis | null = null;
  private subscriber: Redis | null = null;
  private readonly listeners = new Map<string, Set<AccountEventListener>>();
  private lastWarnedAt = 0;

  constructor(private readonly redisUrl: string) {}

  private warn(message: string) {
    const now = Date.now();

    if (now - this.lastWarnedAt > WARN_EVERY_MS) {
      this.lastWarnedAt = now;
      this.log.warn(message);
    }
  }

  private connect(options: { fast: boolean }): Redis {
    // A publish while Redis is down fails at once instead of queueing: an event that late is no use.
    const connection = new Redis(this.redisUrl, options.fast ? { maxRetriesPerRequest: 1, enableOfflineQueue: false } : { maxRetriesPerRequest: null });

    connection.on("error", (error: Error) => {
      this.warn(error.message || "connection refused");
    });

    return connection;
  }

  publish(accountId: string, event: AccountEvent) {
    this.publisher ??= this.connect({ fast: true });
    this.publisher.publish(`${PREFIX}${accountId}`, JSON.stringify(event)).catch((error: unknown) => {
      this.warn(`event not published: ${String(error)}`);
    });
  }

  private subscription(): Redis {
    if (this.subscriber) {
      return this.subscriber;
    }

    const connection = this.connect({ fast: false });

    connection.on("message", (channel: string, raw: string) => {
      const accountId = channel.slice(PREFIX.length);

      try {
        const event = accountEventSchema.parse(JSON.parse(raw));

        for (const listener of this.listeners.get(accountId) ?? []) {
          listener(event);
        }
      } catch (error) {
        this.warn(`event dropped: ${String(error)}`);
      }
    });
    this.subscriber = connection;

    return connection;
  }

  subscribe(accountId: string, listener: AccountEventListener) {
    const channel = `${PREFIX}${accountId}`;
    let set = this.listeners.get(accountId);

    if (!set) {
      set = new Set();
      this.listeners.set(accountId, set);
      this.subscription()
        .subscribe(channel)
        .catch((error: unknown) => {
          this.warn(`not subscribed: ${String(error)}`);
        });
    }

    set.add(listener);

    return () => {
      set.delete(listener);

      if (set.size === 0 && this.listeners.get(accountId) === set) {
        this.listeners.delete(accountId);
        this.subscriber?.unsubscribe(channel).catch(() => undefined);
      }
    };
  }

  onApplicationShutdown() {
    this.publisher?.disconnect();
    this.subscriber?.disconnect();
  }
}
