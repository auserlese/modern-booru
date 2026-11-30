import { Module } from "@nestjs/common";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import { QueueMonitor } from "../platform/queue-monitor";
import { SourcesModule } from "../sources/sources.module";
import { CatalogController } from "./catalog.controller";
import { CatalogRefresher, type SweepOptions } from "./catalog-refresher";
import { BullCatalogScheduler } from "./catalog-scheduler";
import { CATALOG_SCHEDULER, CATALOG_SWEEP_OPTIONS } from "./tokens";

@Module({
  imports: [SourcesModule],
  controllers: [CatalogController],
  providers: [
    {
      provide: CATALOG_SWEEP_OPTIONS,
      inject: [ENV],
      // Only what the operator set: the Source's own declared pacing stands for the rest.
      useFactory: (env: Env): SweepOptions => ({
        pacing: {
          ...(env.CATALOG_SWEEP_PAGES_PER_BURST ? { pagesPerBurst: env.CATALOG_SWEEP_PAGES_PER_BURST } : {}),
          ...(env.CATALOG_SWEEP_PAUSE_SECONDS === undefined
            ? {}
            : { pauseMs: inMilliseconds(env.CATALOG_SWEEP_PAUSE_SECONDS, TIME_UNIT.SECOND) }),
        },
      }),
    },
    CatalogRefresher,
    {
      provide: CATALOG_SCHEDULER,
      inject: [ENV, CatalogRefresher, QueueMonitor],
      useFactory: (env: Env, refresher: CatalogRefresher, monitor: QueueMonitor) =>
        new BullCatalogScheduler(
          { redisUrl: env.REDIS_URL, worker: env.CATALOG_WORKER, monitor },
          refresher
        ),
    },
  ],
  exports: [CatalogRefresher],
})
export class CatalogModule {}
