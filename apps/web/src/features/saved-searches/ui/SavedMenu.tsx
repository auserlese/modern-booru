import { toast } from "sonner";
import { LuBookmark, LuPlus } from "react-icons/lu";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { type BrowseParams, browseHref } from "~/shared/lib/routes";
import { describeError } from "~/shared/ui/components/describe-error";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/shared/ui/primitives/dropdown-menu";

import { useSavedSearches } from "../model/use-current-saved";
import { AppLink } from "~/shared/ui/components/app-link";

/**
 * The top bar's saved-searches menu: this Source's saved searches (a link each) and a row that saves the search on
 * screen. A visitor sees the same menu with the way to log in. Rows carry no result count: the API has none.
 */
export function SavedMenu({
  search,
  className,
  children,
}: {
  search: BrowseParams;
  /** Class of the trigger. */
  className?: string;
  /** The trigger's content; defaults to the bookmark icon. */
  children?: React.ReactNode;
}) {
  const saved = useSavedSearches(search);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={m.saved_title()}
        title={m.saved_title()}
        className={cn(
          "inline-flex size-8 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[popup-open]:bg-muted data-[popup-open]:text-foreground",
          className
        )}
      >
        {children ?? <LuBookmark />}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-[300px]"
      >
        <div className="flex items-center justify-between px-2 pt-1.5 pb-2 text-[10.5px] tracking-[0.1em] text-subtle uppercase">
          <span>{m.saved_title()}</span>
          {saved.available ? <span className="font-mono">{saved.items.length}</span> : null}
        </div>
        {!saved.available ? (
          <DropdownMenuItem
            render={<AppLink to="/login" />}
            className="text-primary"
          >
            {m.saved_login()}
          </DropdownMenuItem>
        ) : saved.items.length === 0 ? (
          <p className="px-2.5 py-1.5 text-[13px] text-muted-foreground">{m.saved_empty()}</p>
        ) : (
          saved.items.map((item) => (
            <DropdownMenuItem
              key={item.id}
              render={
                <AppLink to={browseHref({ source: item.source, q: item.q, raw: item.raw })} />
              }
              title={item.name === item.q ? undefined : item.name}
              className="justify-between"
            >
              <span className="min-w-0 truncate font-mono text-[11.5px]">{item.q}</span>
              {item.raw ? (
                <span className="shrink-0 font-mono text-[10px] text-subtle uppercase">
                  {m.saved_raw_badge()}
                </span>
              ) : null}
            </DropdownMenuItem>
          ))
        )}
        {saved.available && search.q.trim() !== "" && !saved.current ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                saved.toggleCurrent().catch((failure: unknown) => {
                  toast.error(describeError(failure, ""));
                });
              }}
              className="text-[13px]"
            >
              <LuPlus />
              {m.saved_save_current()}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
