import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { useAccount } from "~/entities/account";
import { historyKey } from "~/entities/history";
import { env } from "~/shared/config/env";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

import { applyHistoryStatus, parseEvent, refreshTaste } from "../model/events";

/** Events come as often as a page of an import lands; the taste is read at most once in this time. */
const TASTE_REFRESH_MS = inMilliseconds(800, TIME_UNIT.MILLISECOND);

/**
 * Keeps what a signed-in person sees in step with the API, over one stream of server-sent events: an import's
 * progress, and the tags their Favorites and Votes lean to. Renders nothing. A dropped stream reconnects by
 * itself; what was missed is read again when it does.
 */
export function LiveUpdates() {
  const { account } = useAccount();
  const client = useQueryClient();
  const accountId = account?.id;

  useEffect(() => {
    const stream = accountId
      ? new EventSource(`${env.API_BASE_URL}/events`, { withCredentials: true })
      : undefined;
    let pending: ReturnType<typeof setTimeout> | undefined;
    let opened = false;
    const scheduleTaste = () => {
      pending ??= setTimeout(() => {
        pending = undefined;
        refreshTaste(client);
      }, TASTE_REFRESH_MS);
    };

    stream?.addEventListener("ready", () => {
      // The first `ready` is the stream opening; a later one is a reconnect, after which events may have been missed.
      if (opened) {
        void client.invalidateQueries({ queryKey: historyKey });
        refreshTaste(client);
      }

      opened = true;
    });
    stream?.addEventListener("history", (message) => {
      const event = parseEvent(message.data);

      if (event?.type === "history") {
        applyHistoryStatus(client, event.status);
      }
    });
    stream?.addEventListener("taste", (message) => {
      if (parseEvent(message.data)?.type === "taste") {
        scheduleTaste();
      }
    });

    return () => {
      clearTimeout(pending);
      stream?.close();
    };
  }, [accountId, client]);

  return null;
}
