import { Controller, HttpCode, Inject, Post, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { z } from "zod";

import { UserRateLimit } from "../auth/user-rate-limit";
import { Authorize } from "../authz/access";
import { TrustedOriginGuard } from "../credentials/trusted-origin.guard";
import { PersonalErrorDto } from "../personal/personal.dto";
import { CatalogRefresher } from "./catalog-refresher";
import type { CatalogScheduler } from "./catalog-scheduler";
import { CATALOG_SCHEDULER } from "./tokens";

const sweepProgressSchema = z.object({
  source: z.string(),
  status: z.enum(["running", "waiting"]),
  pagesDone: z.number().int(),
  startedAt: z.iso.datetime(),
  lastProgressAt: z.iso.datetime(),
  resumeAt: z.iso.datetime(),
});

class CatalogNudgeDto extends createZodDto(
  z.object({
    queued: z.literal(true),
    /** Long sweeps already under way. A nudge does not start a second one for these; they go on at `resumeAt`. */
    sweeps: z.array(sweepProgressSchema),
  })
) {}

@ApiTags("catalog")
@Controller("catalog")
@ApiResponse({ status: 401, type: PersonalErrorDto, description: "unauthorized" })
export class CatalogController {
  constructor(
    @Inject(CATALOG_SCHEDULER) private readonly scheduler: CatalogScheduler,
    @Inject(CatalogRefresher) private readonly refresher: CatalogRefresher
  ) {}

  /** Every Account holds `catalog:refresh` through `member`; the limit and the one-waiting-job rule keep it from hammering a Source. */
  @Post("refresh")
  @Authorize("refresh", "catalog")
  @HttpCode(202)
  @UseGuards(TrustedOriginGuard)
  @UserRateLimit({ name: "catalog-refresh", max: 3, windowSeconds: 3600 })
  @ApiOperation({
    operationId: "refreshCatalog",
    summary: "Ask for the Tag catalog to be refreshed now instead of at the next daily run",
  })
  @ZodResponse({ status: 202, type: CatalogNudgeDto })
  async refresh() {
    await this.scheduler.nudge();

    return { queued: true as const, sweeps: await this.refresher.inProgress() };
  }
}
