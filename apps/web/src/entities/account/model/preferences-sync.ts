import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { ANONYMOUS_OWNER, applyTheme, localPreferencesStore } from "~/shared/storage";

import { preferencesKey, preferencesQuery, putPreferences } from "../api/account-queries";
import { defaultPreferences, usePreferences } from "./use-preferences";
import { useAccount } from "./use-account";
import { useQueryClient } from "@tanstack/react-query";

/**
 * Mounted once at the root. It keeps the root element's theme class in step with the Preferences, mirrors the
 * Account's copy into the browser, and, the first time an Account logs in with nothing saved, adopts what the
 * visitor had set here (Safe mode stays on: only the explicit confirmation turns it off).
 */
export function usePreferencesSync(): void {
  const client = useQueryClient();
  const { account } = useAccount();
  const { preferences } = usePreferences();
  const server = useQuery({ ...preferencesQuery, enabled: account !== null });
  const accountId = account?.id;
  const state = server.data;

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
        client.setQueryData(preferencesKey, { ...state, preferences: adopted, initialized: true });
        putPreferences(adopted).catch(() => client.invalidateQueries({ queryKey: preferencesKey }));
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
  }, [accountId, state, client]);
}
