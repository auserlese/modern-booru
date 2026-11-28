import { Controller, Get, Inject, Query } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { forYouPageSchema, sourceIdSchema, tasteProfileSchema } from "@nocturne/schemas";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { z } from "zod";

import { UserRateLimit } from "../auth/user-rate-limit";
import { CurrentViewer, RequireSession, type Viewer } from "../auth/viewer";
import { accountIdOf } from "../personal/account-id";
import { PersonalErrorDto } from "../personal/personal.dto";
import { TasteService } from "./taste.service";

class ForYouPageDto extends createZodDto(forYouPageSchema) {}
class TasteProfileDto extends createZodDto(tasteProfileSchema) {}
class TasteQueryDto extends createZodDto(z.object({ source: sourceIdSchema.default("danbooru") })) {}
class ForYouQueryDto extends createZodDto(
  z.object({
    cursor: z.string().max(20).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    /** Same seed, same searches and pool; a new one asks the Sources something new. */
    source: sourceIdSchema.default("danbooru"),
    seed: z.string().regex(/^[\w-]{1,40}$/).default("default"),
  })
) {}

/** A page may ask up to 10 searches of the Source, so this is tighter than a plain read. */
const READ_LIMIT = { name: "for-you", max: 30, windowSeconds: 60 };

@ApiTags("taste")
@Controller()
@ApiResponse({ status: 401, type: PersonalErrorDto, description: "unauthorized" })
export class TasteController {
  constructor(@Inject(TasteService) private readonly taste: TasteService) {}

  @Get("for-you")
  @RequireSession()
  @UserRateLimit(READ_LIMIT)
  @ApiOperation({
    operationId: "getForYou",
    summary: "Posts ranked by the Account's taste, learned from its Favorites and Votes, from every Source",
  })
  @ZodResponse({ status: 200, type: ForYouPageDto })
  forYou(@CurrentViewer() viewer: Viewer, @Query() query: ForYouQueryDto) {
    return this.taste.page(viewer, accountIdOf(viewer), {
      cursor: query.cursor ?? null,
      limit: query.limit,
      seed: query.seed,
      source: query.source,
    });
  }

  @Get("taste")
  @RequireSession()
  @UserRateLimit(READ_LIMIT)
  @ApiOperation({
    operationId: "getTaste",
    summary: "The tags the Account's Favorites and Votes lean to and away from",
  })
  @ZodResponse({ status: 200, type: TasteProfileDto })
  profile(@CurrentViewer() viewer: Viewer, @Query() query: TasteQueryDto) {
    return this.taste.profile(viewer, accountIdOf(viewer), query.source);
  }
}
