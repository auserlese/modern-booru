import { z } from "zod";

import { postIdSchema } from "./post-id";
import { apiErrorCodeSchema } from "./api-error";

/**
 * Where a local Favorite or Vote stands with its Source (ADR 0008).
 * `synced`: the Source has it. `pending`: a job will push it. `failed`: pushes ran out of attempts or the Source refused.
 * `unsupported`: the Source has no write path we use. `needs_credentials`: the Account has no usable Credential for it.
 */
export const syncStateSchema = z.enum(["synced", "pending", "failed", "unsupported", "needs_credentials"]);
export type SyncState = z.infer<typeof syncStateSchema>;

export const syncSchema = z.object({
  state: syncStateSchema,
  /** Why it is not synced: an API error code for `failed`, `unsupported_capability` for `unsupported`, `credentials_required` for `needs_credentials`. Null when synced or pending. */
  reason: apiErrorCodeSchema.nullable(),
});
export type Sync = z.infer<typeof syncSchema>;

export const voteValueSchema = z.union([z.literal(-1), z.literal(0), z.literal(1)]);
export type VoteValue = z.infer<typeof voteValueSchema>;

export const actionKindSchema = z.enum(["favorite", "vote"]);

/** Where a Favorite or Vote came from: made here, or read from the Source's own history by an import. */
export const actionOriginSchema = z.enum(["local", "import"]);
export type ActionOrigin = z.infer<typeof actionOriginSchema>;
export type ActionKind = z.infer<typeof actionKindSchema>;

/** The viewer's own Favorite and Vote on one Post, with their sync state. */
export const postActionsSchema = z.object({
  favorite: z.object({ on: z.boolean(), sync: syncSchema }).nullable(),
  vote: z.object({ value: voteValueSchema, sync: syncSchema }).nullable(),
});
export type PostActions = z.infer<typeof postActionsSchema>;

export const POST_ACTIONS_MAX_POSTS = 100;

/** Posts the viewer acted on, keyed by composite id. Posts never acted on are absent. */
export const postActionsMapSchema = z.object({ actions: z.record(z.string(), postActionsSchema) });
export type PostActionsMap = z.infer<typeof postActionsMapSchema>;

/** Why a down Vote: "taste" says it is not what the Account likes, "quality" says the Post is badly made. Only "taste" teaches the For You feed. */
export const voteReasonSchema = z.enum(["taste", "quality"]);
export type VoteReason = z.infer<typeof voteReasonSchema>;

export const setVoteSchema = z.object({ value: voteValueSchema, reason: voteReasonSchema.optional() });

export const retrySchema = z.object({ postId: postIdSchema, retried: z.number().int().nonnegative() });
export type RetryResult = z.infer<typeof retrySchema>;

export const COMMENT_BODY_MAX = 2000;

/** A comment on a Post, as a Source shows it. No avatar: Sources do not give one. */
export const commentSchema = z.object({
  id: z.string(),
  /** The commenter's display name, or null when the Source does not say. */
  author: z.string().nullable(),
  score: z.number().int().nullable(),
  /** Null when the Source gives no usable time. */
  createdAt: z.iso.datetime().nullable(),
  body: z.string(),
});
export type Comment = z.infer<typeof commentSchema>;

export const commentListSchema = z.object({ items: z.array(commentSchema) });
export type CommentList = z.infer<typeof commentListSchema>;

export const createCommentSchema = z.object({ body: z.string().trim().min(1).max(COMMENT_BODY_MAX) });
