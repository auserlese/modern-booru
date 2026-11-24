import { Global, Module } from "@nestjs/common";

import { QueueMonitor } from "../queue-monitor";
import { MetricsController } from "./metrics.controller";
import { MetricsService } from "./metrics.service";

@Global()
@Module({
  controllers: [MetricsController],
  providers: [MetricsService, QueueMonitor],
  exports: [MetricsService, QueueMonitor],
})
export class MetricsModule {}
