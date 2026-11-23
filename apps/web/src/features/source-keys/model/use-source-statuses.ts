import { useQuery } from "@tanstack/react-query";

import { credentialsQuery } from "@/entities/credential";
import { sourceStatus, sourcesQuery, type SourceStatus } from "@/entities/source";
import type { CredentialStatus, SourceInfo } from "@/shared/api";

export type SourceRow = {
  source: SourceInfo;
  status: SourceStatus;
  credential: CredentialStatus | undefined;
};

/** Every Source with where it stands for this visitor. Empty until the Source list arrives. */
export function useSourceRows(): { rows: SourceRow[]; isPending: boolean; isError: boolean } {
  const sources = useQuery(sourcesQuery);
  const credentials = useQuery(credentialsQuery);
  const rows = (sources.data?.items ?? []).map((source) => {
    const credential = credentials.data?.items.find((item) => item.source === source.id);

    return { source, credential, status: sourceStatus(source, credential) };
  });

  return { rows, isPending: sources.isPending, isError: sources.isError };
}
