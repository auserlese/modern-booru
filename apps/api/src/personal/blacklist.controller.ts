import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { UserRateLimit } from "../auth/user-rate-limit";
import { CurrentViewer, type Viewer } from "../auth/viewer";
import { Authorize } from "../authz/access";
import { accountIdOf } from "./account-id";
import { BlacklistService } from "./blacklist.service";
import {
  BlacklistDto,
  BlacklistEntryDto,
  CreateBlacklistEntryDto,
  PersonalErrorDto,
  UuidParamsDto,
} from "./personal.dto";

const WRITE_LIMIT = { name: "personal-write", max: 240, windowSeconds: 60 };

@ApiTags("blacklist")
@Controller("blacklist")
@ApiResponse({ status: 401, type: PersonalErrorDto, description: "unauthorized" })
export class BlacklistController {
  constructor(@Inject(BlacklistService) private readonly blacklist: BlacklistService) {}

  @Get()
  @Authorize("use", "personal-data")
  @ApiOperation({ operationId: "listBlacklist", summary: "The Account's Blacklist entries" })
  @ZodResponse({ status: 200, type: BlacklistDto })
  list(@CurrentViewer() viewer: Viewer) {
    return this.blacklist.list(accountIdOf(viewer));
  }

  @Post()
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({
    operationId: "addBlacklistEntry",
    summary: "Add an entry for one Source, or for all (source null). Adding an existing entry returns it.",
  })
  @ZodResponse({ status: 201, type: BlacklistEntryDto })
  @ApiResponse({ status: 400, type: PersonalErrorDto, description: "invalid_query" })
  @ApiResponse({ status: 422, type: PersonalErrorDto, description: "limit_reached" })
  add(@CurrentViewer() viewer: Viewer, @Body() body: CreateBlacklistEntryDto) {
    return this.blacklist.add(accountIdOf(viewer), body);
  }

  @Delete(":id")
  @HttpCode(204)
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({ operationId: "removeBlacklistEntry", summary: "Remove one entry" })
  @ApiResponse({ status: 404, type: PersonalErrorDto, description: "not_found" })
  async remove(@CurrentViewer() viewer: Viewer, @Param() params: UuidParamsDto) {
    await this.blacklist.remove(accountIdOf(viewer), params.id);
  }
}
