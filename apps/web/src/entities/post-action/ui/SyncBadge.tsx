import type { Sync } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";

import { canRetry, describeSync } from "../model/describe-sync";
import { useRetrySync } from "../model/use-post-actions";

/**
 * A small "not synced" marker for a Favorite or Vote the Source has not confirmed, with the reason in its
 * tooltip and a retry when trying again can help. Renders nothing once the Source has it.
 */
export function SyncBadge({
  sync,
  source,
  postId,
  label,
  className,
}: {
  sync: Sync | null | undefined;
  source: string;
  postId: string;
  /** What is not synced ("Favorite", "Vote"), for the screen reader. */
  label: string;
  className?: string;
}) {
  const retry = useRetrySync();

  if (!sync || sync.state === "synced") {
    return null;
  }

  const why = describeSync(sync, source) ?? "";
  const pending = sync.state === "pending";

  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}
      data-sync={sync.state}
    >
      <span
        role="status"
        title={why}
        aria-label={`${label}: ${pending ? m.sync_pending() : m.sync_marker()}. ${why}`}
        className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5"
      >
        <span
          aria-hidden
          className={cn("size-1.5 rounded-full", pending ? "bg-muted-foreground" : "bg-amber-500")}
        />
        {pending ? m.sync_pending() : m.sync_marker()}
      </span>
      {canRetry(sync) ? (
        <button
          type="button"
          disabled={retry.isPending}
          onClick={() => {
            retry.mutate(postId);
          }}
          className="rounded px-1 text-primary underline-offset-2 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {retry.isPending ? m.sync_retrying() : m.sync_retry()}
        </button>
      ) : null}
    </span>
  );
}
