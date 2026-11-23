import { zPreferencesDto } from "@nocturne/api-client";
import { z } from "zod";

import { createJsonStore } from "./json-store";

export const LOCAL_PREFERENCES_KEY = "nocturne:preferences";

/**
 * Preferences kept in this browser. Anonymous visitors live on them; a logged-in Account keeps a copy so the
 * theme applies before the first paint on the next visit. `owner` says whose copy it is: "anonymous", or an
 * Account id once the server has taken over.
 */
export const localPreferencesSchema = z.object({
  owner: z.string(),
  preferences: zPreferencesDto,
});
export type LocalPreferences = z.infer<typeof localPreferencesSchema>;

export const ANONYMOUS_OWNER = "anonymous";

export const localPreferencesStore = createJsonStore(LOCAL_PREFERENCES_KEY, localPreferencesSchema);
