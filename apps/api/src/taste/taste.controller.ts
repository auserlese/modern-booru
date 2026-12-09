import { Body, Controller, Get, HttpCode, Inject, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import {
  forYouPageSchema,
  forYouSeenBodySchema,
  sourceIdSchema,
  tastePostsSchema,
  tasteProfileSchema,
} from "@unibooru/schemas";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { z } from "zod";

import { UserRateLimit } from "../auth/user-rate-limit";
import { CurrentViewer, type Viewer } from "../auth/viewer";
import { Authorize } from "../authz/access";
import { accountIdOf } from "../personal/account-id";
import { PersonalErrorDto } from "../personal/personal.dto";
import { PostCards } from "../post-list/post-cards.service";
import { TasteService } from "./taste.service";

class ForYouPageDto extends createZodDto(forYouPageSchema) {}
class ForYouSeenDto extends createZodDto(forYouSeenBodySchema) {}
class TasteProfileDto extends createZodDto(tasteProfileSchema) {}
class TastePostsDto extends createZodDto(tastePostsSchema) {}
class TastePostsQueryDto extends createZodDto(
  z.object({
    source: sourceIdSchema.default("danbooru"),
    /** One tag, or two joined by a comma for a combination. */
    tags: z.string().regex(/^[^,\s]{1,200}(,[^,\s]{1,200})?$/),
    limit: z.coerce.number().int().min(1).max(24).default(12),
  })
) {}
class TasteQueryDto extends createZodDto(
  z.object({ source: sourceIdSchema.default("danbooru") })
) {}
class ForYouQueryDto extends createZodDto(
  z.object({
    cursor: z.string().max(20).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    /** Same seed, same searches and pool; a new one asks the Sources something new. */
    source: sourceIdSchema.default("danbooru"),
    seed: z
      .string()
      .regex(/^[\w-]{1,40}$/)
      .default("default"),
  })
) {}

/** A page may ask up to 10 searches of the Source, so this is tighter than a plain read. */
const READ_LIMIT = { name: "for-you", max: 30, windowSeconds: 60 };

/** The page reports at most every few seconds, so this leaves room for several tabs. */
const SEEN_LIMIT = { name: "for-you-seen", max: 60, windowSeconds: 60 };

@ApiTags("taste")
@Controller()
@ApiResponse({ status: 401, type: PersonalErrorDto, description: "unauthorized" })
export class TasteController {
  constructor(
    @Inject(TasteService) private readonly taste: TasteService,
    @Inject(PostCards) private readonly cards: PostCards
  ) {}

  @Get("for-you")
  @Authorize("use", "personal-data")
  @UserRateLimit(READ_LIMIT)
  @ApiOperation({
    operationId: "getForYou",
    summary:
      "Posts ranked by the Account's taste, learned from its Favorites and Votes on that Source",
  })
  @ZodResponse({ status: 200, type: ForYouPageDto })
  async forYou(@CurrentViewer() viewer: Viewer, @Query() query: ForYouQueryDto) {
    const { items, ...page } = await this.taste.page(viewer, accountIdOf(viewer), {
      cursor: query.cursor ?? null,
      limit: query.limit,
      seed: query.seed,
      source: query.source,
    });

    return { ...page, ...(await this.cards.page(items, viewer)) };
  }

  @Post("for-you/seen")
  @HttpCode(204)
  @Authorize("use", "personal-data")
  @UserRateLimit(SEEN_LIMIT)
  @ApiOperation({
    operationId: "markForYouSeen",
    summary:
      "Report which served For You Posts the Account actually looked at; ids never served are ignored",
  })
  async seen(@CurrentViewer() viewer: Viewer, @Body() body: ForYouSeenDto) {
    await this.taste.markSeen(accountIdOf(viewer), body.source, body.postIds);
  }

  @Get("taste")
  @Authorize("use", "personal-data")
  @UserRateLimit(READ_LIMIT)
  @ApiOperation({
    operationId: "getTaste",
    summary: "The tags the Account's Favorites and Votes on a Source lean to and away from",
  })
  @ZodResponse({ status: 200, type: TasteProfileDto })
  async profile(@CurrentViewer() viewer: Viewer, @Query() query: TasteQueryDto) {
    const { shelf, ...profile } = await this.taste.profile(
      viewer,
      accountIdOf(viewer),
      query.source
    );

    return { ...profile, shelf: (await this.cards.page(shelf, viewer)).items };
  }

  @Get("taste/posts")
  @Authorize("use", "personal-data")
  @UserRateLimit(READ_LIMIT)
  @ApiOperation({
    operationId: "getTastePosts",
    summary: "The Posts the Account liked on a Source that carry every one of some tags",
  })
  @ZodResponse({ status: 200, type: TastePostsDto })
  async likedPosts(@CurrentViewer() viewer: Viewer, @Query() query: TastePostsQueryDto) {
    const { posts, total } = await this.taste.likedPosts(
      viewer,
      accountIdOf(viewer),
      query.source,
      query.tags.split(","),
      query.limit
    );

    return { items: (await this.cards.page(posts, viewer)).items, total };
  }
}
