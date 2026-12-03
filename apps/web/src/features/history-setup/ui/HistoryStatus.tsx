import { useQuery } from "@tanstack/react-query";
import type { IconType } from "react-icons";
import { LuBan, LuCheck, LuCircleAlert, LuHistory } from "react-icons/lu";
import { useNavigate } from "react-router";

import { historyQuery, useStartHistory } from "~/entities/history";
import type { HistoryStatus as Status, SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";
import { formatCount } from "~/shared/lib/format";
import { historySetupHref } from "~/shared/lib/routes";
import { AppLink } from "~/shared/ui/components/app-link";
import { Button, buttonVariants } from "~/shared/ui/primitives/button";

import { isActive } from "../model/history";

const text: Record<Status["state"], (status: Status, sourceName: string) => string> = {
  running: (status) => m.history_bar_running({ read: formatCount(status.read) }),
  waiting: (_status, sourceName) => m.history_bar_waiting({ source: sourceName }),
  done: (status) => m.settings_history_imported({ count: formatCount(status.total ?? 0) }),
  failed: () => m.history_bar_failed(),
  idle: () => m.history_bar_idle(),
};

const icon: Record<Status["state"], { Icon: IconType; tone: string }> = {
  done: { Icon: LuCheck, tone: "bg-success/15 text-success" },
  failed: { Icon: LuCircleAlert, tone: "bg-destructive/15 text-destructive" },
  running: { Icon: LuHistory, tone: "bg-primary/15 text-primary" },
  waiting: { Icon: LuHistory, tone: "bg-muted text-subtle" },
  idle: { Icon: LuHistory, tone: "bg-muted text-subtle" },
};

/** One shape for every state, so a list of connected Sources keeps one height: a tinted bar, a badge, the phrase and the action at the end. */
const BAR = "flex min-h-10 items-center gap-2.5 rounded-lg bg-muted/40 px-2.5 text-xs";
const BADGE = "inline-flex size-5 shrink-0 items-center justify-center rounded-full";

/**
 * The import's standing for a connected Source in Settings, in the same bar whatever it is: how much came in, that
 * it is running, stopped or not started, and the one action that fits. A Source with nothing to import (Gelbooru)
 * gets the same bar saying so, so its row is as tall as the others.
 */
export function HistoryStatus({ source, sourceName }: { source: SourceId; sourceName: string }) {
  const navigate = useNavigate();
  const start = useStartHistory();
  const history = useQuery(historyQuery);
  const status = history.data?.items.find((item) => item.source === source);

  if (!status) {
    return <div className="min-h-10" />;
  }

  if (status.kinds.length === 0) {
    return (
      <div className={`${BAR} text-muted-foreground`}>
        <span className={`${BADGE} bg-muted text-subtle`}>
          <LuBan
            aria-hidden
            className="size-3"
          />
        </span>
        <span className="min-w-0 flex-1 truncate">
          {m.history_status_unavailable({ source: sourceName })}
        </span>
      </div>
    );
  }

  const { Icon, tone } = icon[status.state];
  const action = `${buttonVariants({ size: "xs", variant: "ghost" })} shrink-0 pointer-coarse:h-9 pointer-coarse:px-3`;

  return (
    <div className={BAR}>
      <span className={`${BADGE} ${tone}`}>
        <Icon
          aria-hidden
          className="size-3"
        />
      </span>
      <span
        className={`min-w-0 flex-1 truncate tabular-nums ${status.state === "done" ? "font-medium text-foreground" : "text-muted-foreground"}`}
      >
        {text[status.state](status, sourceName)}
      </span>
      {isActive(status) ? (
        <span
          aria-hidden
          className="h-1 w-14 shrink-0 overflow-hidden rounded-full bg-muted"
        >
          <span
            className="block h-full bg-primary transition-[width] duration-300 ease-out-expo motion-reduce:transition-none"
            style={{ width: `${((status.kindIndex + 0.5) / status.kinds.length) * 100}%` }}
          />
        </span>
      ) : null}
      {status.state === "idle" ? (
        <Button
          size="xs"
          variant="ghost"
          disabled={start.isPending}
          className="shrink-0 pointer-coarse:h-9 pointer-coarse:px-3"
          onClick={() => {
            start.mutate(source, {
              onSuccess: () => {
                void navigate(historySetupHref(source));
              },
            });
          }}
        >
          {m.history_status_sync()}
        </Button>
      ) : (
        <AppLink
          to={historySetupHref(source)}
          className={action}
        >
          {status.state === "done" ? m.history_status_review() : m.history_status_view()}
        </AppLink>
      )}
    </div>
  );
}
