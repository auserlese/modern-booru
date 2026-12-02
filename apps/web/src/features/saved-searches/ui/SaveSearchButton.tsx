import { toast } from "sonner";
import { useState } from "react";
import { LuBookmark } from "react-icons/lu";

import { useCapture } from "~/shared/analytics";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import type { BrowseParams } from "~/shared/lib/routes";
import { describeError } from "~/shared/ui/components/describe-error";

import { useSavedSearches } from "../model/use-current-saved";
import { Tip } from "~/shared/ui/components/Tip";

/** The bookmark inside the search pill: keeps the search on screen, filled when it already is kept. */
export function SaveSearchButton({ search }: { search: BrowseParams }) {
  const saved = useSavedSearches(search);
  const capture = useCapture();
  const [busy, setBusy] = useState(false);

  if (search.q.trim() === "") {
    return null;
  }

  const on = saved.current !== undefined;
  const label = on ? m.saved_forget_current() : m.saved_save_current();

  return (
    <Tip
      align="end"
      label={saved.available ? label : m.saved_login()}
    >
      <button
        type="button"
        aria-label={label}
        aria-pressed={saved.available ? on : undefined}
        aria-disabled={!saved.available || busy}
        onClick={() => {
          if (!saved.available || busy) {
            return;
          }

          setBusy(true);
          saved
            .toggleCurrent()
            .then(() => {
              capture(on ? "search:saved_search_delete" : "search:saved_search_create");
            })
            .catch((failure: unknown) => {
              toast.error(describeError(failure, ""));
            })
            .finally(() => {
              setBusy(false);
            });
        }}
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring/60 aria-disabled:opacity-60",
          on ? "text-primary" : "text-subtle hover:text-foreground"
        )}
      >
        <LuBookmark fill={on ? "currentColor" : "none"} />
      </button>
    </Tip>
  );
}
