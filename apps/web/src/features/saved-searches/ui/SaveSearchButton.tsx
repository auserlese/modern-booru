import { useState } from "react";

import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import type { BrowseParams } from "@/shared/lib/routes";
import { BookmarkIcon } from "@/shared/ui/components/icons";
import { useToast } from "@/shared/ui/components/use-toast";
import { describeError } from "@/shared/ui/components/describe-error";
import { tip, tipEnd } from "@/shared/ui/components/tip";

import { useSavedSearches } from "../model/use-current-saved";

/** The bookmark inside the search pill: keeps the search on screen, filled when it already is kept. */
export function SaveSearchButton({ search }: { search: BrowseParams }) {
  const saved = useSavedSearches(search);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  if (search.q.trim() === "") {
    return null;
  }

  const on = saved.current !== undefined;
  const label = on ? m.saved_forget_current() : m.saved_save_current();

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={saved.available ? on : undefined}
      aria-disabled={!saved.available || busy}
      data-tip={saved.available ? label : m.saved_login()}
      onClick={() => {
        if (!saved.available || busy) {
          return;
        }

        setBusy(true);
        saved
          .toggleCurrent()
          .catch((failure: unknown) => {
            toast(describeError(failure, ""));
          })
          .finally(() => {
            setBusy(false);
          });
      }}
      className={cn(
        tip,
        tipEnd,
        "flex size-7 shrink-0 items-center justify-center rounded-full outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring/60 aria-disabled:opacity-60",
        on ? "text-primary" : "text-subtle hover:text-foreground"
      )}
    >
      <BookmarkIcon filled={on} />
    </button>
  );
}
