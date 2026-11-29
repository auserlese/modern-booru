import { randomBytes } from "node:crypto";

export const CREDENTIAL_COOKIE = "unibooru_cred";

const SESSION_ID = /^[A-Za-z0-9_-]{43}$/;

export function newSessionId(): string {
  return randomBytes(32).toString("base64url");
}

/** The session id in a Cookie header, or null when absent or not shaped like one we issue. */
export function sessionIdOf(cookieHeader: string | undefined): string | null {
  for (const part of cookieHeader?.split(";") ?? []) {
    const [name, ...rest] = part.trim().split("=");

    if (name === CREDENTIAL_COOKIE) {
      const value = rest.join("=");

      return SESSION_ID.test(value) ? value : null;
    }
  }

  return null;
}

export type CookieScope = {
  /** The path the API answers under, as the browser sees it (`/api` behind the web proxy, `/` when served bare). */
  path: string;
  secure: boolean;
};

/**
 * Opaque, httpOnly and SameSite=Strict: the API is reached from our own pages on our own site, so no cross-site
 * request ever needs the cookie. No Max-Age, so it is a browser-session cookie; the Redis TTL is what expires a Credential.
 */
export function sessionCookie(id: string, scope: CookieScope): string {
  return `${CREDENTIAL_COOKIE}=${id}; Path=${scope.path}; HttpOnly; SameSite=Strict${scope.secure ? "; Secure" : ""}`;
}
