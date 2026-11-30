import { createHash } from "node:crypto";

import type { SourceAuth } from "@unibooru/schemas";
import { z } from "zod";

import { SourceError } from "./errors";

/**
 * A Credential as an adapter needs it, one shape per way of signing a request. Part of the Credential flow
 * (ADR 0005) is choosing which one a user's key is; the adapters only turn it into request parts.
 */
export type SourceCredential =
  | { kind: "gelbooru"; userId: string; apiKey: string }
  | { kind: "e621"; login: string; apiKey: string }
  | { kind: "danbooru"; login: string; apiKey: string }
  | { kind: "moebooru"; login: string; passwordHash: string };

/** Parsed again wherever a stored Credential comes back in: the store is a boundary. */
export const sourceCredentialSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("gelbooru"), userId: z.string(), apiKey: z.string() }),
  z.object({ kind: z.literal("e621"), login: z.string(), apiKey: z.string() }),
  z.object({ kind: z.literal("danbooru"), login: z.string(), apiKey: z.string() }),
  z.object({ kind: z.literal("moebooru"), login: z.string(), passwordHash: z.string() }),
]);

/** What a Credential adds to one upstream request. Never logged, never cached. */
export type RequestAuth = {
  headers?: Record<string, string>;
  params?: Record<string, string>;
  /** Present for a visitor's own Credential: the rate limit bucket is filed under it. Absent for anonymous and server-key requests, which share one. */
  scope?: string;
};

export type CredentialKind = SourceCredential["kind"];

/** What a request may carry beyond its parameters. The service fills `credential` from the Account's or the ephemeral Credential. */
export type RequestContext = {
  credential?: SourceCredential | null;
  /** A key that is not trusted yet (the "Save & test" call) spends the Source's shared rate budget, never a budget of its own. */
  untrusted?: boolean;
};

/**
 * A short, stable name for whose Credential a request carries. Cache entries and rate limit buckets of a keyed
 * reader are filed under it, so what a key unlocks is never served to someone without it. Not reversible in
 * practice: it is a truncated SHA-256 of a high-entropy key.
 */
export function credentialScope(credential: SourceCredential): string {
  return `k${createHash("sha256").update(JSON.stringify(credential)).digest("hex").slice(0, 24)}`;
}

/** The account name a Credential signs in as, which history searches name (`ordfav:<login>`). */
export function loginOf(credential: SourceCredential): string {
  return credential.kind === "gelbooru" ? credential.userId : credential.login;
}

/** The one place a Credential becomes headers or query parameters. */
export function injectCredential(credential: SourceCredential): RequestAuth {
  if (credential.kind === "gelbooru") {
    return { params: { user_id: credential.userId, api_key: credential.apiKey } };
  }

  if (credential.kind === "e621" || credential.kind === "danbooru") {
    // HTTP Basic is the documented preferred form (e621 and Danbooru both): the key never lands in a URL or a log line.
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

/** The auth of a write: always the writer's own Credential, in its own rate limit bucket. */
export function writeAuth(credential: SourceCredential): RequestAuth {
  return { ...injectCredential(credential), scope: credentialScope(credential) };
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

    const injected = injectCredential(credential);

    // The server's own key and anonymous requests share one bucket; a visitor's key gets its own.
    return context?.credential && !context.untrusted
      ? { ...injected, scope: credentialScope(context.credential) }
      : injected;
  };
}
