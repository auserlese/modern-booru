import { Module } from "@nestjs/common";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { CredentialVaultModule } from "../credentials/credential-vault.module";
import { EventsModule } from "../events/events.module";
import { QueueMonitor } from "../platform/queue-monitor";
import { SourcesModule } from "../sources/sources.module";
import { HistoryController } from "./history.controller";
import { HistoryImporter } from "./history-importer";
import { BullHistoryScheduler } from "./history-scheduler";
import { HISTORY_SCHEDULER } from "./tokens";

@Module({
  imports: [SourcesModule, CredentialVaultModule, EventsModule],
  controllers: [HistoryController],
  providers: [
    HistoryImporter,
    {
      provide: HISTORY_SCHEDULER,
      inject: [ENV, HistoryImporter, QueueMonitor],
      useFactory: (env: Env, importer: HistoryImporter, monitor: QueueMonitor) =>
        new BullHistoryScheduler({ redisUrl: env.REDIS_URL, worker: env.HISTORY_WORKER, monitor }, importer),
    },
  ],
  exports: [HistoryImporter],
})
export class HistoryModule {}
