import { z } from "zod";

import { apiErrorCodeSchema } from "./api-error";
import { sourceIdSchema } from "./source";

/** What an import reads of an Account's own history on a Source, in this order. */
export const historyKindSchema = z.enum(["favorites", "upVotes", "downVotes"]);
export type HistoryKind = z.infer<typeof historyKindSchema>;

/**
 * Where a stored import stands. `running`: reading, paced to stay under the Source's rate limit. `waiting`: the
 * Source asked us to slow down, or was down, and the import resumes at `resumeAt`. `done`: a pass finished.
 * `failed`: something a retry cannot cure, such as a missing key.
 */
export const historyImportStateSchema = z.enum(["running", "waiting", "done", "failed"]);
export type HistoryImportState = z.infer<typeof historyImportStateSchema>;

export const historyStatusSchema = z.object({
  source: sourceIdSchema,
  /** `idle`: never imported, or the import was cancelled. */
  state: z.union([historyImportStateSchema, z.literal("idle")]),
  /** What the Source lets us read back; empty when it shares no history (Gelbooru, Safebooru). */
  kinds: z.array(historyKindSchema),
  /** The kind the running pass is reading, as an index into `kinds`. */
  kindIndex: z.number().int().nonnegative(),
  /** Ratings read so far in the running pass. */
  read: z.number().int().nonnegative(),
  /** Ratings the last finished pass read, null before the first one finishes. */
  total: z.number().int().nonnegative().nullable(),
  resumeAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
  keepSynced: z.boolean(),
  error: apiErrorCodeSchema.nullable(),
});
export type HistoryStatus = z.infer<typeof historyStatusSchema>;

export const historyListSchema = z.object({ items: z.array(historyStatusSchema) });
export type HistoryList = z.infer<typeof historyListSchema>;

export const historySettingsSchema = z.object({ keepSynced: z.boolean() });
