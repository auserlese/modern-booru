import { createHash } from "node:crypto";

import type { SourceAuth } from "@nocturne/schemas";

import { SourceError } from "./errors";

/**
 * A Credential as an adapter needs it, one shape per way of signing a request. Part of the Credential flow
 * (ADR 0005) is choosing which one a user's key is; the adapters only turn it into request parts.
 */
export type SourceCredential =
  | { kind: "gelbooru"; userId: string; apiKey: string }
  | { kind: "e621"; login: string; apiKey: string }
  | { kind: "moebooru"; login: string; passwordHash: string };

/** What a Credential adds to one upstream request. Never logged, never cached. */
export type RequestAuth = {
  headers?: Record<string, string>;
  params?: Record<string, string>;
};

export type CredentialKind = SourceCredential["kind"];

/** What a request may carry beyond its parameters. The service fills `credential` from the Account's or the ephemeral Credential. */
export type RequestContext = { credential?: SourceCredential | null };

/** The one place a Credential becomes headers or query parameters. */
export function injectCredential(credential: SourceCredential): RequestAuth {
  if (credential.kind === "gelbooru") {
    return { params: { user_id: credential.userId, api_key: credential.apiKey } };
  }

  if (credential.kind === "e621") {
    // HTTP Basic is the documented preferred form: the key never lands in a URL or a log line.
    return {
      headers: {
        authorization: `Basic ${Buffer.from(`${credential.login}:${credential.apiKey}`).toString("base64")}`,
      },
    };
  }

  return { params: { login: credential.login, password_hash: credential.passwordHash } };
}

/** Moebooru signs with SHA1 of the password inside the site's own salt. Each site publishes its salt in its API help. */
export function moebooruPasswordHash(saltTemplate: string, password: string): string {
  return createHash("sha1").update(saltTemplate.replace("%PASSWORD%", password)).digest("hex");
}

export type AuthResolver = (context: RequestContext | undefined) => RequestAuth;

/**
 * Per-request choice: the request's own Credential, else the server's from the environment, else nothing.
 * A Source that requires one answers `credentials_required` instead of sending an unsigned request.
 */
export function authResolver(
  sourceName: string,
  auth: SourceAuth,
  kind: CredentialKind,
  server: SourceCredential | null
): AuthResolver {
  return (context) => {
    const credential = context?.credential ?? server;

    if (!credential) {
      if (auth === "required") {
        throw new SourceError("credentials_required", `${sourceName} needs an API key.`);
      }

      return {};
    }

    if (credential.kind !== kind) {
      throw new Error(`A ${credential.kind} Credential was given to ${sourceName}.`);
    }

    return injectCredential(credential);
  };
}
