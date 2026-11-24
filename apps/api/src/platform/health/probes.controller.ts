import { Controller, Get, Inject } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { HealthCheck } from "@nestjs/terminus";

import { SkipRateLimit } from "../../auth/user-rate-limit";
import { ReadinessService } from "./readiness.service";

/**
 * `GET /health/live` answers 200 while the process runs; `GET /health/ready` answers 503 with the failing dependency named
 * when this instance should not receive traffic. `GET /health` (the web app's panel) stays a summary that is always 200.
 */
@ApiExcludeController()
@SkipRateLimit()
@Controller("health")
export class ProbesController {
  constructor(@Inject(ReadinessService) private readonly readiness: ReadinessService) {}

  @Get("live")
  @HealthCheck()
  live() {
    return this.readiness.live();
  }

  @Get("ready")
  @HealthCheck()
  ready() {
    return this.readiness.ready();
  }
}
