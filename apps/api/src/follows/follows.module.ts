import { Module } from "@nestjs/common";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { QueueMonitor } from "../platform/queue-monitor";
import { RequestContext } from "../platform/request-context";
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
      inject: [ENV, FollowPoller, RequestContext, QueueMonitor],
      useFactory: (env: Env, poller: FollowPoller, context: RequestContext, monitor: QueueMonitor) =>
        new BullFollowScheduler(
          { redisUrl: env.REDIS_URL, worker: env.FOLLOW_WORKER, tickSeconds: env.FOLLOW_TICK_SECONDS, context, monitor },
          poller
        ),
    },
    FollowsService,
    FeedService,
  ],
  exports: [FollowsService],
})
export class FollowsModule {}
