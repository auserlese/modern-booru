import type { SourceId } from "@/shared/api";
import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { ChevronDownIcon } from "@/shared/ui/components/icons";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/shared/ui/primitives/menu";

import { SORTS, type SortId, sortOf, sortSupported } from "../model/sort";

/** The main head's sort menu. It edits the `order:` term of the Query, so the choice lives in the URL. */
export function SortMenu({
  q,
  source,
  sourceLabel,
  onChoose,
}: {
  q: string;
  source: SourceId;
  sourceLabel: string;
  onChoose: (id: SortId) => void;
}) {
  const current = sortOf(q);
  const label = SORTS.find((sort) => sort.id === current)?.label() ?? m.sort_custom();

  return (
    <Menu>
      <MenuTrigger
        aria-label={`${m.sort_menu_label()}: ${label}`}
        className="group flex h-[34px] shrink-0 items-center gap-1.5 rounded-lg border py-0 pr-2.5 pl-3 text-[12.5px] whitespace-nowrap outline-none hover:border-border-strong hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 data-[popup-open]:border-border-strong data-[popup-open]:bg-muted"
      >
        <span className="text-subtle max-[720px]:hidden">{m.sort_label()}</span>
        <span>{label}</span>
        <span className="text-subtle">
          <ChevronDownIcon size={12} />
        </span>
      </MenuTrigger>
      <MenuContent className="w-[190px]">
        {SORTS.map((sort) => {
          const supported = sortSupported(sort, source);

          return (
            <MenuItem
              key={sort.id}
              disabled={!supported}
              title={supported ? undefined : m.sort_unsupported({ source: sourceLabel })}
              onClick={() => {
                onChoose(sort.id);
              }}
              className={cn("text-[13px]", sort.id === current && "text-foreground")}
            >
              {sort.label()}
              {sort.id === current ? (
                <span
                  aria-hidden
                  className="ml-auto text-xs text-primary"
                >
                  {"✓"}
                </span>
              ) : null}
            </MenuItem>
          );
        })}
      </MenuContent>
    </Menu>
  );
}
