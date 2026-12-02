import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";

import { useAccount } from "~/entities/account";
import {
  blacklistKey,
  blacklistQuery,
  useAddBlacklistEntry,
  useRemoveBlacklistEntry,
} from "~/entities/blacklist";
import { useCapture } from "~/shared/analytics";
import type { BlacklistEntry, SourceId } from "~/shared/api";
import { type LocalBlacklistEntry, localBlacklist } from "~/shared/storage";

export type BlacklistRow = {
  /** The server's id, or `source:term` for a visitor's local entry. */
  key: string;
  term: string;
  source: SourceId | null;
};

export type BlacklistApi = {
  isAccount: boolean;
  isPending: boolean;
  rows: readonly BlacklistRow[];
  add: (term: string, source: SourceId | null) => Promise<void>;
  remove: (row: BlacklistRow) => Promise<void>;
};

const localKey = (entry: LocalBlacklistEntry) => `${entry.source ?? "*"}:${entry.term}`;

/** What the Blacklist change touches: every list the backend filters with it. */
function useRefreshViewerLists() {
  const client = useQueryClient();

  return useCallback(() => {
    void client.invalidateQueries({ queryKey: ["posts"] });
    void client.invalidateQueries({ queryKey: ["post"] });
    void client.invalidateQueries({ queryKey: ["collection-items"] });
  }, [client]);
}

/**
 * The Blacklist editor's data. An Account's entries live on the server, which also applies them;
 * a visitor's live in this browser and are applied by the grid.
 */
export function useBlacklist(): BlacklistApi {
  const client = useQueryClient();
  const { account } = useAccount();
  const addEntry = useAddBlacklistEntry();
  const removeEntry = useRemoveBlacklistEntry();
  const refreshLists = useRefreshViewerLists();
  const capture = useCapture();
  const server = useQuery({ ...blacklistQuery, enabled: account !== null });
  const local = useSyncExternalStore(
    localBlacklist.subscribe,
    localBlacklist.read,
    () => localBlacklist.empty
  );

  const add = useCallback(
    async (term: string, source: SourceId | null) => {
      if (!account) {
        localBlacklist.add({ term: term.trim().toLowerCase(), source });
        capture("blacklist:tag_add", { is_global: source === null });

        return;
      }

      const created = await addEntry.mutateAsync({ term, source });

      client.setQueryData<{ items: BlacklistEntry[] }>(blacklistKey, (old) => ({
        items: [...(old?.items ?? []).filter((entry) => entry.id !== created.id), created],
      }));
      capture("blacklist:tag_add", { is_global: source === null });
      refreshLists();
    },
    [account, addEntry, capture, client, refreshLists]
  );

  const remove = useCallback(
    async (row: BlacklistRow) => {
      if (!account) {
        localBlacklist.remove({ term: row.term, source: row.source });
        capture("blacklist:tag_remove", { is_global: row.source === null });

        return;
      }

      client.setQueryData<{ items: BlacklistEntry[] }>(blacklistKey, (old) => ({
        items: (old?.items ?? []).filter((entry) => entry.id !== row.key),
      }));

      try {
        await removeEntry.mutateAsync(row.key);
        capture("blacklist:tag_remove", { is_global: row.source === null });
      } finally {
        void client.invalidateQueries({ queryKey: blacklistKey });
        refreshLists();
      }
    },
    [account, capture, client, refreshLists, removeEntry]
  );

  const rows: BlacklistRow[] = account
    ? (server.data?.items ?? []).map((entry) => ({
        key: entry.id,
        term: entry.term,
        source: entry.source,
      }))
    : local.map((entry) => ({ key: localKey(entry), term: entry.term, source: entry.source }));

  return {
    isAccount: account !== null,
    isPending: account !== null && server.isPending,
    rows,
    add,
    remove,
  };
}
