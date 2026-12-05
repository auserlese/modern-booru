import { Body, Controller, HttpCode, Inject, Post, Put } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { Authorize } from "../authz/access";
import { CurrentViewer, type Viewer } from "../auth/viewer";
import { UserRateLimit } from "../auth/user-rate-limit";
import {
  AccountErrorDto,
  ConfirmAdultDto,
  PreferencesDto,
  PreferencesStateDto,
} from "./preferences.dto";
import { PreferencesService } from "./preferences.service";

const SAVE_LIMIT = { name: "preferences", max: 60, windowSeconds: 60 };

@ApiTags("preferences")
@Controller("preferences")
@ApiResponse({ status: 401, type: AccountErrorDto, description: "unauthorized" })
export class PreferencesController {
  constructor(@Inject(PreferencesService) private readonly preferences: PreferencesService) {}

  @Put()
  @Authorize("use", "personal-data")
  @UserRateLimit(SAVE_LIMIT)
  @ApiOperation({
    operationId: "putPreferences",
    summary: "Replace the Account's Preferences. Safe mode can be turned on here, never off.",
  })
  @ZodResponse({ status: 200, type: PreferencesStateDto })
  @ApiResponse({ status: 403, type: AccountErrorDto, description: "adult_confirmation_required" })
  @ApiResponse({ status: 429, type: AccountErrorDto, description: "too_many_requests" })
  put(@CurrentViewer() viewer: Viewer, @Body() body: PreferencesDto) {
    return this.preferences.save(accountId(viewer), body);
  }

  @Post("safe-mode/disable")
  @HttpCode(200)
  @Authorize("use", "personal-data")
  @UserRateLimit(SAVE_LIMIT)
  @ApiOperation({
    operationId: "disableSafeMode",
    summary: "Turn Safe mode off, after the Account explicitly confirms it is 18 or older",
  })
  @ZodResponse({ status: 200, type: PreferencesStateDto })
  @ApiResponse({
    status: 403,
    type: AccountErrorDto,
    description: "adult_confirmation_required, or forbidden when the server locks Safe mode on",
  })
  disableSafeMode(@CurrentViewer() viewer: Viewer, @Body() _body: ConfirmAdultDto) {
    return this.preferences.disableSafeMode(accountId(viewer));
  }
}

function accountId(viewer: Viewer): string {
  if (!viewer.account) {
    throw new Error("Authorize guarantees an Account.");
  }

  return viewer.account.id;
}
