import { Global, Inject, Module, type OnApplicationShutdown } from "@nestjs/common";
import { Redis } from "ioredis";

import { ENV } from "../config/tokens";
import type { Env } from "../config/env";
import { REDIS } from "./tokens";

@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [ENV],
      // lazyConnect: the process (and the OpenAPI dump) starts without Redis; only a command connects.
      useFactory: (env: Env) =>
        new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 }),
    },
  ],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  onApplicationShutdown() {
    this.redis.disconnect();
  }
}
