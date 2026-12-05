import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { historyListSchema, historySettingsSchema, historyStatusSchema, sourceIdSchema } from "@unibooru/schemas";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { z } from "zod";

import { UserRateLimit } from "../auth/user-rate-limit";
import { CurrentViewer, type Viewer } from "../auth/viewer";
import { Authorize } from "../authz/access";
import { TrustedOriginGuard } from "../credentials/trusted-origin.guard";
import { accountIdOf } from "../personal/account-id";
import { PersonalErrorDto } from "../personal/personal.dto";
import { HistoryImporter } from "./history-importer";
import type { HistoryScheduler } from "./history-scheduler";
import { HISTORY_SCHEDULER } from "./tokens";

class HistoryListDto extends createZodDto(historyListSchema) {}
class HistoryStatusDto extends createZodDto(historyStatusSchema) {}
class HistorySettingsDto extends createZodDto(historySettingsSchema) {}
class SourceParamsDto extends createZodDto(z.object({ source: sourceIdSchema })) {}

const WRITE_LIMIT = { name: "history-write", max: 20, windowSeconds: 60 };

@ApiTags("history")
@Controller("history")
@ApiResponse({ status: 401, type: PersonalErrorDto, description: "unauthorized" })
export class HistoryController {
  constructor(
    @Inject(HistoryImporter) private readonly importer: HistoryImporter,
    @Inject(HISTORY_SCHEDULER) private readonly scheduler: HistoryScheduler
  ) {}

  @Get()
  @Authorize("use", "personal-data")
  @ApiOperation({ operationId: "listHistory", summary: "Where the import of the Account's own history stands, per Source" })
  @ZodResponse({ status: 200, type: HistoryListDto })
  async list(@CurrentViewer() viewer: Viewer) {
    return { items: await this.importer.statuses(accountIdOf(viewer)) };
  }

  @Post(":source")
  @Authorize("use", "personal-data")
  @HttpCode(200)
  @UseGuards(TrustedOriginGuard)
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({
    operationId: "startHistoryImport",
    summary: "Import the Account's Favorites and Votes from a Source with its saved key. Starting a running import changes nothing.",
  })
  @ZodResponse({ status: 200, type: HistoryStatusDto })
  @ApiResponse({ status: 428, type: PersonalErrorDto, description: "credentials_required" })
  async start(@CurrentViewer() viewer: Viewer, @Param() { source }: SourceParamsDto) {
    const status = await this.importer.start(accountIdOf(viewer), source);

    await this.scheduler.nudge();

    return status;
  }

  @Delete(":source")
  @Authorize("use", "personal-data")
  @UseGuards(TrustedOriginGuard)
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({
    operationId: "cancelHistoryImport",
    summary: "Stop the import and remove what it brought in. The key and what was done here stay.",
  })
  @ZodResponse({ status: 200, type: HistoryStatusDto })
  cancel(@CurrentViewer() viewer: Viewer, @Param() { source }: SourceParamsDto) {
    return this.importer.cancel(accountIdOf(viewer), source);
  }

  @Patch(":source")
  @Authorize("use", "personal-data")
  @UseGuards(TrustedOriginGuard)
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({ operationId: "setHistorySettings", summary: "Whether the import keeps reading the Source every few hours" })
  @ZodResponse({ status: 200, type: HistoryStatusDto })
  settings(@CurrentViewer() viewer: Viewer, @Param() { source }: SourceParamsDto, @Body() { keepSynced }: HistorySettingsDto) {
    return this.importer.setKeepSynced(accountIdOf(viewer), source, keepSynced);
  }
}
