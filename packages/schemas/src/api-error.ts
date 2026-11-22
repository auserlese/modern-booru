import { z } from "zod";

/** Every failure the API reports on purpose; the UI renders each one differently. */
export const apiErrorCodeSchema = z.enum([
  "upstream_rate_limited",
  "upstream_unavailable",
  "upstream_timeout",
  "tag_limit_exceeded",
  "not_found",
  "invalid_cursor",
  "unknown_source",
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z.object({
  code: apiErrorCodeSchema,
  message: z.string(),
  /** Set on `upstream_rate_limited` when the Source said how long to wait. */
  retryAfterSeconds: z.number().int().positive().optional(),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

export const apiErrorStatus: Record<ApiErrorCode, number> = {
  upstream_rate_limited: 429,
  upstream_unavailable: 502,
  upstream_timeout: 504,
  tag_limit_exceeded: 422,
  not_found: 404,
  invalid_cursor: 400,
  unknown_source: 404,
};
