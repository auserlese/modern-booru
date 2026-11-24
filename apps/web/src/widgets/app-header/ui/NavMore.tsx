import { m } from "@/shared/i18n";
import { ChevronDownIcon, ListIcon, StarIcon, TagIcon } from "@/shared/ui/components/icons";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/shared/ui/primitives/menu";

/** Where each entry will lead. None of these pages exist yet, so the entries are shown and say so. */
const ENTRIES = [
  { id: "tags", label: m.nav_more_tags, icon: <TagIcon /> },
  { id: "artists", label: m.nav_more_artists, icon: <StarIcon /> },
  { id: "wiki", label: m.nav_more_wiki, icon: <ListIcon /> },
] as const;

/** The top bar's "More" pill and its menu of reference pages. */
export function NavMore() {
  return (
    <Menu>
      <MenuTrigger className="group inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] text-subtle outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[popup-open]:bg-muted data-[popup-open]:text-foreground">
        {m.nav_more()}
        <span className="transition-transform group-data-[popup-open]:rotate-180">
          <ChevronDownIcon size={12} />
        </span>
      </MenuTrigger>
      <MenuContent
        align="start"
        className="w-[180px]"
      >
        {ENTRIES.map((entry) => (
          <MenuItem
            key={entry.id}
            disabled
            title={m.nav_more_soon()}
            className="gap-2.5 text-[13px]"
          >
            <span className="text-subtle">{entry.icon}</span>
            {entry.label()}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
