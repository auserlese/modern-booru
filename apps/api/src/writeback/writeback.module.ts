import { Module } from "@nestjs/common";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { CredentialVaultModule } from "../credentials/credential-vault.module";
import { TrustedOriginGuard } from "../credentials/trusted-origin.guard";
import { SourcesModule } from "../sources/sources.module";
import { ActionsService } from "./actions.service";
import { CommentsService } from "./comments.service";
import { WRITEBACK_QUEUE } from "./jobs";
import { BullWritebackQueue } from "./writeback-queue";
import { WritebackController } from "./writeback.controller";
import { WritebackRunner } from "./writeback-runner";

@Module({
  imports: [SourcesModule, CredentialVaultModule],
  controllers: [WritebackController],
  providers: [
    TrustedOriginGuard,
    WritebackRunner,
    {
      provide: WRITEBACK_QUEUE,
      inject: [ENV, WritebackRunner],
      useFactory: (env: Env, runner: WritebackRunner) =>
        new BullWritebackQueue(
          {
            redisUrl: env.REDIS_URL,
            worker: env.WRITEBACK_WORKER,
            maxAttempts: env.WRITEBACK_MAX_ATTEMPTS,
            backoffMs: env.WRITEBACK_BACKOFF_MS,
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
