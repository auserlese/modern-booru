import {
  zDisableSafeModeResponse,
  zGetMeResponse,
  zPutPreferencesResponse,
} from "@unibooru/api-client";
import { queryOptions, type QueryClient } from "@tanstack/react-query";

import { http, request } from "~/shared/api";

import type { Me, Preferences, PreferencesState } from "../model/types";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

export const meKey = ["me"] as const;

/** Who the session cookie belongs to and the Preferences kept for them; both null for a visitor. Never an error for an anonymous visitor. */
export const meQuery = queryOptions({
  queryKey: meKey,
  queryFn: ({ signal }) => request(zGetMeResponse, http.options({ signal }).get("/me")),
  staleTime: inMilliseconds(5, TIME_UNIT.MINUTE),
});

/** The Account's Preferences as the last answer of `/me` holds them, or null for a visitor or before it arrives. */
export const readPreferencesState = (client: QueryClient): PreferencesState | null =>
  client.getQueryData<Me>(meKey)?.preferences ?? null;

/** Puts the Account's Preferences in the cached answer of `/me`, where every reader finds them. */
export function writePreferencesState(
  client: QueryClient,
  next: (previous: PreferencesState | null) => PreferencesState
): void {
  client.setQueryData<Me>(meKey, (me) => (me?.account ? { ...me, preferences: next(me.preferences) } : me));
}

export const putPreferences = (preferences: Preferences): Promise<PreferencesState> =>
  request(zPutPreferencesResponse, http.url("/preferences").json(preferences).put());

export const disableSafeMode = (): Promise<PreferencesState> =>
  request(
    zDisableSafeModeResponse,
    http.url("/preferences/safe-mode/disable").json({ confirmAdult: true }).post()
  );

/** What the API returns depends on who asks (Safe mode), so a change of Account or of Safe mode drops it. */
export function forgetViewerData(client: QueryClient): void {
  client.removeQueries({ queryKey: ["posts"] });
  client.removeQueries({ queryKey: ["post"] });
  client.removeQueries({ queryKey: ["follows"] });
  client.removeQueries({ queryKey: ["feed"] });
}
