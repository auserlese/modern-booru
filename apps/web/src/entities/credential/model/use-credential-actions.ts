import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { SourceId } from "@/shared/api";

import { connectCredential, disconnectCredential } from "../api/credential-queries";
import { forgetConnected, rememberConnected } from "./connected-here";

/** What a key changes: which Posts a Source answers with. Anything read with the old state is dropped. */
function useRefreshAfterChange() {
  const client = useQueryClient();

  return async () => {
    await client.invalidateQueries({ queryKey: ["credentials"] });
    await client.resetQueries({ queryKey: ["posts"] });
    client.removeQueries({ queryKey: ["post"] });
    client.removeQueries({ queryKey: ["tag"] });
  };
}

export function useConnectCredential() {
  const refresh = useRefreshAfterChange();

  return useMutation({
    mutationFn: ({ source, user, key }: { source: SourceId; user: string; key: string }) =>
      connectCredential(source, { user, key }),
    onSuccess: async (_status, { source }) => {
      rememberConnected(source);
      await refresh();
    },
  });
}

export function useDisconnectCredential() {
  const refresh = useRefreshAfterChange();

  return useMutation({
    mutationFn: (source: SourceId) => disconnectCredential(source),
    onSuccess: async (_none, source) => {
      forgetConnected(source);
      await refresh();
    },
  });
}
