import { useQuery } from "@tanstack/react-query";

import { sourceStatus, sourcesQuery, type SourceStatus } from "~/entities/source";
import type { CredentialStatus, SourceInfo } from "~/shared/api";

export type SourceRow = {
  source: SourceInfo;
  status: SourceStatus;
  /** The key a read uses: this session's, else the Account's saved one (ADR 0005). */
  credential: CredentialStatus | undefined;
};

/** Every Source with where it stands for this visitor. Empty until the Source list arrives. */
export function useSourceRows(): {
  rows: SourceRow[];
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
  savingEnabled: boolean;
} {
  const sources = useQuery(sourcesQuery);
  const rows = (sources.data?.items ?? []).map((source) => {
    const credential = source.credential ?? undefined;

    return { source, credential, status: sourceStatus(source, credential) };
  });

  return {
    rows,
    isPending: sources.isPending,
    isError: sources.isError,
    error: sources.error,
    refetch: () => void sources.refetch(),
    savingEnabled: sources.data?.savingEnabled ?? false,
  };
}
