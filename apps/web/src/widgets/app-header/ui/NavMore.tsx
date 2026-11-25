import { LuChevronDown, LuList, LuStar, LuTag } from "react-icons/lu";
import { m } from "@/shared/i18n";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/primitives/dropdown-menu";

/** Where each entry will lead. None of these pages exist yet, so the entries are shown and say so. */
const ENTRIES = [
  { id: "tags", label: m.nav_more_tags, icon: <LuTag /> },
  { id: "artists", label: m.nav_more_artists, icon: <LuStar /> },
  { id: "wiki", label: m.nav_more_wiki, icon: <LuList /> },
] as const;

/** The top bar's "More" pill and its menu of reference pages. */
export function NavMore() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="group inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] text-subtle outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[popup-open]:bg-muted data-[popup-open]:text-foreground">
        {m.nav_more()}
        <span className="transition-transform group-data-[popup-open]:rotate-180">
          <LuChevronDown size={12} />
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-[180px]"
      >
        {ENTRIES.map((entry) => (
          <DropdownMenuItem
            key={entry.id}
            disabled
            title={m.nav_more_soon()}
            className="gap-2.5 text-[13px]"
          >
            <span className="text-subtle">{entry.icon}</span>
            {entry.label()}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
