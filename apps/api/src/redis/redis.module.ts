import { Global, Inject, Logger, Module, type OnApplicationShutdown } from "@nestjs/common";
import { Redis } from "ioredis";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { REDIS } from "./tokens";

@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [ENV],
      useFactory: (env: Env) => {
        // lazyConnect: the process (and the OpenAPI dump) starts without Redis; only a command connects.
        const redis = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
        const logger = new Logger("Redis");

        // Without a listener ioredis prints every reconnect failure as an unhandled error event.
        redis.on("error", (error: Error) => logger.warn(error.message || "connection refused"));

        return redis;
      },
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
