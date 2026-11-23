import type { ApiErrorCode, Sync } from "@/shared/api";
import { m } from "@/shared/i18n";

function reasonText(reason: ApiErrorCode | null, source: string): string {
  switch (reason) {
    case "forbidden":
      return m.sync_reason_forbidden();
    case "upstream_rejected":
      return m.sync_reason_rejected({ source });
    case "upstream_unavailable":
    case "upstream_timeout":
      return m.sync_reason_unavailable({ source });
    case "upstream_rate_limited":
      return m.sync_reason_rate_limited({ source });
    default:
      return m.sync_reason_other();
  }
}

/** Why a Favorite or Vote is where it is, in a sentence for the tooltip. Null when nothing needs saying. */
export function describeSync(sync: Sync, source: string): string | null {
  switch (sync.state) {
    case "synced":
      return null;
    case "pending":
      return m.sync_why_pending({ source });
    case "unsupported":
      return m.sync_why_unsupported({ source });
    case "needs_credentials":
      return m.sync_why_needs_credentials({ source });
    case "failed":
      return m.sync_why_failed({ source, reason: reasonText(sync.reason, source) });
    default:
      return null;
  }
}

export const isNotSynced = (sync: Sync | undefined | null): sync is Sync =>
  sync !== undefined && sync !== null && sync.state !== "synced";

export const canRetry = (sync: Sync) => sync.state === "failed" || sync.state === "needs_credentials";

