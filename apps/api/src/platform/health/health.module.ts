import { Module } from "@nestjs/common";
import { TerminusModule } from "@nestjs/terminus";

import { HealthController } from "./health.controller";
import { HealthService } from "./health.service";
import { ProbesController } from "./probes.controller";
import { ReadinessService } from "./readiness.service";

@Module({
  imports: [TerminusModule.forRoot({ errorLogStyle: "json" })],
  controllers: [HealthController, ProbesController],
  providers: [HealthService, ReadinessService],
})
export class HealthModule {}
