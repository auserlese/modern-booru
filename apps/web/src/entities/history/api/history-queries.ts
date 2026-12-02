import {
  zCancelHistoryImportResponse,
  zListHistoryResponse,
  zSetHistorySettingsResponse,
  zStartHistoryImportResponse,
} from "@unibooru/api-client";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import { useCapture } from "~/shared/analytics";
import { http, request, type HistoryStatus, type SourceId } from "~/shared/api";

export const historyKey = ["history"] as const;

/** Where each Source's history import stands. The API pushes every change (`features/live-updates`), so it is read once. */
export const historyQuery = queryOptions({
  queryKey: historyKey,
  queryFn: ({ signal }) => request(zListHistoryResponse, http.options({ signal }).get("/history")),
});

/** What an import changes: the For You taste, and Favorites once favorites arrive. */
function useRefreshAfter() {
  const client = useQueryClient();

  return async (status: HistoryStatus) => {
    client.setQueryData(historyKey, (current: { items: HistoryStatus[] } | undefined) =>
      current
        ? { items: current.items.map((item) => (item.source === status.source ? status : item)) }
        : current
    );
    await client.invalidateQueries({ queryKey: historyKey });
    await client.invalidateQueries({ queryKey: ["taste"] });
    await client.invalidateQueries({ queryKey: ["for-you"] });
    await client.invalidateQueries({ queryKey: ["collection-items"] });
    await client.invalidateQueries({ queryKey: ["post-actions"] });
  };
}

export function useStartHistory() {
  const capture = useCapture();
  const refresh = useRefreshAfter();

  return useMutation({
    mutationFn: (source: SourceId) =>
      request(zStartHistoryImportResponse, http.url(`/history/${source}`).post()),
    onSuccess: async (status, source) => {
      capture("history:import_start", { source_id: source });
      await refresh(status);
    },
  });
}

export function useCancelHistory() {
  const capture = useCapture();
  const refresh = useRefreshAfter();

  return useMutation({
    mutationFn: (source: SourceId) =>
      request(zCancelHistoryImportResponse, http.url(`/history/${source}`).delete()),
    onSuccess: async (status, source) => {
      capture("history:import_cancel", { source_id: source });
      await refresh(status);
    },
  });
}

export function useKeepSynced() {
  const refresh = useRefreshAfter();

  return useMutation({
    mutationFn: ({ source, keepSynced }: { source: SourceId; keepSynced: boolean }) =>
      request(
        zSetHistorySettingsResponse,
        http.url(`/history/${source}`).json({ keepSynced }).patch()
      ),
    onSuccess: refresh,
  });
}
