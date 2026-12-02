import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useCapture } from "~/shared/analytics";
import type { SourceId } from "~/shared/api";

import { connectCredential, disconnectCredential } from "../api/credential-queries";
import { forgetConnected, rememberConnected } from "./connected-here";

/** What a key changes: which Posts a Source answers with. Anything read with the old state is dropped. */
function useRefreshAfterChange() {
  const client = useQueryClient();

  return async () => {
    await client.invalidateQueries({ queryKey: ["sources"] });
    // Forgetting a saved key removes what its history import brought in, so what read from it is read again.
    await client.invalidateQueries({ queryKey: ["history"] });
    await client.invalidateQueries({ queryKey: ["taste"] });
    await client.invalidateQueries({ queryKey: ["for-you"] });
    // A key added may release what waited for it, and one forgotten may strand what was pending.
    await client.invalidateQueries({ queryKey: ["post-actions"] });
    await client.invalidateQueries({ queryKey: ["collection-items"] });
    await client.resetQueries({ queryKey: ["posts"] });
    client.removeQueries({ queryKey: ["post"] });
    client.removeQueries({ queryKey: ["tag"] });
  };
}

export function useConnectCredential() {
  const capture = useCapture();
  const refresh = useRefreshAfterChange();

  return useMutation({
    mutationFn: ({
      source,
      user,
      key,
      save,
    }: {
      source: SourceId;
      user: string;
      key: string;
      save: boolean;
    }) => connectCredential(source, { user, key, save }),
    onSuccess: async (_status, { source }) => {
      rememberConnected(source);
      capture("source:credential_connect", { source_id: source });
      await refresh();
    },
  });
}

export function useDisconnectCredential() {
  const capture = useCapture();
  const refresh = useRefreshAfterChange();

  return useMutation({
    mutationFn: (source: SourceId) => disconnectCredential(source),
    onSuccess: async (_none, source) => {
      forgetConnected(source);
      capture("source:credential_disconnect", { source_id: source });
      await refresh();
    },
  });
}
