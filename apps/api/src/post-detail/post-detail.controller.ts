import { Controller, Get, Inject, Param } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { postDetailSchema } from "@unibooru/schemas";
import { createZodDto, ZodResponse } from "nestjs-zod";

import { CurrentViewer, type Viewer } from "../auth/viewer";
import { PostParamsDto } from "../sources/sources.dto";
import { ApiSourceErrors, UPSTREAM_ERRORS } from "../sources/sources.controller";
import { PostDetailService } from "./post-detail.service";
import { Public } from "../authz/access";

class PostDetailDto extends createZodDto(postDetailSchema) {}

@ApiTags("posts")
@Public()
@Controller("posts")
export class PostDetailController {
  constructor(@Inject(PostDetailService) private readonly detail: PostDetailService) {}

  @Get(":id/detail")
  @ApiOperation({
    operationId: "getPostDetail",
    summary: "A Post with its notes, the Source's capabilities and the viewer's own state on it, in one answer",
  })
  @ZodResponse({ status: 200, type: PostDetailDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "not_found", "credentials_required", "forbidden")
  get(@Param() params: PostParamsDto, @CurrentViewer() viewer: Viewer) {
    return this.detail.get(params.id, viewer);
  }
}
