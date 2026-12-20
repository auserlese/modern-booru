import { uniq } from "es-toolkit";
import { applyDecorators, Controller, Get, Inject, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { type ApiErrorCode, apiErrorStatus } from "@unibooru/schemas";
import { ZodResponse } from "nestjs-zod";

import { UserRateLimit } from "../auth/user-rate-limit";
import { CurrentViewer, type Viewer } from "../auth/viewer";

import {
  ApiErrorDto,
  AutocompleteQueryDto,
  ListPoolsQueryDto,
  MoreFromArtistDto,
  NoteListDto,
  PoolDto,
  PoolPageDto,
  PoolParamsDto,
  PoolPostsDto,
  PoolPostsQueryDto,
  PostDto,
  PostParamsDto,
  RelatedQueryDto,
  ReverseSearchDto,
  ShowcaseDto,
  ShowcaseQueryDto,
  SimilarPostsDto,
  SourceListDto,
  TagCategoryDto,
  TagDto,
  TagListDto,
  TagParamsDto,
  TagQueryDto,
} from "./sources.dto";
import { ExtrasService } from "./extras.service";
import { SourcesService } from "./sources.service";
import { Public } from "../authz/access";

/** Documents each typed failure, so the generated client knows the status and body the UI will see. */
export function ApiSourceErrors(...codes: ApiErrorCode[]) {
  const statuses = uniq(codes.map((code) => apiErrorStatus[code]));

  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        type: ApiErrorDto,
        description: codes.filter((code) => apiErrorStatus[code] === status).join(", "),
      })
    )
  );
}

export const UPSTREAM_ERRORS: ApiErrorCode[] = [
  "upstream_rate_limited",
  "upstream_unavailable",
  "upstream_timeout",
];

/** A search costs the Source (and SauceNAO) a request each; a viewer gets a dozen a minute, the answer being cached for a day. */
const REVERSE_SEARCH_LIMIT = { name: "reverse-search", max: 12, windowSeconds: 60, by: "viewer" } as const;

@ApiTags("sources")
@Public()
@Controller("sources")
export class SourcesController {
  constructor(@Inject(SourcesService) private readonly sources: SourcesService) {}

  @Get()
  @ApiOperation({ operationId: "listSources", summary: "Sources, what each can do, and the key this visitor connected for each (never the key itself)" })
  @ZodResponse({ status: 200, type: SourceListDto })
  list(@CurrentViewer() viewer: Viewer) {
    return this.sources.listSources(viewer);
  }
}

/**
 * Routes under /posts/:id that sit beside the Post itself. Declared before PostsController so `:id/notes` and its
 * siblings are never read as a bare id.
 */
@ApiTags("posts")
@Public()
@Controller("posts")
export class PostExtrasController {
  constructor(@Inject(ExtrasService) private readonly extras: ExtrasService) {}

