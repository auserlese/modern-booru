import { useQuery } from "@tanstack/react-query";

import { credentialsQuery } from "../api/credential-queries";

/** Whether the visitor has connected a key for this Source, with or without an Account. */
export function useHasCredential(source: string | undefined): boolean {
  const credentials = useQuery(credentialsQuery);

  return source !== undefined && (credentials.data?.items.some((item) => item.source === source) ?? false);
}
