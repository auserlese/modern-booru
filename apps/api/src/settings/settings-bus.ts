import { Logger, type OnApplicationShutdown } from "@nestjs/common";
import { Redis } from "ioredis";

const CHANNEL = "unibooru:settings";

/** Tells every process (API and workers) that an instance setting changed, so each drops its cached copy. */
export type SettingsBus = {
  publish(): void;
  /** Returns the function that stops listening. */
  subscribe(listener: () => void): () => void;
};

/** One process only: for tests. */
export class MemorySettingsBus implements SettingsBus {
  private readonly listeners = new Set<() => void>();

  publish() {
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }
}

/** Redis pub/sub. A missed message costs at most the cache's TTL, never a wrong answer for longer. */
export class RedisSettingsBus implements SettingsBus, OnApplicationShutdown {
  private readonly log = new Logger("SettingsBus");
  private publisher: Redis | null = null;
  private subscriber: Redis | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly redisUrl: string) {}

  // The offline queue stays on: the first publish after boot happens before the lazy connection is up.
  private connect(options: { subscriber: boolean }) {
    const connection = new Redis(this.redisUrl, { maxRetriesPerRequest: options.subscriber ? null : 1 });

    connection.on("error", (error: Error) => this.log.warn(error.message || "connection refused"));

    return connection;
  }

  publish() {
    this.publisher ??= this.connect({ subscriber: false });
    this.publisher.publish(CHANNEL, "changed").catch((error: unknown) => this.log.warn(`not published: ${String(error)}`));
  }

  subscribe(listener: () => void) {
    if (!this.subscriber) {
      this.subscriber = this.connect({ subscriber: true });
      this.subscriber.on("message", () => {
        for (const each of this.listeners) {
          each();
        }
      });
      this.subscriber.subscribe(CHANNEL).catch((error: unknown) => this.log.warn(`not subscribed: ${String(error)}`));
    }

    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  onApplicationShutdown() {
    this.publisher?.disconnect();
    this.subscriber?.disconnect();
  }
}
