import { Module } from "@nestjs/common";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { CredentialVaultModule } from "../credentials/credential-vault.module";
import { TrustedOriginGuard } from "../credentials/trusted-origin.guard";
import { EventsModule } from "../events/events.module";
import { QueueMonitor } from "../platform/queue-monitor";
import { RequestContext } from "../platform/request-context";
import { SourcesModule } from "../sources/sources.module";
import { ActionsService } from "./actions.service";
import { CommentsService } from "./comments.service";
import { WRITEBACK_QUEUE } from "./jobs";
import { BullWritebackQueue } from "./writeback-queue";
import { WritebackController } from "./writeback.controller";
import { WritebackRunner } from "./writeback-runner";

@Module({
  imports: [SourcesModule, CredentialVaultModule, EventsModule],
  controllers: [WritebackController],
  providers: [
    TrustedOriginGuard,
    WritebackRunner,
    {
      provide: WRITEBACK_QUEUE,
      inject: [ENV, WritebackRunner, RequestContext, QueueMonitor],
      useFactory: (env: Env, runner: WritebackRunner, context: RequestContext, monitor: QueueMonitor) =>
        new BullWritebackQueue(
          {
            redisUrl: env.REDIS_URL,
            worker: env.WRITEBACK_WORKER,
            maxAttempts: env.WRITEBACK_MAX_ATTEMPTS,
            backoffMs: env.WRITEBACK_BACKOFF_MS,
            context,
            monitor,
          },
          runner
        ),
    },
    ActionsService,
    CommentsService,
  ],
  exports: [ActionsService],
})
export class WritebackModule {}
