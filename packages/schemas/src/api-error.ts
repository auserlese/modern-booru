import { z } from "zod";

/** Every failure the API reports on purpose; the UI renders each one differently. */
export const apiErrorCodeSchema = z.enum([
  "upstream_rate_limited",
  "upstream_unavailable",
  "upstream_timeout",
  "tag_limit_exceeded",
  "invalid_query",
  "unsupported_query",
  "not_found",
  "invalid_cursor",
  "unknown_source",
  "credentials_required",
  "credentials_unsupported",
  "forbidden",
  "unauthorized",
  "adult_confirmation_required",
  "too_many_requests",
  "conflict",
  "limit_reached",
  "unsupported_capability",
  "saving_unavailable",
  "upstream_rejected",
  "reverse_search_unavailable",
  "step_up_required",
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z.object({
  code: apiErrorCodeSchema,
  message: z.string(),
  /** Set on `upstream_rate_limited` when the Source said how long to wait. */
  retryAfterSeconds: z.number().int().positive().optional(),
  /** On `invalid_query`, `unsupported_query` and `tag_limit_exceeded`: the Query terms at fault, as typed. */
  terms: z.array(z.string()).optional(),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

export const apiErrorStatus: Record<ApiErrorCode, number> = {
  upstream_rate_limited: 429,
  upstream_unavailable: 502,
  upstream_timeout: 504,
  tag_limit_exceeded: 422,
  invalid_query: 400,
  unsupported_query: 422,
  not_found: 404,
  invalid_cursor: 400,
  unknown_source: 404,
  credentials_required: 428,
  credentials_unsupported: 422,
  forbidden: 403,
  unauthorized: 401,
  adult_confirmation_required: 403,
  too_many_requests: 429,
  conflict: 409,
  limit_reached: 422,
  unsupported_capability: 422,
  saving_unavailable: 422,
  upstream_rejected: 422,
  reverse_search_unavailable: 422,
  step_up_required: 403,
};
