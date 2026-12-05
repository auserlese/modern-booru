import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import {
  createFollowSchema,
  feedPageSchema,
  feedSummarySchema,
  followListSchema,
  followSchema,
  markSeenSchema,
} from "@unibooru/schemas";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { z } from "zod";

import { UserRateLimit } from "../auth/user-rate-limit";
import { CurrentViewer, type Viewer } from "../auth/viewer";
import { Authorize } from "../authz/access";
import { accountIdOf } from "../personal/account-id";
import { PersonalErrorDto, UuidParamsDto } from "../personal/personal.dto";
import { FeedService } from "./feed.service";
import { FollowsService } from "./follows.service";

class FollowDto extends createZodDto(followSchema) {}
class FollowListDto extends createZodDto(followListSchema) {}
class CreateFollowDto extends createZodDto(createFollowSchema) {}
class FeedPageDto extends createZodDto(feedPageSchema) {}
class FeedSummaryDto extends createZodDto(feedSummarySchema) {}
class MarkSeenDto extends createZodDto(markSeenSchema) {}
class FeedQueryDto extends createZodDto(
  z.object({
    cursor: z.string().max(300).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
) {}

const WRITE_LIMIT = { name: "personal-write", max: 240, windowSeconds: 60 };

@ApiTags("follows")
@Controller("follows")
@ApiResponse({ status: 401, type: PersonalErrorDto, description: "unauthorized" })
export class FollowsController {
  constructor(@Inject(FollowsService) private readonly follows: FollowsService) {}

  @Get()
  @Authorize("use", "personal-data")
  @ApiOperation({ operationId: "listFollows", summary: "The Account's Follows, with where each one's polling stands" })
  @ZodResponse({ status: 200, type: FollowListDto })
  list(@CurrentViewer() viewer: Viewer) {
    return this.follows.list(accountIdOf(viewer));
  }

  @Post()
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({ operationId: "createFollow", summary: "Follow a tag or a Query on one Source" })
  @ZodResponse({ status: 201, type: FollowDto })
  @ApiResponse({ status: 409, type: PersonalErrorDto, description: "conflict" })
  @ApiResponse({ status: 422, type: PersonalErrorDto, description: "limit_reached, unsupported_query or tag_limit_exceeded" })
  create(@CurrentViewer() viewer: Viewer, @Body() body: CreateFollowDto) {
    return this.follows.create(accountIdOf(viewer), body);
  }

  @Delete(":id")
  @HttpCode(204)
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({ operationId: "deleteFollow", summary: "Unfollow" })
  @ApiResponse({ status: 404, type: PersonalErrorDto, description: "not_found" })
  async remove(@CurrentViewer() viewer: Viewer, @Param() params: UuidParamsDto) {
    await this.follows.remove(accountIdOf(viewer), params.id);
  }
}

@ApiTags("follows")
@Controller("feed")
@ApiResponse({ status: 401, type: PersonalErrorDto, description: "unauthorized" })
export class FeedController {
  constructor(
    @Inject(FeedService) private readonly feed: FeedService,
    @Inject(FollowsService) private readonly follows: FollowsService
  ) {}

  @Get()
  @Authorize("use", "personal-data")
  @ApiOperation({ operationId: "getFeed", summary: "New Posts from everything the Account follows, newest first" })
  @ZodResponse({ status: 200, type: FeedPageDto })
  @ApiResponse({ status: 400, type: PersonalErrorDto, description: "invalid_cursor" })
  page(@CurrentViewer() viewer: Viewer, @Query() query: FeedQueryDto) {
    return this.feed.page(viewer, accountIdOf(viewer), { cursor: query.cursor ?? null, limit: query.limit });
  }

  @Get("summary")
  @Authorize("use", "personal-data")
  @ApiOperation({ operationId: "getFeedSummary", summary: "How many new Posts wait, for the nav badge" })
  @ZodResponse({ status: 200, type: FeedSummaryDto })
  async summary(@CurrentViewer() viewer: Viewer) {
    const id = accountIdOf(viewer);

    return this.feed.summary(viewer, id, (await this.follows.list(id)).items.length);
  }

  @Post("seen")
  @HttpCode(204)
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({ operationId: "markFeedSeen", summary: "Mark Posts of the feed as seen" })
  async seen(@CurrentViewer() viewer: Viewer, @Body() body: MarkSeenDto) {
    await this.feed.markSeen(accountIdOf(viewer), body.postIds);
  }

  @Post("seen-all")
  @HttpCode(204)
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({ operationId: "markFeedSeenAll", summary: "Mark everything in the feed as seen" })
  async seenAll(@CurrentViewer() viewer: Viewer) {
    await this.feed.markSeen(accountIdOf(viewer), "all");
  }
}
