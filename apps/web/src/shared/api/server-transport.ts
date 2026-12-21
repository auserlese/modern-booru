/** What the server knows of the visitor whose request is being answered; it travels to the API with every call. */
export type ServerRequestContext = {
  cookie: string | null;
  forwardedFor: string | null;
  /** The browser's PostHog ids, when its cookie carries them, so an error the API raises for this visitor joins their session. */
  posthog: { distinctId: string; sessionId: string | null } | null;
};

let context: (() => ServerRequestContext | undefined) | undefined;

export function registerServerRequestContext(read: () => ServerRequestContext | undefined): void {
  context = read;
}

/** The visitor whose request the server is answering, or undefined in the browser. */
export const serverRequestContext = (): ServerRequestContext | undefined => context?.();

const API_PREFIX = "/api";

/**
 * The fetch the API client uses. In the browser it is the plain one: `/api` is the same origin. On the server there
 * is no origin, so `/api/...` goes to the API's own address and carries the visitor's cookie, which makes the
 * answer (Safe mode, favorites) the one that visitor would get.
 */
export const apiFetch = (input: string, init: RequestInit = {}): Promise<Response> => {
  if (!import.meta.env.SSR || !input.startsWith(API_PREFIX)) {
    return fetch(input, init);
  }

  const base = process.env.API_INTERNAL_URL ?? "http://localhost:3000";
  const headers = new Headers(init?.headers);
  const request = context?.();

  if (request?.cookie) {
    headers.set("cookie", request.cookie);
  }

  if (request?.forwardedFor) {
    headers.set("x-forwarded-for", request.forwardedFor);
  }

  if (request?.posthog) {
    headers.set("x-posthog-distinct-id", request.posthog.distinctId);

    if (request.posthog.sessionId) {
      headers.set("x-posthog-session-id", request.posthog.sessionId);
    }
  }

  return fetch(`${base}${input.slice(API_PREFIX.length)}`, { ...init, headers });
};
