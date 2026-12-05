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
  Put,
  Query,
} from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { UserRateLimit } from "../auth/user-rate-limit";
import { CurrentViewer, type Viewer } from "../auth/viewer";
import { Authorize } from "../authz/access";
import { accountIdOf } from "./account-id";
import { CollectionsService } from "./collections.service";
import {
  CollectionBatchDto,
  CollectionBatchResultDto,
  CollectionDto,
  CollectionItemDto,
  CollectionItemPageDto,
  CollectionItemParamsDto,
  CollectionItemsQueryDto,
  CollectionListDto,
  CollectionParamsDto,
  CreateCollectionDto,
  MembershipDto,
  MembershipQueryDto,
  PersonalErrorDto,
  RenameCollectionDto,
} from "./personal.dto";

const WRITE_LIMIT = { name: "personal-write", max: 240, windowSeconds: 60 };

@ApiTags("collections")
@Controller("collections")
@ApiResponse({ status: 401, type: PersonalErrorDto, description: "unauthorized" })
export class CollectionsController {
  constructor(@Inject(CollectionsService) private readonly collections: CollectionsService) {}

  @Get()
  @Authorize("use", "personal-data")
  @ApiOperation({
    operationId: "listCollections",
    summary: "The Account's Collections, Favorites first (made on first use)",
  })
  @ZodResponse({ status: 200, type: CollectionListDto })
  list(@CurrentViewer() viewer: Viewer) {
    return this.collections.list(viewer, accountIdOf(viewer));
  }

  @Post()
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({ operationId: "createCollection", summary: "Create a Collection" })
  @ZodResponse({ status: 201, type: CollectionDto })
  @ApiResponse({ status: 409, type: PersonalErrorDto, description: "conflict" })
  @ApiResponse({ status: 422, type: PersonalErrorDto, description: "limit_reached" })
  create(@CurrentViewer() viewer: Viewer, @Body() body: CreateCollectionDto) {
    return this.collections.create(accountIdOf(viewer), body.name);
  }

  // Declared before `:id`, which would otherwise swallow "membership".
  @Get("membership")
  @Authorize("use", "personal-data")
  @ApiOperation({
    operationId: "getMembership",
    summary:
      "Which of the Account's Collections hold each of up to 100 Posts (comma separated ids)",
  })
  @ZodResponse({ status: 200, type: MembershipDto })
  membership(@CurrentViewer() viewer: Viewer, @Query() query: MembershipQueryDto) {
    return this.collections.membership(accountIdOf(viewer), query.postIds);
  }

  @Patch(":id")
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({ operationId: "renameCollection", summary: "Rename a Collection (not Favorites)" })
  @ZodResponse({ status: 200, type: CollectionDto })
  @ApiResponse({ status: 403, type: PersonalErrorDto, description: "forbidden" })
  @ApiResponse({ status: 404, type: PersonalErrorDto, description: "not_found" })
  @ApiResponse({ status: 409, type: PersonalErrorDto, description: "conflict" })
  rename(
    @CurrentViewer() viewer: Viewer,
    @Param() params: CollectionParamsDto,
    @Body() body: RenameCollectionDto
  ) {
    return this.collections.rename(accountIdOf(viewer), params.id, body.name);
  }

  @Delete(":id")
  @HttpCode(204)
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({
    operationId: "deleteCollection",
    summary: "Delete a Collection and its items (not Favorites)",
  })
  @ApiResponse({ status: 403, type: PersonalErrorDto, description: "forbidden" })
  @ApiResponse({ status: 404, type: PersonalErrorDto, description: "not_found" })
  async remove(@CurrentViewer() viewer: Viewer, @Param() params: CollectionParamsDto) {
    await this.collections.remove(accountIdOf(viewer), params.id);
  }

  @Get(":id/items")
  @Authorize("use", "personal-data")
  @ApiOperation({
    operationId: "listCollectionItems",
    summary:
      "A page of a Collection's items, newest first. Stale snapshots are refreshed; deleted Posts come back as `gone`.",
  })
  @ZodResponse({ status: 200, type: CollectionItemPageDto })
  @ApiResponse({ status: 400, type: PersonalErrorDto, description: "invalid_cursor" })
  @ApiResponse({ status: 404, type: PersonalErrorDto, description: "not_found" })
  items(
    @CurrentViewer() viewer: Viewer,
    @Param() params: CollectionParamsDto,
    @Query() query: CollectionItemsQueryDto
  ) {
    return this.collections.items(viewer, accountIdOf(viewer), params.id, query);
  }

  @Post(":id/items/batch")
  @HttpCode(200)
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({
    operationId: "batchCollectionItems",
    summary:
      "Remove, copy or move up to 100 Posts at once. Copies reuse the saved snapshot, so they spend no Source requests.",
  })
  @ZodResponse({ status: 200, type: CollectionBatchResultDto })
  @ApiResponse({ status: 404, type: PersonalErrorDto, description: "not_found" })
  @ApiResponse({ status: 409, type: PersonalErrorDto, description: "conflict" })
  batch(
    @CurrentViewer() viewer: Viewer,
    @Param() params: CollectionParamsDto,
    @Body() body: CollectionBatchDto
  ) {
    return this.collections.batch(viewer, accountIdOf(viewer), params.id, body);
  }

  @Put(":id/items/:postId")
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({
    operationId: "addCollectionItem",
    summary: "Add a Post, saving a snapshot of it. Adding a Post that is already there returns it.",
  })
  @ZodResponse({ status: 200, type: CollectionItemDto })
  @ApiResponse({ status: 404, type: PersonalErrorDto, description: "not_found" })
  @ApiResponse({ status: 502, type: PersonalErrorDto, description: "upstream_unavailable" })
  add(@CurrentViewer() viewer: Viewer, @Param() params: CollectionItemParamsDto) {
    return this.collections.add(viewer, accountIdOf(viewer), params.id, params.postId);
  }

  @Delete(":id/items/:postId")
  @HttpCode(204)
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({ operationId: "removeCollectionItem", summary: "Remove a Post from a Collection" })
  @ApiResponse({ status: 404, type: PersonalErrorDto, description: "not_found" })
  async removeItem(@CurrentViewer() viewer: Viewer, @Param() params: CollectionItemParamsDto) {
    await this.collections.removeItem(viewer, accountIdOf(viewer), params.id, params.postId);
  }
}
