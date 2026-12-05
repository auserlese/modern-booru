import { Controller, Get, Inject } from "@nestjs/common";
import { SkipRateLimit } from "../../auth/user-rate-limit";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { HealthResponseDto } from "./health.dto";
import { HealthService } from "./health.service";
import { Public } from "../../authz/access";

@ApiTags("health")
@SkipRateLimit()
@Public()
@Controller("health")
export class HealthController {
  constructor(@Inject(HealthService) private readonly health: HealthService) {}

  @Get()
  @ApiOperation({ operationId: "getHealth", summary: "Liveness and backing service status" })
  @ZodResponse({ status: 200, type: HealthResponseDto })
  getHealth() {
    return this.health.check();
  }
}