  @Get(":id/notes")
  @ApiOperation({
    operationId: "listNotes",
    summary: "Translation notes of a Post as boxes in percent of the original image",
  })
  @ZodResponse({ status: 200, type: NoteListDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "not_found", "unsupported_capability", "credentials_required", "forbidden")
  notes(@Param() params: PostParamsDto, @CurrentViewer() viewer: Viewer) {
    return this.extras.listNotes(params.id, viewer);
  }

  @Get(":id/similar")
  @ApiOperation({
    operationId: "listSimilarPosts",
    summary: "Posts sharing the rarest Tags of this one, most shared first",
  })
  @ZodResponse({ status: 200, type: SimilarPostsDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "not_found", "credentials_required", "forbidden")
  similar(@Param() params: PostParamsDto, @Query() query: RelatedQueryDto, @CurrentViewer() viewer: Viewer) {
    return this.extras.similar(params.id, query.limit, viewer);
  }

  @Get(":id/more-from-artist")
  @ApiOperation({ operationId: "listMoreFromArtist", summary: "Other Posts by the Post's artist" })
  @ZodResponse({ status: 200, type: MoreFromArtistDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "not_found", "credentials_required", "forbidden")
  moreFromArtist(@Param() params: PostParamsDto, @Query() query: RelatedQueryDto, @CurrentViewer() viewer: Viewer) {
    return this.extras.moreFromArtist(params.id, query.limit, viewer);
  }

  @Get(":id/reverse-search")
  @UserRateLimit(REVERSE_SEARCH_LIMIT)
  @ApiOperation({
    operationId: "reverseSearchPost",
    summary: "Where else this Post's image appears, by IQDB and SauceNAO where configured",
  })
  @ZodResponse({ status: 200, type: ReverseSearchDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "not_found", "reverse_search_unavailable", "upstream_rejected", "credentials_required", "forbidden", "too_many_requests")
  reverseSearch(@Param() params: PostParamsDto, @CurrentViewer() viewer: Viewer) {
    return this.extras.reverseSearch(params.id, viewer);
  }
}

@ApiTags("pools")
@Public()
@Controller("pools")
export class PoolsController {
  constructor(@Inject(ExtrasService) private readonly extras: ExtrasService) {}

  @Get()
  @ApiOperation({ operationId: "listPools", summary: "A page of Pools from one Source" })
  @ZodResponse({ status: 200, type: PoolPageDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "invalid_cursor", "unsupported_capability", "credentials_required", "forbidden")
  list(@Query() query: ListPoolsQueryDto, @CurrentViewer() viewer: Viewer) {
    return this.extras.listPools(
      query.source,
      { q: query.q, cursor: query.cursor ?? null, limit: query.limit },
      viewer
    );
  }

  @Get(":id")
  @ApiOperation({ operationId: "getPool", summary: "One Pool by composite id, such as danbooru:123" })
  @ZodResponse({ status: 200, type: PoolDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "not_found", "unsupported_capability", "credentials_required", "forbidden")
  get(@Param() params: PoolParamsDto, @CurrentViewer() viewer: Viewer) {
    return this.extras.getPool(params.id, viewer);
  }

  @Get(":id/posts")
  @ApiOperation({ operationId: "listPoolPosts", summary: "A page of a Pool's Posts in the Pool's own order" })
  @ZodResponse({ status: 200, type: PoolPostsDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "not_found", "invalid_cursor", "unsupported_capability", "credentials_required", "forbidden")
  posts(@Param() params: PoolParamsDto, @Query() query: PoolPostsQueryDto, @CurrentViewer() viewer: Viewer) {
    return this.extras.listPoolPosts(params.id, { cursor: query.cursor ?? null, limit: query.limit }, viewer);
  }
}

@ApiTags("posts")
@Public()
@Controller("posts")
export class PostsController {
  constructor(@Inject(SourcesService) private readonly sources: SourcesService) {}

  // Declared before `:id`, which would otherwise swallow "showcase".
  @Get("showcase")
  @ApiOperation({
    operationId: "getShowcase",
    summary: "Well liked general-rated images for the login art, the same for every visitor and kept for an hour",
  })
  @ZodResponse({ status: 200, type: ShowcaseDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS)
  showcase(@Query() query: ShowcaseQueryDto) {
    return this.sources.showcase(query.source);
  }

  @Get(":id")
  @ApiOperation({
    operationId: "getPost",
    summary: "One Post by composite id, such as danbooru:123",
  })
  @ZodResponse({ status: 200, type: PostDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "not_found", "credentials_required", "forbidden")
  get(@Param() params: PostParamsDto, @CurrentViewer() viewer: Viewer) {
    return this.sources.getPost(params.id, viewer);
  }
}

@ApiTags("tags")
@Public()
@Controller("tags")
export class TagsController {
  constructor(@Inject(SourcesService) private readonly sources: SourcesService) {}

  // Declared before `:name`, which would otherwise swallow "autocomplete".
  @Get("autocomplete")
  @ApiOperation({
    operationId: "autocompleteTags",
    summary: "Tags starting with, or matching, the typed text",
  })
  @ZodResponse({ status: 200, type: TagListDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "credentials_required", "forbidden")
  async autocomplete(@Query() query: AutocompleteQueryDto, @CurrentViewer() viewer: Viewer) {
    return {
      items: await this.sources.autocompleteTags(query.source, query.q, query.limit, viewer),
    };
  }

  /** Read from the Tag catalog only, never the Source, so a crawler's page view costs no upstream request. */
  @Get(":name/category")
  @ApiOperation({
    operationId: "getTagCategory",
    summary: "The category the Tag catalog gives a name, or null when it is not in it",
  })
  @ZodResponse({ status: 200, type: TagCategoryDto })
  async category(@Param() params: TagParamsDto, @Query() query: TagQueryDto) {
    const found = await this.sources.tagCategories(query.source, [params.name]);

    return { category: found[params.name] ?? null };
  }

  @Get(":name")
  @ApiOperation({ operationId: "getTag", summary: "One Tag with its category and Post count" })
  @ZodResponse({ status: 200, type: TagDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "not_found", "credentials_required", "forbidden")
  get(
    @Param() params: TagParamsDto,
    @Query() query: TagQueryDto,
    @CurrentViewer() viewer: Viewer
  ) {
    return this.sources.getTag(query.source, params.name, viewer);
  }
}
