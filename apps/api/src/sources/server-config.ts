import type { SourceId } from "@nocturne/schemas";

import type { Env } from "../config/env";
import type { SourceCredential } from "./credentials";
import { konachanCredential } from "./konachan/konachan.adapter";
import { yandereCredential } from "./yandere/yandere.adapter";

/** Where each Source's API lives. Overridable so tests and the fake upstream never touch the real sites. */
export function baseUrlsOf(env: Env): Record<SourceId, string> {
  return {
    danbooru: env.DANBOORU_BASE_URL,
    gelbooru: env.GELBOORU_BASE_URL,
    e621: env.E621_BASE_URL,
    yandere: env.YANDERE_BASE_URL,
    konachan: env.KONACHAN_BASE_URL,
    safebooru: env.SAFEBOORU_BASE_URL,
  };
}

/** Credentials the operator put in the environment, one per Source that has them. Never logged. */
export function credentialsOf(env: Env): Partial<Record<SourceId, SourceCredential>> {
  const credentials: Partial<Record<SourceId, SourceCredential>> = {};

  if (env.GELBOORU_USER_ID && env.GELBOORU_API_KEY) {
    credentials.gelbooru = { kind: "gelbooru", userId: env.GELBOORU_USER_ID, apiKey: env.GELBOORU_API_KEY };
  }

  if (env.E621_LOGIN && env.E621_API_KEY) {
    credentials.e621 = { kind: "e621", login: env.E621_LOGIN, apiKey: env.E621_API_KEY };
  }

  if (env.YANDERE_LOGIN && env.YANDERE_PASSWORD) {
    credentials.yandere = yandereCredential(env.YANDERE_LOGIN, env.YANDERE_PASSWORD);
  }

  if (env.KONACHAN_LOGIN && env.KONACHAN_PASSWORD) {
    credentials.konachan = konachanCredential(env.KONACHAN_LOGIN, env.KONACHAN_PASSWORD);
  }

  return credentials;
}

export function userAgentsOf(env: Env): Partial<Record<SourceId, string>> {
  return env.E621_USER_AGENT ? { e621: env.E621_USER_AGENT } : {};
}
