import type { SourceId } from "@nocturne/schemas";

import type { Env } from "../config/env";
import type { SourceCredential } from "./credentials";

/** Where each Source's API lives. Overridable so tests and the fake upstream never touch the real sites. */
export function baseUrlsOf(env: Env): Record<SourceId, string> {
  return {
    danbooru: env.DANBOORU_BASE_URL,
    gelbooru: env.GELBOORU_BASE_URL,
  };
}

/** Credentials the operator put in the environment, one per Source that has them. Never logged. */
export function credentialsOf(env: Env): Partial<Record<SourceId, SourceCredential>> {
  const credentials: Partial<Record<SourceId, SourceCredential>> = {};

  if (env.GELBOORU_USER_ID && env.GELBOORU_API_KEY) {
    credentials.gelbooru = { kind: "gelbooru", userId: env.GELBOORU_USER_ID, apiKey: env.GELBOORU_API_KEY };
  }

  return credentials;
}

export function userAgentsOf(_env: Env): Partial<Record<SourceId, string>> {
  return {};
}
