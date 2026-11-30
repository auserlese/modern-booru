import { useQuery } from "@tanstack/react-query";
import { LuCircleAlert, LuCircleCheck, LuHistory, LuRefreshCw } from "react-icons/lu";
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
  running: (status) => m.history_status_running({ read: formatCount(status.read) }),
  waiting: (_status, sourceName) => m.history_status_waiting({ source: sourceName }),
  done: (status) => m.history_status_learned({ count: formatCount(status.total ?? 0) }),
  failed: () => m.history_status_failed(),
  idle: (_status, sourceName) => m.history_status_idle({ source: sourceName }),
};

/**
 * A strip under a connected Source's row in Settings: where its history import stands. A key connected without
 * the import gets a Sync button that starts it and opens the setup on the import step.
 */
export function HistoryStatus({ source, sourceName }: { source: SourceId; sourceName: string }) {
  const navigate = useNavigate();
  const start = useStartHistory();
  const status = useQuery(historyQuery).data?.items.find((item) => item.source === source);

  if (!status || status.kinds.length === 0) {
    return null;
  }

  const Icon =
    status.state === "done" ? LuCircleCheck : status.state === "failed" ? LuCircleAlert : LuHistory;

  return (
    <div className="mt-3 ml-10 flex items-center gap-3 rounded-md border bg-background/40 py-1.5 pr-1.5 pl-3 text-xs">
      <Icon
        className={
          status.state === "done"
            ? "shrink-0 text-success"
            : status.state === "failed"
              ? "shrink-0 text-destructive"
              : "shrink-0 text-subtle"
        }
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-muted-foreground tabular-nums">
          {text[status.state](status, sourceName)}
        </span>
        {isActive(status) ? (
          <span className="h-0.5 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full bg-primary transition-[width] duration-500 motion-reduce:transition-none"
              style={{ width: `${((status.kindIndex + 0.5) / status.kinds.length) * 100}%` }}
            />
          </span>
        ) : null}
      </div>
      {status.state === "idle" ? (
        <Button
          size="sm"
          variant="outline"
          disabled={start.isPending}
          onClick={() => {
            start.mutate(source, {
              onSuccess: () => {
                void navigate(historySetupHref(source));
              },
            });
          }}
        >
          <LuRefreshCw data-icon="inline-start" />
          {m.history_status_sync()}
        </Button>
      ) : (
        <AppLink
          to={historySetupHref(source)}
          className={buttonVariants({ size: "sm", variant: "ghost" })}
        >
          {status.state === "done" ? m.history_status_review() : m.history_status_view()}
        </AppLink>
      )}
    </div>
  );
}
