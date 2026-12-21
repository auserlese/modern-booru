import { zPreferencesDto } from "@unibooru/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { useCapture } from "~/shared/analytics";
import { m } from "~/shared/i18n";
import { ANONYMOUS_OWNER, localPreferencesStore } from "~/shared/storage";

import {
  forgetViewerData,
  meKey,
  readPreferencesState,
  writePreferencesState,
} from "../api/account-queries";
import type { Preferences } from "./types";
import { useDisableSafeMode, usePutPreferences } from "./use-account-mutations";
import { useAccount, useMe } from "./use-account";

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
  /**
   * The server locks Safe mode on for this viewer, visitor or Account, so no login unlocks anything. This is when the
   * UI explains the lock and points to self-hosting. A visitor on a server without the lock is still safe, but may
   * log in and turn it off: `isAccount` false and this false.
   */
  safeModeEnforced: boolean;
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
  const { mutateAsync: putPreferences } = usePutPreferences();
  const { mutateAsync: disableSafeMode } = useDisableSafeMode();
  const capture = useCapture();
  const { account } = useAccount();
  const local = useSyncExternalStore(
    localPreferencesStore.subscribe,
    localPreferencesStore.read,
    () => null
  );
  const me = useMe();
  const server = me.data?.preferences ?? null;
  const mirror = local?.preferences ?? defaultPreferences;
  const preferences = account ? (server?.preferences ?? mirror) : { ...mirror, safeMode: true };
  const owner = account?.id ?? ANONYMOUS_OWNER;

  const accountId = account?.id;

  const update = useCallback(
    (patch: Partial<Preferences>) => {
      // Read at call time, so two quick changes (a slider, then a switch) build on each other.
      const current =
        readPreferencesState(client)?.preferences ??
        localPreferencesStore.read()?.preferences ??
        defaultPreferences;
      const next = zPreferencesDto.parse({ ...current, ...patch });

      if (next.theme !== current.theme) {
        capture("settings:theme_update", { theme: next.theme });
      }

      if (next.safeMode !== current.safeMode) {
        capture("settings:safe_mode_update", { is_enabled: next.safeMode });
      }

      if (next.blacklistMode !== current.blacklistMode) {
        modeChangedSinceSave = true;
      }

      localPreferencesStore.write({ owner: accountId ?? ANONYMOUS_OWNER, preferences: next });

      if (!accountId) {
        return;
      }

      writePreferencesState(client, (previous) => ({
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
            .catch(() => {
              toast.error(m.settings_save_error());

              return client.invalidateQueries({ queryKey: meKey });
            });
        }, SAVE_DELAY_MS),
      };
    },
    [accountId, capture, client, putPreferences]
  );

  const turnSafeModeOff = useCallback(async () => {
    const saved = await disableSafeMode();

    capture("settings:safe_mode_update", { is_enabled: false });

    writePreferencesState(client, () => saved);
    localPreferencesStore.write({ owner, preferences: saved.preferences });
    forgetViewerData(client);
  }, [capture, client, disableSafeMode, owner]);

  return {
    preferences,
    isLoading: account !== null && server === null,
    isAccount: account !== null,
    safeModeLocked: server?.safeModeLocked ?? false,
    safeModeEnforced: me.data?.safeModeLocked ?? server?.safeModeLocked ?? false,
    update,
    turnSafeModeOff,
  };
}
