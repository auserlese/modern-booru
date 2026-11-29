import { Inject, Injectable } from "@nestjs/common";
import type { HealthResponse } from "@unibooru/schemas";
import type { Redis } from "ioredis";
import type { Pool } from "pg";

import { PG_POOL } from "../../db/tokens";
import { REDIS } from "../../redis/tokens";
import { inMilliseconds, TIME_UNIT } from "../../platform/duration";

type ServiceStatus = HealthResponse["services"]["postgres"];

const PROBE_TIMEOUT_MS = inMilliseconds(1.5, TIME_UNIT.SECOND);

async function probe(check: () => Promise<unknown>): Promise<ServiceStatus> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("probe timed out")), PROBE_TIMEOUT_MS);
  });

  try {
    await Promise.race([check(), timeout]);
    return "up";
  } catch {
    return "down";
  } finally {
    clearTimeout(timer);
  }
}

export function summarize(services: HealthResponse["services"]): HealthResponse["status"] {
  return Object.values(services).every((status) => status === "up") ? "ok" : "degraded";
}

@Injectable()
export class HealthService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(REDIS) private readonly redis: Redis
  ) {}

  async check(): Promise<HealthResponse> {
    const [postgres, redis] = await Promise.all([
      probe(() => this.pool.query("select 1")),
      probe(() => this.redis.ping()),
    ]);
    const services = { postgres, redis };

    return { status: summarize(services), services, time: new Date().toISOString() };
  }
}
