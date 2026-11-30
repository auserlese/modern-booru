import { zConnectCredentialResponse } from "@unibooru/api-client";

import { http, request, requestNoContent, type SourceId } from "~/shared/api";

/** `save` keeps the key encrypted on the Account; without it the key lives for this session only. */
export const connectCredential = (
  source: SourceId,
  input: { user: string; key: string; save: boolean }
) => request(zConnectCredentialResponse, http.url(`/credentials/${source}`).json(input).post());

/** Forgets the session key and the saved key of a Source. */
export const disconnectCredential = (source: SourceId) =>
  requestNoContent(http.url(`/credentials/${source}`).delete());
