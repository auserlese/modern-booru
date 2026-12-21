/** Longest a posthog-js session may sit idle before the SDK starts a new one (its default is 30 minutes). */
const SESSION_IDLE_MS = 30 * 60 * 1000;

/** The browser's PostHog identity, as the SDK left it in its cookie. */
export type PostHogIdentity = { distinctId: string; sessionId: string | null };

const isString = (value: unknown): value is string => typeof value === "string" && value !== "";

/**
 * The visitor's PostHog distinct id and session id from the request's cookie, or null before the SDK has ever
 * run in this browser (a first visit has none, and the SDK is only loaded after the page). The session id is
 * dropped once it has been idle past the SDK's own limit, because the SDK would start a new one then.
 */
export function readPostHogIdentity(
  cookieHeader: string | null,
  token: string,
  now = Date.now()
): PostHogIdentity | null {
  if (!cookieHeader) {
    return null;
  }

  const prefix = `ph_${token}_posthog=`;
  const pair = cookieHeader.split(";").find((part) => part.trim().startsWith(prefix));

  if (!pair) {
    return null;
  }

  try {
    const stored: unknown = JSON.parse(decodeURIComponent(pair.trim().slice(prefix.length)));

    if (
      typeof stored !== "object" ||
      stored === null ||
      !("distinct_id" in stored) ||
      !isString(stored.distinct_id)
    ) {
      return null;
    }

    const stamps: unknown = "$sesid" in stored ? stored.$sesid : undefined;
    const session: unknown[] = Array.isArray(stamps) ? stamps : [];
    const [lastActive, sessionId] = session;
    const live =
      typeof lastActive === "number" && now - lastActive < SESSION_IDLE_MS && isString(sessionId);

    return { distinctId: stored.distinct_id, sessionId: live ? sessionId : null };
  } catch {
    return null;
  }
}
