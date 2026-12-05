import { Controller, HttpCode, Inject, Param, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { storyboardSchema } from "@unibooru/schemas";
import { createZodDto, ZodResponse } from "nestjs-zod";

import { CurrentViewer, type Viewer } from "../auth/viewer";
import { PostParamsDto } from "../sources/sources.dto";
import { ApiSourceErrors, UPSTREAM_ERRORS } from "../sources/sources.controller";
import { StoryboardService } from "./storyboard.service";
import { Public } from "../authz/access";

// A union cannot be extended into a named class, so the returned class is named by hand: OpenAPI names the schema after it.
const StoryboardDto = createZodDto(storyboardSchema);

Object.defineProperty(StoryboardDto, "name", { value: "StoryboardDto" });

@ApiTags("posts")
@Public()
@Controller("posts")
export class StoryboardController {
  constructor(@Inject(StoryboardService) private readonly storyboards: StoryboardService) {}

  @Post(":id/storyboard")
  @HttpCode(200)
  @ApiOperation({
    operationId: "ensureStoryboard",
    summary:
      "A video Post's seek bar storyboard, starting its build when none exists; ask again while pending",
  })
  @ZodResponse({ status: 200, type: StoryboardDto })
  @ApiSourceErrors(...UPSTREAM_ERRORS, "not_found", "credentials_required", "forbidden")
  ensure(@Param() params: PostParamsDto, @CurrentViewer() viewer: Viewer) {
    return this.storyboards.ensure(params.id, viewer);
  }
}
