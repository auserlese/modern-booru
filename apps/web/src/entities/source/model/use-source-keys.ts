import { useQuery } from "@tanstack/react-query";

import { sourcesQuery } from "../api/sources-query";

/** Whether the visitor has connected a key for this Source, with or without an Account. */
export function useHasCredential(source: string | undefined): boolean {
  const sources = useQuery(sourcesQuery);

  return source !== undefined && (sources.data?.items.some((item) => item.id === source && item.credential) ?? false);
}

/** The operator configured a master key, so an Account may keep a key encrypted. */
export function useSavingEnabled(): boolean {
  return useQuery(sourcesQuery).data?.savingEnabled ?? false;
}
