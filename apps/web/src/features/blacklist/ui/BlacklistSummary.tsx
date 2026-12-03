import { useState } from "react";
import { LuX } from "react-icons/lu";
import { toast } from "sonner";

import { m } from "~/shared/i18n";
import { Button } from "~/shared/ui/primitives/button";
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
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="mt-2 pointer-coarse:h-9"
        onClick={() => {
          setOpen(true);
        }}
      >
        {m.settings_blacklist_edit()} ·{" "}
        {m.settings_blacklist_count({ count: blacklist.rows.length })}
      </Button>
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
                  className="flex items-center gap-1 rounded-md border bg-background py-0.5 pr-0.5 pl-2 font-mono text-xs pointer-coarse:py-1"
                >
                  <span>{row.term}</span>
                  <span className="text-muted-foreground">
                    {row.source ?? m.blacklist_all_badge()}
                  </span>
                  <button
                    type="button"
                    aria-label={m.blacklist_remove({ term: row.term })}
                    onClick={() => {
                      void blacklist.remove(row).then(() => {
                        toast(m.blacklist_removed_toast({ term: row.term }), {
                          action: {
                            label: m.blacklist_undo(),
                            onClick: () => void blacklist.add(row.term, row.source),
                          },
                        });
                      });
                    }}
                    className="inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-8"
                  >
                    <LuX
                      aria-hidden
                      className="size-3.5"
                    />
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
