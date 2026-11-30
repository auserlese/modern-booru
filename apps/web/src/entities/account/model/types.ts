import type { zGetMeResponse, zPutPreferencesResponse } from "@unibooru/api-client";
import type { z } from "zod";

export type PreferencesState = z.infer<typeof zPutPreferencesResponse>;
export type Preferences = PreferencesState["preferences"];
export type Me = z.infer<typeof zGetMeResponse>;
export type Account = NonNullable<z.infer<typeof zGetMeResponse>["account"]>;
export type Theme = Preferences["theme"];
export type BlacklistMode = Preferences["blacklistMode"];
