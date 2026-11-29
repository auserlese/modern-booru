import { zPreferencesDto } from "@unibooru/api-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";

import { ANONYMOUS_OWNER, localPreferencesStore } from "~/shared/storage";

import {
  disableSafeMode,
  forgetViewerData,
  preferencesKey,
  preferencesQuery,
  putPreferences,
} from "../api/account-queries";
import type { Preferences, PreferencesState } from "./types";
import { useAccount } from "./use-account";

export const defaultPreferences: Preferences = zPreferencesDto.parse({});

const SAVE_DELAY_MS = 400;

/** One pending save for the whole app: dragging a slider sends one request, with the last value. */
let pendingSave: { timer: ReturnType<typeof setTimeout> } | undefined;
/** The Blacklist mode changed since the last save: the API filters lists with it, so they must be fetched again. */
let modeChangedSinceSave = false;

export type PreferencesApi = {
  preferences: Preferences;
  /** True while the Account's own copy has not arrived and the browser's copy is shown. */
  isLoading: boolean;
  isAccount: boolean;
  /** The server forces Safe mode on for everyone; the switch cannot be turned off. */
  safeModeLocked: boolean;
  /** Safe mode can be turned on here; turning it off is `turnSafeModeOff`. */
  update: (patch: Partial<Preferences>) => void;
  /** Needs the explicit 18+ confirmation the caller already collected. */
  turnSafeModeOff: () => Promise<void>;
};

/**
 * Preferences as the UI sees them. Anonymous visitors use the copy in this browser, with Safe mode always on
 * (the API ignores anything else for them). A signed-in Account uses the server's copy, updated optimistically,
 * while the browser keeps a mirror so the next visit paints the right theme at once.
 */
export function usePreferences(): PreferencesApi {
  const client = useQueryClient();
  const { account } = useAccount();
  const local = useSyncExternalStore(
    localPreferencesStore.subscribe,
    localPreferencesStore.read,
    () => null
  );
  const server = useQuery({ ...preferencesQuery, enabled: account !== null });
  const mirror = local?.preferences ?? defaultPreferences;
  const preferences = account
    ? (server.data?.preferences ?? mirror)
    : { ...mirror, safeMode: true };
  const owner = account?.id ?? ANONYMOUS_OWNER;

  const accountId = account?.id;

  const update = useCallback(
    (patch: Partial<Preferences>) => {
      // Read at call time, so two quick changes (a slider, then a switch) build on each other.
      const current =
        client.getQueryData<PreferencesState>(preferencesKey)?.preferences ??
        localPreferencesStore.read()?.preferences ??
        defaultPreferences;
      const next = zPreferencesDto.parse({ ...current, ...patch });

      if (next.blacklistMode !== current.blacklistMode) {
        modeChangedSinceSave = true;
      }

      localPreferencesStore.write({ owner: accountId ?? ANONYMOUS_OWNER, preferences: next });

      if (!accountId) {
        return;
      }

      client.setQueryData<PreferencesState>(preferencesKey, (previous) => ({
        preferences: next,
        initialized: true,
        safeModeLocked: previous?.safeModeLocked ?? false,
      }));

      if (pendingSave) {
        clearTimeout(pendingSave.timer);
      }

      pendingSave = {
        timer: setTimeout(() => {
          pendingSave = undefined;
          putPreferences(next)
            .then(() => {
              if (modeChangedSinceSave) {
                modeChangedSinceSave = false;
                void client.invalidateQueries({ queryKey: ["posts"] });
                void client.invalidateQueries({ queryKey: ["post"] });
                void client.invalidateQueries({ queryKey: ["collection-items"] });
              }
            })
            .catch(() => client.invalidateQueries({ queryKey: preferencesKey }));
        }, SAVE_DELAY_MS),
      };
    },
    [accountId, client]
  );

  const turnSafeModeOff = useCallback(async () => {
    const saved = await disableSafeMode();

    client.setQueryData(preferencesKey, saved);
    localPreferencesStore.write({ owner, preferences: saved.preferences });
    forgetViewerData(client);
  }, [client, owner]);

  return {
    preferences,
    isLoading: account !== null && server.isPending,
    isAccount: account !== null,
    safeModeLocked: server.data?.safeModeLocked ?? false,
    update,
    turnSafeModeOff,
  };
}
