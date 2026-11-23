import { Module } from "@nestjs/common";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { SourcesModule } from "../sources/sources.module";
import { FeedService } from "./feed.service";
import { FollowPoller } from "./follow-poller";
import { BullFollowScheduler } from "./follow-scheduler";
import { FeedController, FollowsController } from "./follows.controller";
import { FollowsService } from "./follows.service";
import { TestPollController } from "./test-poll.controller";
import { FOLLOW_SCHEDULER } from "./tokens";

@Module({
  imports: [SourcesModule],
  controllers: [FollowsController, FeedController, TestPollController],
  providers: [
    FollowPoller,
    {
      provide: FOLLOW_SCHEDULER,
      inject: [ENV, FollowPoller],
      useFactory: (env: Env, poller: FollowPoller) =>
        new BullFollowScheduler(
          { redisUrl: env.REDIS_URL, worker: env.FOLLOW_WORKER, tickSeconds: env.FOLLOW_TICK_SECONDS },
          poller
        ),
    },
    FollowsService,
    FeedService,
  ],
})
export class FollowsModule {}
