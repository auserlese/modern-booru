import type { IconType } from "react-icons";
import {
  LuChevronRight,
  LuCircleHelp,
  LuEyeOff,
  LuFlame,
  LuLayers,
  LuLock,
  LuShieldCheck,
} from "react-icons/lu";

import { m } from "~/shared/i18n";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "~/shared/ui/primitives/dropdown-menu";

import { RATING_LEVELS, type RatingLevel, isRatingLevel } from "../model/query-filters";

const icons: Record<RatingLevel, IconType> = {
  all: LuLayers,
  safe: LuShieldCheck,
  sensitive: LuEyeOff,
  questionable: LuCircleHelp,
  explicit: LuFlame,
};

const labels = (): Record<RatingLevel, string> => ({
  all: m.filters_rating_all(),
  safe: m.filters_rating_safe(),
  sensitive: m.filters_rating_sensitive(),
  questionable: m.filters_rating_questionable(),
  explicit: m.filters_rating_explicit(),
});

/** The rating row: it shows the current level and opens the levels to its side on hover. */
export function RatingFilter({
  level,
  levels,
  locked = false,
  onChange,
  onBlocked,
}: {
  level: RatingLevel;
  levels: readonly RatingLevel[];
  /** Safe mode is on and cannot be turned off: only Safe exists, and the others say why they are out of reach. */
  locked?: boolean;
  onChange: (level: RatingLevel) => void;
  /** A level the lock blocks was picked. */
  onBlocked?: (level: RatingLevel) => void;
}) {
  const text = labels();
  const shown = locked ? RATING_LEVELS.filter((item) => item !== "all") : levels;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-attr="rating-filter"
        openOnHover
        className="flex w-full items-center gap-2 px-3 py-3 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted data-popup-open:bg-muted"
      >
        <LuShieldCheck
          size={16}
          className="text-muted-foreground"
        />
        <span className="flex-1">{m.filters_rating()}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {locked ? m.filters_rating_locked() : text[level]}
        </span>
        {locked ? (
          <LuLock
            size={14}
            aria-label={m.filters_rating_locked_label()}
            className="text-muted-foreground"
          />
        ) : null}
        <LuChevronRight
          size={16}
          className="text-muted-foreground"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="bottom"
        align="end"
        sideOffset={4}
        className="w-44"
      >
        <DropdownMenuRadioGroup
          value={locked ? "safe" : level}
          onValueChange={(next) => {
            if (typeof next !== "string" || !isRatingLevel(next)) {
              return;
            }

            if (locked && next !== "safe") {
              onBlocked?.(next);

              return;
            }

            onChange(next);
          }}
        >
          {shown.map((item) => {
            const Icon = icons[item];
            const blocked = locked && item !== "safe";

            return (
              <DropdownMenuRadioItem
                key={item}
                value={item}
                closeOnClick
                className={blocked ? "text-muted-foreground" : undefined}
              >
                <Icon />
                {text[item]}
                {blocked ? (
                  <LuLock
                    aria-hidden
                    size={12}
                    className="ml-auto"
                  />
                ) : null}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
