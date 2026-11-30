import { Module } from "@nestjs/common";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { EventsController } from "./events.controller";
import { RedisAccountEvents } from "./redis-account-events";
import { ACCOUNT_EVENTS } from "./tokens";

@Module({
  controllers: [EventsController],
  providers: [{ provide: ACCOUNT_EVENTS, inject: [ENV], useFactory: (env: Env) => new RedisAccountEvents(env.REDIS_URL) }],
  exports: [ACCOUNT_EVENTS],
})
export class EventsModule {}
