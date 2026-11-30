import type { IconType } from "react-icons";
import {
  LuChevronRight,
  LuCircleHelp,
  LuEyeOff,
  LuFlame,
  LuLayers,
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

import { type RatingLevel, isRatingLevel } from "../model/query-filters";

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
  onChange,
}: {
  level: RatingLevel;
  levels: readonly RatingLevel[];
  onChange: (level: RatingLevel) => void;
}) {
  const text = labels();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        openOnHover
        className="flex w-full items-center gap-2 px-3 py-3 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted data-popup-open:bg-muted"
      >
        <LuShieldCheck
          size={16}
          className="text-muted-foreground"
        />
        <span className="flex-1">{m.filters_rating()}</span>
        <span className="font-mono text-xs text-muted-foreground">{text[level]}</span>
        <LuChevronRight
          size={16}
          className="text-muted-foreground"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="right"
        align="start"
        sideOffset={8}
        className="w-44"
      >
        <DropdownMenuRadioGroup
          value={level}
          onValueChange={(next) => {
            if (typeof next === "string" && isRatingLevel(next)) {
              onChange(next);
            }
          }}
        >
          {levels.map((item) => {
            const Icon = icons[item];

            return (
              <DropdownMenuRadioItem
                key={item}
                value={item}
              >
                <Icon />
                {text[item]}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
