import { useQuery } from "@tanstack/react-query";

import { credentialsQuery } from "~/entities/credential";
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
  savingEnabled: boolean;
} {
  const sources = useQuery(sourcesQuery);
  const credentials = useQuery(credentialsQuery);
  const rows = (sources.data?.items ?? []).map((source) => {
    const mine = (credentials.data?.items ?? []).filter((item) => item.source === source.id);
    const credential = mine.find((item) => item.storage === "session") ?? mine[0];

    return { source, credential, status: sourceStatus(source, credential) };
  });

  return {
    rows,
    isPending: sources.isPending,
    isError: sources.isError,
    savingEnabled: credentials.data?.savingEnabled ?? false,
  };
}
