import { useQuery } from "@tanstack/react-query";
import { LuCheck, LuCircleAlert, LuHistory } from "react-icons/lu";
import { useNavigate } from "react-router";

import { historyQuery, useStartHistory } from "~/entities/history";
import type { HistoryStatus as Status, SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";
import { formatCount } from "~/shared/lib/format";
import { historySetupHref } from "~/shared/lib/routes";
import { AppLink } from "~/shared/ui/components/app-link";

import { isActive } from "../model/history";

const text: Record<Status["state"], (status: Status, sourceName: string) => string> = {
  running: (status) => m.history_status_running({ read: formatCount(status.read) }),
  waiting: (_status, sourceName) => m.history_status_waiting({ source: sourceName }),
  done: (status) => m.settings_history_imported({ count: formatCount(status.total ?? 0) }),
  failed: () => m.history_status_failed(),
  idle: (_status, sourceName) => m.history_status_idle({ source: sourceName }),
};

/**
 * The import's standing as a phrase for the end of a connected Source's line in Settings: an icon, what happened,
 * and the one action that fits. A key connected without the import gets a Sync link that starts it and opens the
 * setup on the import step.
 */
export function HistoryStatus({ source, sourceName }: { source: SourceId; sourceName: string }) {
  const navigate = useNavigate();
  const start = useStartHistory();
  const status = useQuery(historyQuery).data?.items.find((item) => item.source === source);

  if (!status || status.kinds.length === 0) {
    return null;
  }

  const Icon =
    status.state === "done" ? LuCheck : status.state === "failed" ? LuCircleAlert : LuHistory;
  const action =
    "rounded-xs text-foreground underline decoration-border-strong underline-offset-2 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden>·</span>
      <Icon
        aria-hidden
        className={
          status.state === "done"
            ? "size-3.5 shrink-0 text-success"
            : status.state === "failed"
              ? "size-3.5 shrink-0 text-destructive"
              : "size-3.5 shrink-0 text-subtle"
        }
      />
      <span className="tabular-nums">{text[status.state](status, sourceName)}</span>
      {isActive(status) ? (
        <span
          aria-hidden
          className="h-0.5 w-12 overflow-hidden rounded-full bg-muted"
        >
          <span
            className="block h-full bg-primary transition-[width] duration-300 ease-out-expo motion-reduce:transition-none"
            style={{ width: `${((status.kindIndex + 0.5) / status.kinds.length) * 100}%` }}
          />
        </span>
      ) : null}
      {status.state === "idle" ? (
        <button
          type="button"
          disabled={start.isPending}
          className={action}
          onClick={() => {
            start.mutate(source, {
              onSuccess: () => {
                void navigate(historySetupHref(source));
              },
            });
          }}
        >
          {m.history_status_sync()}
        </button>
      ) : (
        <AppLink
          to={historySetupHref(source)}
          className={action}
        >
          {status.state === "done" ? m.history_status_review() : m.history_status_view()}
        </AppLink>
      )}
    </span>
  );
}
