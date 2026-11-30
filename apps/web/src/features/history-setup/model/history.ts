import type { HistoryStatus, SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";

/** Why a Source has nothing to import, for the ones whose API shares no history. */
export const noHistoryReason: Partial<Record<SourceId, () => string>> = {
  gelbooru: m.history_unsupported_gelbooru,
  safebooru: m.history_unsupported_safebooru,
};

export const isActive = (status: HistoryStatus | undefined) =>
  status?.state === "running" || status?.state === "waiting";

/** The setup screens in order; which one shows follows from the key and the import's state, never from a separate flag. */
export type SetupStep = "connect" | "import" | "review";

export const setupSteps: readonly SetupStep[] = ["connect", "import", "review"];

export function stepOf(connected: boolean, status: HistoryStatus | undefined): SetupStep {
  // Without a key nothing else on the page can work, whatever the import did before: the way on is a new key.
  if (!connected) {
    return "connect";
  }

  return status?.state === "done" ? "review" : "import";
}
