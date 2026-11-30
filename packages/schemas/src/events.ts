import { z } from "zod";

import { historyStatusSchema } from "./history";

/**
 * What the API pushes to an Account's open pages (`GET /events`). A page that gets one reads nothing more for it
 * when it can help: `history` carries the whole status, so no request follows. `taste` says only that the
 * Account's Favorites and Votes changed, because what they mean depends on the Source the page shows.
 */
export const historyEventSchema = z.object({ type: z.literal("history"), status: historyStatusSchema });
export const tasteEventSchema = z.object({ type: z.literal("taste") });
export const accountEventSchema = z.discriminatedUnion("type", [historyEventSchema, tasteEventSchema]);
export type AccountEvent = z.infer<typeof accountEventSchema>;
