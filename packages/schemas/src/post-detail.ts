import { z } from "zod";

import { postActionsSchema } from "./actions";
import { noteListSchema } from "./extras";
import { postSchema } from "./post";
import { capabilitySchema } from "./source";

/** The viewer's own state on one Post. */
export const postMineSchema = z.object({
  actions: postActionsSchema,
  /** Ids of the Account's Collections that hold the Post. */
  collectionIds: z.array(z.string()),
});
export type PostMine = z.infer<typeof postMineSchema>;

/** Everything the detail view needs to draw a Post, in one answer. Slow Source calls (similar, comments) stay separate. */
export const postDetailSchema = z.object({
  post: postSchema,
  /** What the Post's Source can do, so the view knows which controls to offer before any other request answers. */
  capabilities: z.array(capabilitySchema),
  /** Null when the Source has no notes or could not be asked; the view then shows none. */
  notes: noteListSchema.nullable(),
  /** Null for a visitor with no Account, who has nothing kept here. */
  mine: postMineSchema.nullable(),
});
export type PostDetail = z.infer<typeof postDetailSchema>;
