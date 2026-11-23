import { zConnectCredentialResponse, zListCredentialsResponse } from "@nocturne/api-client";
import { queryOptions } from "@tanstack/react-query";

import { http, request, requestNoContent, type SourceId } from "@/shared/api";

/** What the visitor has connected for this session. The API never sends the keys, only who and until when. */
export const credentialsQuery = queryOptions({
  queryKey: ["credentials"],
  queryFn: ({ signal }) =>
    request(zListCredentialsResponse, http.options({ signal }).get("/credentials")),
  staleTime: 30 * 1000,
});

/** `save` keeps the key encrypted on the Account; without it the key lives for this session only. */
export const connectCredential = (
  source: SourceId,
  input: { user: string; key: string; save: boolean }
) => request(zConnectCredentialResponse, http.url(`/credentials/${source}`).json(input).post());

/** Forgets the session key and the saved key of a Source. */
export const disconnectCredential = (source: SourceId) =>
  requestNoContent(http.url(`/credentials/${source}`).delete());
