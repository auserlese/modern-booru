import { useEffect } from "react";

import { ANONYMOUS_OWNER, applyTheme, localPreferencesStore } from "~/shared/storage";

import { meKey, writePreferencesState } from "../api/account-queries";
import { defaultPreferences, usePreferences } from "./use-preferences";
import { usePutPreferences } from "./use-account-mutations";
import { useAccount, useMe } from "./use-account";
import { useQueryClient } from "@tanstack/react-query";

/**
 * Mounted once at the root. It keeps the root element's theme class in step with the Preferences, mirrors the
 * Account's copy into the browser, and, the first time an Account logs in with nothing saved, adopts what the
 * visitor had set here (Safe mode stays on: only the explicit confirmation turns it off).
 */
export function usePreferencesSync(): void {
  const client = useQueryClient();
  const { mutateAsync: putPreferences } = usePutPreferences();
  const { account } = useAccount();
  const { preferences } = usePreferences();
  const accountId = account?.id;
  const state = useMe().data?.preferences;

  useEffect(() => {
    applyTheme(preferences.theme);
  }, [preferences.theme]);

  useEffect(() => {
    if (!accountId || !state) {
      return;
    }

    const local = localPreferencesStore.read();

    if (!state.initialized && local?.owner === ANONYMOUS_OWNER) {
      const adopted = { ...local.preferences, safeMode: true };

      if (JSON.stringify(adopted) !== JSON.stringify(defaultPreferences)) {
        writePreferencesState(client, () => ({ ...state, preferences: adopted, initialized: true }));
        putPreferences(adopted).catch(() => client.invalidateQueries({ queryKey: meKey }));
        localPreferencesStore.write({ owner: accountId, preferences: adopted });

        return;
      }
    }

    if (
      local?.owner !== accountId ||
      JSON.stringify(local.preferences) !== JSON.stringify(state.preferences)
    ) {
      localPreferencesStore.write({ owner: accountId, preferences: state.preferences });
    }
  }, [accountId, state, client, putPreferences]);
}
