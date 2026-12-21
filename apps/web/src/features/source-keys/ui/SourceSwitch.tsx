import { useLocation, useNavigate } from "react-router";
import { LuChevronDown } from "react-icons/lu";

import { describeStatus, SourceMark, type SourceStatus } from "~/entities/source";
import { useCapture } from "~/shared/analytics";
import type { SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { browseHref, isSourcePath } from "~/shared/lib/routes";
import { lastSource } from "~/shared/storage";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/shared/ui/primitives/dropdown-menu";

import { useSourceRows } from "../model/use-source-statuses";
import { AppLink } from "~/shared/ui/components/app-link";

const statusTone: Record<SourceStatus["kind"], string> = {
  connected: "bg-success",
  server: "bg-success",
  none: "bg-subtle",
  required: "bg-destructive",
  anonymous: "bg-primary",
};

/**
 * The top bar's "Browse from" menu, sitting at the left end of the search pill: every Source with where it
 * stands, and the way to manage keys. A red mark says the current Source needs a key.
 */
export function SourceSwitch({ current }: { current: SourceId }) {
  const { rows } = useSourceRows();
  const navigate = useNavigate();
  const capture = useCapture();
  const { pathname, search } = useLocation();
  const here = rows.find((row) => row.source.id === current);
  const name = here?.source.name ?? current;

  const choose = (id: SourceId) => {
    lastSource.write(id);

    if (id !== current) {
      capture("source:source_switch", { source_id: id, from_source_id: current, via: "switcher" });
    }

    if (pathname.startsWith("/settings/taste")) {
      // The taste page reads one Source at a time, so the menu changes which one it shows.
      void navigate(`/settings/taste?source=${id}`);
      return;
    }

    if (!isSourcePath(pathname)) {
      void navigate(browseHref({ source: id }));
      return;
    }

    // Keep the reader on the same section, swapping only the Source in the address.
    const [, ...rest] = pathname.split("/").filter(Boolean);
    const next = `/${id}${rest.length > 0 ? `/${rest.join("/")}` : ""}`;

    // For You is a feed of the chosen Source, so it has no search string of its own.
    void navigate(rest[0] === "for-you" ? next : `${next}${search}`);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-attr="source-switch"
        aria-label={`${m.source_switch_label()}: ${name}`}
        className="mr-1 -ml-2 flex h-[30px] shrink-0 items-center gap-[7px] rounded-l-full border-r py-0 pr-2.5 pl-[5px] text-[12.5px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[popup-open]:bg-muted data-[popup-open]:text-foreground"
      >
        <SourceMark
          id={current}
          name={name}
          compact
        />
        <span className="max-[1100px]:hidden">{name}</span>
        {here?.status.kind === "required" ? (
          <span
            role="img"
            aria-label={m.source_status_required()}
            className="flex size-[15px] items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-background"
          >
            !
          </span>
        ) : null}
        <span className="text-subtle">
          <LuChevronDown size={11} />
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-[300px]"
      >
        <p className="px-2.5 py-1.5 text-[10.5px] tracking-[0.1em] text-subtle uppercase">
          {m.source_switch_label()}
        </p>
        {rows.map(({ source, status }) => (
          <DropdownMenuItem
            key={source.id}
            aria-current={source.id === current ? "true" : undefined}
            data-attr={`source-switch-${source.id}`}
            onClick={() => {
              choose(source.id);
            }}
            className="items-center gap-2.5"
          >
            <SourceMark
              id={source.id}
              name={source.name}
            />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[13px] font-medium">{source.name}</span>
              <span
                className={cn(
                  "inline-flex items-center gap-[5px] text-[11px] text-subtle",
                  status.kind === "required" && "text-destructive",
                  status.kind === "connected" && "ph-no-capture"
                )}
              >
                <span
                  aria-hidden
                  className={cn("size-1.5 rounded-full", statusTone[status.kind])}
                />
                {describeStatus(status)}
              </span>
            </span>
            {source.id === current ? (
              <span
                aria-hidden
                className="text-xs text-primary"
              >
                {"✓"}
              </span>
            ) : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<AppLink to="/settings/sources" />}>
          {m.source_switch_manage()}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
