import { Controller, Get, Inject, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { CurrentViewer, type Viewer } from "../auth/viewer";
import { ListPostsQueryDto, PostPageDto } from "../sources/sources.dto";
import { ApiSourceErrors, UPSTREAM_ERRORS } from "../sources/sources.controller";
import { PostListService } from "./post-list.service";
import { Public } from "../authz/access";

@ApiTags("posts")
@Public()
@Controller("posts")
export class PostListController {
  constructor(@Inject(PostListService) private readonly list: PostListService) {}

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
}
