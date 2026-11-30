import { zHistoryEventDto, zTasteEventDto } from "@unibooru/api-client";
import type { QueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { historyKey } from "~/entities/history";
import { forYouKey, tasteKey } from "~/entities/taste";
import type { HistoryStatus } from "~/shared/api";

/** What the API pushes (`GET /events`), parsed where it crosses into the app. */
export const accountEventSchema = z.discriminatedUnion("type", [zHistoryEventDto, zTasteEventDto]);
export type AccountEvent = z.infer<typeof accountEventSchema>;

/** The text of a message that came off the stream, as an event, or null when it is not one we know. */
export function parseEvent(raw: unknown): AccountEvent | null {
  if (typeof raw !== "string") {
    return null;
  }

  try {
    const parsed = accountEventSchema.safeParse(JSON.parse(raw));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** An import's new state replaces what the page has, with no request. When the page has nothing yet, it reads. */
export function applyHistoryStatus(client: QueryClient, status: HistoryStatus): void {
  const current = client.getQueryData<{ items: HistoryStatus[] }>(historyKey);

  if (!current) {
    void client.invalidateQueries({ queryKey: historyKey });
    return;
  }

  client.setQueryData(historyKey, {
    items: current.items.map((item) => (item.source === status.source ? status : item)),
  });
}

/**
 * Favorites and Votes changed, so every taste on a page is read again. A For You feed that is still cold (too few
 * liked Posts) is read again too, since it may be ready now. One that is showing Posts is left alone: it would
 * reshuffle under the person's eyes.
 */
export function refreshTaste(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: tasteKey });

  for (const [key, data] of client.getQueriesData<{ pages: { ready: boolean }[] }>({
    queryKey: forYouKey,
  })) {
    if (data?.pages[0]?.ready === false) {
      void client.invalidateQueries({ queryKey: key, exact: true });
    }
  }
}
