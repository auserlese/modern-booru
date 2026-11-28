import {
  zDisableSafeModeResponse,
  zGetMeResponse,
  zGetPreferencesResponse,
  zPutPreferencesResponse,
} from "@nocturne/api-client";
import { queryOptions, type QueryClient } from "@tanstack/react-query";

import { http, request } from "~/shared/api";

import type { Preferences, PreferencesState } from "../model/types";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

export const meKey = ["me"] as const;
export const preferencesKey = ["preferences"] as const;

/** Who the session cookie belongs to, or `{ account: null }`. Never an error for an anonymous visitor. */
export const meQuery = queryOptions({
  queryKey: meKey,
  queryFn: ({ signal }) => request(zGetMeResponse, http.options({ signal }).get("/me")),
  staleTime: inMilliseconds(5, TIME_UNIT.MINUTE),
});

export const preferencesQuery = queryOptions({
  queryKey: preferencesKey,
  queryFn: ({ signal }) =>
    request(zGetPreferencesResponse, http.options({ signal }).get("/preferences")),
  staleTime: Infinity,
});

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
