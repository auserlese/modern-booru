import type { zGetMeResponse, zGetPreferencesResponse } from "@nocturne/api-client";
import type { z } from "zod";

export type PreferencesState = z.infer<typeof zGetPreferencesResponse>;
export type Preferences = PreferencesState["preferences"];
export type Account = NonNullable<z.infer<typeof zGetMeResponse>["account"]>;
export type Theme = Preferences["theme"];
export type BlacklistMode = Preferences["blacklistMode"];
