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

export const connectCredential = (source: SourceId, input: { user: string; key: string }) =>
  request(zConnectCredentialResponse, http.url(`/credentials/${source}`).json(input).post());

export const disconnectCredential = (source: SourceId) =>
  requestNoContent(http.url(`/credentials/${source}`).delete());
