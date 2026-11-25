import { Inject, Injectable } from "@nestjs/common";
import { HealthCheckService, HealthIndicatorService } from "@nestjs/terminus";
import type { Redis } from "ioredis";
import type { Pool } from "pg";

import type { Env } from "../../config/env";
import { ENV } from "../../config/tokens";
import { PG_POOL } from "../../db/tokens";
import { REDIS } from "../../redis/tokens";
import { QueueMonitor } from "../queue-monitor";
import { inMilliseconds, TIME_UNIT } from "../../platform/duration";

const PROBE_TIMEOUT_MS = inMilliseconds(1.5, TIME_UNIT.SECOND);

/** Runs `check`, giving up after `PROBE_TIMEOUT_MS`, so a hung dependency answers "down" instead of hanging the probe. */
async function within(check: () => Promise<unknown>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;

  try {
    await Promise.race([
      check(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timed out")), PROBE_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Liveness is "the event loop answers" and needs no dependency. Readiness is "this instance can serve": Postgres and Redis
 * answer, imagor is reachable when `IMAGOR_HEALTH_URL` names it, and the queues can be read. Messages never carry a
 * connection string or an address.
 */
@Injectable()
export class ReadinessService {
  constructor(
    @Inject(HealthCheckService) private readonly health: HealthCheckService,
    @Inject(HealthIndicatorService) private readonly indicators: HealthIndicatorService,
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(QueueMonitor) private readonly queues: QueueMonitor,
    @Inject(ENV) private readonly env: Pick<Env, "IMAGOR_HEALTH_URL">
  ) {}

  live() {
    return this.health.check([]);
  }

  ready() {
    const imagorUrl = this.env.IMAGOR_HEALTH_URL;
    // Started once and shared: Terminus runs the checks side by side, and the queue check needs to know how Redis answered.
    const redis = this.probe("redis", () => this.redis.ping());

    return this.health.check([
      () => this.probe("postgres", () => this.pool.query("select 1")),
      () => redis,
      ...(imagorUrl ? [() => this.imagor(imagorUrl)] : []),
      // Reading a queue with Redis down would only pile commands up behind the connection, so it is not tried.
      () =>
        this.probe("queues", async () => {
          if ((await redis).redis.status !== "up") {
            throw new Error("redis is down");
          }

          await this.readQueues();
        }),
    ]);
  }

  private async probe<TKey extends string>(key: TKey, check: () => Promise<unknown>) {
    const session = this.indicators.check(key);

    try {
      await within(check);

      return session.up();
    } catch (error) {
      return session.down(error instanceof Error && error.message === "timed out" ? "timed out" : "unreachable");
    }
  }

  private imagor(url: string) {
    return this.probe("imagor", async () => {
      const response = await fetch(url, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });

      await response.body?.cancel();

      if (!response.ok) {
        throw new Error("not ok");
      }
    });
  }

  private async readQueues() {
    await Promise.all(this.queues.list().map((queue) => queue.counts()));
  }
}
