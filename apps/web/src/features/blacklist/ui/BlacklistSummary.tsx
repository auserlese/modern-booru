import { useState } from "react";

import { m } from "~/shared/i18n";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/shared/ui/primitives/dialog";

import { useBlacklist } from "../model/use-blacklist";

/** "Edit blacklist · 12 tags": a link that opens the whole list, every Source's entries, with a way to take each off. */
export function BlacklistSummary() {
  const blacklist = useBlacklist();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
        className="rounded-xs text-foreground underline decoration-border-strong underline-offset-2 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        {m.settings_blacklist_edit()}
      </button>
      {" · "}
      {m.settings_blacklist_count({ count: blacklist.rows.length })}
      <Dialog
        open={open}
        onOpenChange={setOpen}
      >
        <DialogContent className="flex flex-col gap-4 p-5">
          <div className="flex flex-col gap-1">
            <DialogTitle className="text-base font-medium">
              {m.settings_blacklist_dialog_title()}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {m.settings_blacklist_dialog_hint()}
            </DialogDescription>
          </div>
          {blacklist.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{m.blacklist_empty()}</p>
          ) : (
            <ul
              className="flex flex-wrap gap-1.5"
              data-testid="blacklist-summary-chips"
            >
              {blacklist.rows.map((row) => (
                <li
                  key={row.key}
                  className="flex items-center gap-1 rounded-md border bg-background py-0.5 pr-0.5 pl-2 font-mono text-xs"
                >
                  <span>{row.term}</span>
                  <span className="text-muted-foreground">
                    {row.source ?? m.blacklist_all_badge()}
                  </span>
                  <button
                    type="button"
                    aria-label={m.blacklist_remove({ term: row.term })}
                    onClick={() => void blacklist.remove(row)}
                    className="inline-flex size-5 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span aria-hidden>×</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
