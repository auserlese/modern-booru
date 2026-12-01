import { z } from "zod";

import { renditionSchema } from "./post";

/**
 * The seek bar preview of a video Post: one image of evenly spaced frames, laid out row by row, `columns` to a row.
 * The frame for second `t` is tile `min(count - 1, floor(t / interval))`.
 */
export const storyboardReadySchema = z.object({
  status: z.literal("ready"),
  /** The whole image, served by imagor. Its size is `columns * tile.width` by `ceil(count / columns) * tile.height`. */
  sprite: renditionSchema,
  tile: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }),
  columns: z.number().int().positive(),
  count: z.number().int().positive(),
  /** Seconds between two tiles. */
  interval: z.number().positive(),
});
export type StoryboardReady = z.infer<typeof storyboardReadySchema>;

/**
 * Asking for a storyboard starts building it when nobody has, so the same call answers every time: `pending` while
 * it builds (ask again in a few seconds), `ready` once it exists, `unavailable` when this deployment cannot make one
 * (no storage configured, not a video, too large, or the build failed). The player keeps its live preview for the last.
 */
export const storyboardSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("pending") }),
  z.object({ status: z.literal("unavailable") }),
  storyboardReadySchema,
]);
export type Storyboard = z.infer<typeof storyboardSchema>;
