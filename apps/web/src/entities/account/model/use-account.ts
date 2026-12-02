import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useCapture } from "~/shared/analytics";

import { useLogIn, useLogOut } from "./use-account-mutations";
import { forgetViewerData, meKey, meQuery } from "../api/account-queries";
import type { Account } from "./types";

/** The answer of `/me`: the Account and its Preferences. */
export const useMe = () => useQuery(meQuery);

/** The signed-in Account, or null. `isPending` is true only until the first answer. */
export function useAccount(): { account: Account | null; isPending: boolean } {
  const me = useMe();

  return { account: me.data?.account ?? null, isPending: me.isPending };
}

/** Actions that change who the session belongs to. Each one refreshes everything the viewer shapes. */
export function useAuthActions() {
  const client = useQueryClient();
  const capture = useCapture();
  const logInMutation = useLogIn();
  const logOutMutation = useLogOut();

  const refresh = async () => {
    forgetViewerData(client);
    await client.invalidateQueries({ queryKey: meKey });
    await client.fetchQuery({ ...meQuery, staleTime: 0 });
  };

  return {
    logIn: async (identifier: string, password: string, rememberMe: boolean) => {
      await logInMutation.mutateAsync({ identifier, password, rememberMe });
      capture("auth:session_start", {
        login_method: identifier.includes("@") ? "email" : "username",
        is_remembered: rememberMe,
      });
      await refresh();
    },
    logOut: async () => {
      await logOutMutation.mutateAsync();
      await refresh();
    },
    /** After the emailed link signed the person in on the API side. */
    refresh,
  };
}
