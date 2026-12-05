import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { UserRateLimit } from "../auth/user-rate-limit";
import { CurrentViewer, type Viewer } from "../auth/viewer";
import { Authorize } from "../authz/access";
import { accountIdOf } from "./account-id";
import {
  CreateSavedSearchDto,
  PersonalErrorDto,
  RenameSavedSearchDto,
  SavedSearchDto,
  SavedSearchListDto,
  SavedSearchQueryDto,
  UuidParamsDto,
} from "./personal.dto";
import { SavedSearchesService } from "./saved-searches.service";

const WRITE_LIMIT = { name: "personal-write", max: 240, windowSeconds: 60 };

@ApiTags("saved-searches")
@Controller("saved-searches")
@ApiResponse({ status: 401, type: PersonalErrorDto, description: "unauthorized" })
export class SavedSearchesController {
  constructor(@Inject(SavedSearchesService) private readonly searches: SavedSearchesService) {}

  @Get()
  @Authorize("use", "personal-data")
  @ApiOperation({ operationId: "listSavedSearches", summary: "The Account's saved searches, optionally for one Source" })
  @ZodResponse({ status: 200, type: SavedSearchListDto })
  list(@CurrentViewer() viewer: Viewer, @Query() query: SavedSearchQueryDto) {
    return this.searches.list(accountIdOf(viewer), query.source);
  }

  @Post()
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({ operationId: "createSavedSearch", summary: "Save a Query for one Source under a name" })
  @ZodResponse({ status: 201, type: SavedSearchDto })
  @ApiResponse({ status: 409, type: PersonalErrorDto, description: "conflict" })
  @ApiResponse({ status: 422, type: PersonalErrorDto, description: "limit_reached" })
  create(@CurrentViewer() viewer: Viewer, @Body() body: CreateSavedSearchDto) {
    return this.searches.create(accountIdOf(viewer), body);
  }

  @Patch(":id")
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({ operationId: "renameSavedSearch", summary: "Rename a saved search" })
  @ZodResponse({ status: 200, type: SavedSearchDto })
  @ApiResponse({ status: 404, type: PersonalErrorDto, description: "not_found" })
  @ApiResponse({ status: 409, type: PersonalErrorDto, description: "conflict" })
  rename(
    @CurrentViewer() viewer: Viewer,
    @Param() params: UuidParamsDto,
    @Body() body: RenameSavedSearchDto
  ) {
    return this.searches.rename(accountIdOf(viewer), params.id, body.name);
  }

  @Delete(":id")
  @HttpCode(204)
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({ operationId: "deleteSavedSearch", summary: "Delete a saved search" })
  @ApiResponse({ status: 404, type: PersonalErrorDto, description: "not_found" })
  async remove(@CurrentViewer() viewer: Viewer, @Param() params: UuidParamsDto) {
    await this.searches.remove(accountIdOf(viewer), params.id);
  }
}
