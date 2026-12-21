import { useState } from "react";
import { useNavigate } from "react-router";
import { LuSlidersHorizontal } from "react-icons/lu";

import { usePreferences } from "~/entities/account";
import { useCapture } from "~/shared/analytics";
import { m } from "~/shared/i18n";
import type { BrowseParams } from "~/shared/lib/routes";
import { browseHref } from "~/shared/lib/routes";
import { SafeModeCta, SafeModeSignInHint } from "~/shared/ui/components/SafeModeCta";
import { Tip } from "~/shared/ui/components/Tip";
import { Popover, PopoverContent, PopoverTrigger } from "~/shared/ui/primitives/popover";

import {
  menuFilterCount,
  ratingLevel,
  ratingLevelsFor,
  readQuery,
  scoreBounds,
  withRating,
  withScoreBounds,
  withoutMenuFilters,
} from "../model/query-filters";
import { RatingFilter } from "./RatingFilter";
import { ScoreFilter } from "./ScoreFilter";

/**
 * The button above the grid that holds the score and rating filters.
 * Each filter is a term of the search, so the URL stays the truth. A raw search is not parsed, so render this only for a parsed one.
 */
export function FiltersMenu({ search }: { search: BrowseParams }) {
  const navigate = useNavigate();
  const { preferences, safeModeEnforced, isAccount } = usePreferences();
  // A visitor sees only Safe too, but a server without the lock lets an account lift it.
  const restricted = safeModeEnforced || !isAccount;
  const [blocked, setBlocked] = useState(false);
  const query = readQuery(search.q);
  const count = menuFilterCount(query);
  const capture = useCapture();
  const go = (q: string, filter: "rating" | "score" | "reset", value: string) => {
    capture("search:filter_update", { source_id: search.source, filter, value });
    void navigate(browseHref({ source: search.source, q }));
  };

  return (
    <Popover modal={false}>
      <Tip label={m.filters_menu_label()}>
        <PopoverTrigger
          aria-label={m.filters_menu_label()}
          data-attr="filters-menu"
          className="relative flex size-[34px] shrink-0 items-center justify-center rounded-lg border bg-card p-0 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 data-popup-open:bg-muted data-popup-open:text-foreground"
        >
          <LuSlidersHorizontal size={16} />
          {count > 0 ? (
            <span
              role="img"
              aria-label={m.filters_menu_active({ count })}
              className="absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-primary font-mono text-[10px] font-semibold text-primary-foreground"
            >
              {count}
            </span>
          ) : null}
        </PopoverTrigger>
      </Tip>
      <PopoverContent
        align="end"
        className="w-[300px] gap-0 divide-y p-0"
      >
        <div className="flex items-center justify-between px-3 py-2.5">
          <h2 className="text-sm font-semibold">{m.filters_menu_title()}</h2>
          {count > 0 ? (
            <button
              type="button"
              onClick={() => {
                go(withoutMenuFilters(query), "reset", "all");
              }}
              data-attr="filters-reset"
              className="rounded-sm text-sm text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              {m.filters_menu_reset()}
            </button>
          ) : null}
        </div>
        <ScoreFilter
          bounds={scoreBounds(query)}
          onChange={(bounds) => {
            go(withScoreBounds(query, bounds), "score", `${bounds.min ?? ""}..${bounds.max ?? ""}`);
          }}
        />
        <RatingFilter
          level={ratingLevel(query)}
          levels={ratingLevelsFor(preferences.safeMode)}
          locked={restricted}
          onChange={(level) => {
            setBlocked(false);
            go(withRating(query, level), "rating", level);
          }}
          onBlocked={(level) => {
            setBlocked(true);
            capture("safety:rating_filter_block", {
              source_id: search.source,
              requested_rating: level,
              via: "filter_menu",
              is_account: isAccount,
              safe_mode_locked: safeModeEnforced,
            });
            capture("safety:safe_mode_lock_view", {
              is_account: isAccount,
              safe_mode_locked: safeModeEnforced,
              surface: "filters_menu",
            });
          }}
        />
        {restricted && blocked ? (
          safeModeEnforced ? (
            <SafeModeCta
              bare
              className="px-3 py-3"
            />
          ) : (
            <SafeModeSignInHint className="px-3 py-3" />
          )
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
