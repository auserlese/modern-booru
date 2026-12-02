import { zImportLocalDataResponse } from "@unibooru/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";

import { useAccount } from "~/entities/account";
import { collectionsKey, membershipKey } from "~/entities/collection";
import { blacklistKey } from "~/entities/blacklist";
import { useCapture } from "~/shared/analytics";
import { http, request } from "~/shared/api";
import { m } from "~/shared/i18n";
import { importDecisions, localBlacklist, localFavorites } from "~/shared/storage";
import { Button } from "~/shared/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/shared/ui/primitives/dialog";

const BATCH = 50;

type Phase = "asking" | "working" | "done" | "failed";

/**
 * Offered once per Account on the first login from a browser that kept favorites or Blacklist entries.
 * Nothing is sent without the explicit confirm; declining or finishing marks the answer, so it asks once.
 */
export function ImportLocalDialog() {
  const { account } = useAccount();
  const capture = useCapture();
  const client = useQueryClient();
  const favorites = useSyncExternalStore(
    localFavorites.subscribe,
    localFavorites.read,
    () => localFavorites.empty
  );
  const blacklist = useSyncExternalStore(
    localBlacklist.subscribe,
    localBlacklist.read,
    () => localBlacklist.empty
  );
  const [phase, setPhase] = useState<Phase>("asking");
  const [summary, setSummary] = useState({ added: 0, total: 0, skipped: 0 });
  const [dismissed, setDismissed] = useState(false);
  const total = favorites.length + blacklist.length;
  const open =
    account !== null &&
    !dismissed &&
    (phase !== "asking" || (total > 0 && !importDecisions.has(account.id)));

  if (!account) {
    return null;
  }

  const close = () => {
    importDecisions.mark(account.id);
    setDismissed(true);
  };

  const run = async () => {
    setPhase("working");
    let added = 0;
    let skipped = 0;

    try {
      const entries = blacklist.map((entry) => ({ term: entry.term, source: entry.source }));

      for (let at = 0; at < Math.max(favorites.length, 1); at += BATCH) {
        // eslint-disable-next-line no-await-in-loop -- batches go one after another, within the API rate limit
        const result = await request(
          zImportLocalDataResponse,
          http
            .url("/import/local")
            .json({
              favorites: favorites.slice(at, at + BATCH),
              blacklist: at === 0 ? entries : [],
            })
            .post()
        );

        added += result.favoritesAdded + result.blacklistAdded;
        skipped += result.favoritesSkipped + result.blacklistSkipped;
      }

      localFavorites.clear();
      localBlacklist.clear();
      importDecisions.mark(account.id);
      setSummary({ added, total, skipped });
      capture("collection:local_import_submit", { item_count: added });
      setPhase("done");
      void client.invalidateQueries({ queryKey: collectionsKey });
      void client.invalidateQueries({ queryKey: blacklistKey });
      void client.invalidateQueries({ queryKey: membershipKey });
    } catch {
      setPhase("failed");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && phase !== "working") {
          close();
        }
      }}
    >
      <DialogContent
        className="flex flex-col gap-4 p-5"
        data-testid="import-dialog"
      >
        <DialogTitle className="text-base font-medium">{m.import_title()}</DialogTitle>
        {phase === "asking" ? (
          <>
            <DialogDescription className="text-muted-foreground">
              {m.import_body({
                favorites: favorites.length,
                blacklist: blacklist.length,
                name: account.username,
              })}
            </DialogDescription>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={close}
              >
                {m.import_skip()}
              </Button>
              <Button onClick={() => void run()}>{m.import_confirm()}</Button>
            </div>
          </>
        ) : null}
        {phase === "working" ? (
          <DialogDescription role="status">{m.import_working()}</DialogDescription>
        ) : null}
        {phase === "done" ? (
          <>
            <DialogDescription role="status">
              {m.import_done({ added: summary.added, total: summary.total })}
              {summary.skipped > 0 ? ` ${m.import_skipped({ skipped: summary.skipped })}` : ""}
            </DialogDescription>
            <div className="flex justify-end">
              <Button onClick={close}>{m.import_close()}</Button>
            </div>
          </>
        ) : null}
        {phase === "failed" ? (
          <>
            <DialogDescription role="alert">{m.import_failed()}</DialogDescription>
            <div className="flex justify-end">
              <Button onClick={close}>{m.import_close()}</Button>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
