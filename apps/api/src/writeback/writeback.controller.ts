import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import {
  POST_ACTIONS_MAX_POSTS,
  apiErrorSchema,
  commentListSchema,
  createCommentSchema,
  postActionsMapSchema,
  postIdSchema,
  retrySchema,
  setVoteSchema,
  syncSchema,
} from "@unibooru/schemas";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { z } from "zod";

import { UserRateLimit } from "../auth/user-rate-limit";
import { CurrentViewer, type Viewer } from "../auth/viewer";
import { Authorize, Public } from "../authz/access";
import { TrustedOriginGuard } from "../credentials/trusted-origin.guard";
import { accountIdOf } from "../personal/account-id";
import { ActionsService } from "./actions.service";
import { CommentsService } from "./comments.service";

class ErrorDto extends createZodDto(apiErrorSchema) {}
class PostActionsMapDto extends createZodDto(postActionsMapSchema) {}
class SyncDto extends createZodDto(syncSchema) {}
class RetryDto extends createZodDto(retrySchema) {}
class SetVoteDto extends createZodDto(setVoteSchema) {}
class CommentListDto extends createZodDto(commentListSchema) {}
class CreateCommentDto extends createZodDto(createCommentSchema) {}
class PostIdParamsDto extends createZodDto(z.object({ id: z.string().min(1).max(100) })) {}
class ActionsQueryDto extends createZodDto(
  z.object({
    postIds: z
      .string()
      .max(POST_ACTIONS_MAX_POSTS * 40)
      .transform((value) => value.split(",").filter(Boolean))
      .pipe(z.array(z.string().min(1).max(100)).max(POST_ACTIONS_MAX_POSTS)),
  })
) {}

const WRITE_LIMIT = { name: "writeback", max: 240, windowSeconds: 60 };
const COMMENT_LIMIT = { name: "comment", max: 20, windowSeconds: 60 };

@ApiTags("actions")
@Controller()
@ApiResponse({ status: 401, type: ErrorDto, description: "unauthorized" })
export class WritebackController {
  constructor(
    @Inject(ActionsService) private readonly actions: ActionsService,
    @Inject(CommentsService) private readonly comments: CommentsService
  ) {}

  @Get("post-actions")
  @Public()
  @ApiOperation({
    operationId: "getPostActions",
    summary: "The Account's Favorite and Vote, with their sync state, for up to 100 Posts (comma separated ids)",
  })
  @ZodResponse({ status: 200, type: PostActionsMapDto })
  list(@CurrentViewer() viewer: Viewer, @Query() query: ActionsQueryDto) {
    // Without an Account nothing is kept here: there is no Favorite or Vote to show.
    if (!viewer.account) {
      return { actions: {} };
    }

    return this.actions.forPosts(accountIdOf(viewer), query.postIds);
  }

  @Put("posts/:id/vote")
  @Public()
  @UseGuards(TrustedOriginGuard)
  @UserRateLimit({ ...WRITE_LIMIT, by: "viewer" })
  @ApiOperation({
    operationId: "setVote",
    summary: "Vote up (1), down (-1) or clear (0). An Account keeps it here and a job pushes it; a visitor with only a key for the Source writes straight to it.",
  })
  @ZodResponse({ status: 200, type: SyncDto })
  @ApiResponse({ status: 428, type: ErrorDto, description: "credentials_required" })
  vote(@CurrentViewer() viewer: Viewer, @Param() { id }: PostIdParamsDto, @Body() { value, reason }: SetVoteDto) {
    return viewer.account
      ? this.actions.record(viewer, accountIdOf(viewer), id, "vote", value, value === -1 ? (reason ?? "taste") : null)
      : this.actions.passThrough(viewer, id, "vote", value);
  }

  @Post("posts/:id/sync/retry")
  @HttpCode(200)
  @Authorize("use", "personal-data")
  @UserRateLimit(WRITE_LIMIT)
  @ApiOperation({
    operationId: "retrySync",
    summary: "Push again whatever of this Post's Favorite and Vote is not synced",
  })
  @ZodResponse({ status: 200, type: RetryDto })
  @ApiResponse({ status: 404, type: ErrorDto, description: "not_found" })
  async retry(@CurrentViewer() viewer: Viewer, @Param() { id }: PostIdParamsDto) {
    const retried = await this.actions.retry(viewer, accountIdOf(viewer), id);

    return { postId: postIdSchema.parse(id), retried };
  }

  @Get("posts/:id/comments")
  @Public()
  @ApiOperation({ operationId: "listComments", summary: "A Post's comments as its Source shows them, oldest first" })
  @ZodResponse({ status: 200, type: CommentListDto })
  @ApiResponse({ status: 422, type: ErrorDto, description: "unsupported_capability" })
  @ApiResponse({ status: 404, type: ErrorDto, description: "not_found" })
  async listComments(@CurrentViewer() viewer: Viewer, @Param() { id }: PostIdParamsDto) {
    return { items: await this.comments.list(id, viewer) };
  }

  @Post("posts/:id/comments")
  @Public()
  @HttpCode(204)
  @UseGuards(TrustedOriginGuard)
  @UserRateLimit(COMMENT_LIMIT)
  @ApiOperation({
    operationId: "createComment",
    summary: "Post a comment straight to the Source with the visitor's own key. Not saved here.",
  })
  @ApiResponse({ status: 422, type: ErrorDto, description: "unsupported_capability, upstream_rejected" })
  @ApiResponse({ status: 428, type: ErrorDto, description: "credentials_required" })
  async createComment(
    @CurrentViewer() viewer: Viewer,
    @Param() { id }: PostIdParamsDto,
    @Body() { body }: CreateCommentDto
  ) {
    await this.comments.post(id, body, viewer);
  }
}
