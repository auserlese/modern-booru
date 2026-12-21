import { type ReactNode, useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { LuSearch, LuX } from "react-icons/lu";

import { m } from "~/shared/i18n";
import { useBrowseParams } from "~/shared/lib/browse-params";
import { cn } from "~/shared/lib/cn";
import { browseHref } from "~/shared/lib/routes";
import { InputGroup, InputGroupAddon } from "~/shared/ui/primitives/input-group";

import { recentSearches } from "../model/recent-searches";
import { summarize } from "../model/summarize";
import { FIELD, ROUND_BUTTON, START } from "./pill";
import { SearchSheet } from "./SearchSheet";

/** What marks the history entry the sheet lives in, so Back closes it and a reload of that entry reopens it. */
function sheetOpen(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    "searchSheet" in state &&
    state.searchSheet === true
  );
}

/**
 * The search of a narrow screen: a bar that says what is searched and opens the full-screen sheet where it is
 * edited. The pill with the desktop's inline editor does not fit a phone, so this is the only search there.
 */
export function MobileSearch({ leading, className }: { leading?: ReactNode; className?: string }) {
  const { source, q, raw } = useBrowseParams();
  const navigate = useNavigate();
  const location = useLocation();
  const open = sheetOpen(location.state);
  const summary = summarize(q, raw);

  // Whatever search the reader lands on, by this bar, a tag from the page or a link, is one they can come back to.
  useEffect(() => {
    if (!raw) {
      recentSearches.remember(source, q);
    }
  }, [source, q, raw]);

  return (
    <div className={cn("relative flex w-full min-w-0 flex-1 items-center", className)}>
      <InputGroup
        size="lg"
        className={FIELD}
      >
        <InputGroupAddon
          align="inline-start"
          className={START}
        >
          {leading}
        </InputGroupAddon>
        <button
          type="button"
          aria-haspopup="dialog"
          data-attr="search-open"
          aria-label={summary === "" ? m.search_open_label() : m.search_open_summary({ summary })}
          onClick={() => {
            void navigate(`${location.pathname}${location.search}`, {
              state: { searchSheet: true },
              preventScrollReset: true,
            });
          }}
          className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-full px-1 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <LuSearch
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
          <span className={cn("min-w-0 flex-1 truncate", summary === "" && "text-subtle")}>
            {summary === "" ? m.search_summary_empty() : summary}
          </span>
        </button>
        {q === "" ? null : (
          <InputGroupAddon
            align="inline-end"
            className="pr-1.5 has-[>button]:mr-0"
          >
            <button
              type="button"
              aria-label={m.browse_search_clear()}
              data-attr="search-clear"
              onClick={() => void navigate(browseHref({ source, raw }))}
              className={cn(ROUND_BUTTON, "size-8")}
            >
              <LuX aria-hidden />
            </button>
          </InputGroupAddon>
        )}
      </InputGroup>
      {open ? (
        <SearchSheet
          source={source}
          q={q}
          raw={raw}
        />
      ) : null}
    </div>
  );
}
