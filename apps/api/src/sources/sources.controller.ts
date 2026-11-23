import { applyDecorators, Controller, Get, Inject, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { type ApiErrorCode, apiErrorStatus } from "@nocturne/schemas";
import { ZodResponse } from "nestjs-zod";

import { CurrentViewer, type Viewer } from "../auth/viewer";

import {
  ApiErrorDto,
  AutocompleteQueryDto,
  ListPostsQueryDto,
  PostDto,
  PostPageDto,
  PostParamsDto,
  SourceListDto,
  TagDto,
  TagListDto,
  TagParamsDto,
  TagQueryDto,
} from "./sources.dto";
import { SourcesService } from "./sources.service";

/** Documents each typed failure, so the generated client knows the status and body the UI will see. */
function ApiSourceErrors(...codes: ApiErrorCode[]) {
  const statuses = [...new Set(codes.map((code) => apiErrorStatus[code]))];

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

const UPSTREAM_ERRORS: ApiErrorCode[] = [
  "upstream_rate_limited",
  "upstream_unavailable",
  "upstream_timeout",
];

@ApiTags("sources")
@Controller("sources")
export class SourcesController {
  constructor(@Inject(SourcesService) private readonly sources: SourcesService) {}

  @Get()
  @ApiOperation({ operationId: "listSources", summary: "Sources and what each can do" })
  @ZodResponse({ status: 200, type: SourceListDto })
  list() {
    return this.sources.listSources();
  }
}

@ApiTags("posts")
@Controller("posts")
export class PostsController {
  constructor(@Inject(SourcesService) private readonly sources: SourcesService) {}

  @Get()
  @ApiOperation({ operationId: "listPosts", summary: "A page of Posts from one Source" })
  @ZodResponse({ status: 200, type: PostPageDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "tag_limit_exceeded", "invalid_cursor", "credentials_required", "forbidden")
  list(@Query() query: ListPostsQueryDto, @CurrentViewer() viewer: Viewer) {
    return this.sources.listPosts(
      {
        source: query.source,
        q: query.q,
        raw: query.raw,
        cursor: query.cursor ?? null,
        limit: query.limit,
      },
      viewer
    );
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
