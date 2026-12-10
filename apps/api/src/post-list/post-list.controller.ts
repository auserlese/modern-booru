import { Controller, Get, Inject, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { parsePostId, postNeighborsSchema } from "@unibooru/schemas";
import { createZodDto, ZodResponse } from "nestjs-zod";

import { CurrentViewer, type Viewer } from "../auth/viewer";
import { SourceError } from "../sources/errors";
import { ListPostsQueryDto, PostNeighborsQueryDto, PostPageDto, PostParamsDto } from "../sources/sources.dto";
import { ApiSourceErrors, UPSTREAM_ERRORS } from "../sources/sources.controller";
import { PostListService } from "./post-list.service";
import { PostNeighborsService } from "./post-neighbors.service";
import { Public } from "../authz/access";

class PostNeighborsDto extends createZodDto(postNeighborsSchema) {}

@ApiTags("posts")
@Public()
@Controller("posts")
export class PostListController {
  constructor(
    @Inject(PostListService) private readonly list: PostListService,
    @Inject(PostNeighborsService) private readonly neighbors: PostNeighborsService
  ) {}

  @Get()
  @ApiOperation({
    operationId: "listPosts",
    summary: "A page of Posts from one Source, as a grid draws them, with the viewer's own heart and Vote on each",
  })
  @ZodResponse({ status: 200, type: PostPageDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "tag_limit_exceeded", "invalid_cursor", "credentials_required", "forbidden")
  get(@Query() query: ListPostsQueryDto, @CurrentViewer() viewer: Viewer) {
    return this.list.list(
      { source: query.source, q: query.q, raw: query.raw, cursor: query.cursor ?? null, limit: query.limit },
      viewer
    );
  }

  @Get(":id/neighbors")
  @ApiOperation({
    operationId: "getPostNeighbors",
    summary: "The Posts before and after one Post in a search of its Source, as the viewer sees that search",
  })
  @ZodResponse({ status: 200, type: PostNeighborsDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "not_found", "tag_limit_exceeded", "credentials_required", "forbidden")
  getNeighbors(@Param() params: PostParamsDto, @Query() query: PostNeighborsQueryDto, @CurrentViewer() viewer: Viewer) {
    const parsed = parsePostId(params.id);

    if (!parsed) {
      throw new SourceError("not_found", "No such post.");
    }

    return this.neighbors.around({ source: parsed.source, q: query.q, raw: query.raw }, params.id, viewer);
  }
}
