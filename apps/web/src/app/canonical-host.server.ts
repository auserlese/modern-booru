import { publicOrigin } from "~/shared/lib/public-origin";

/**
 * The address people should use when they arrived on the `www.` twin of it, or null when the host is already the
 * bare one. Two hosts serving the same pages split what a search engine knows about the site across both, so the
 * twin answers with a permanent redirect to the other, path and query kept.
 */
export function apexAddress(request: Request): string | null {
  const origin = new URL(publicOrigin(request));

  if (!origin.hostname.startsWith("www.")) {
    return null;
  }

  origin.hostname = origin.hostname.slice("www.".length);

  const { pathname, search } = new URL(request.url);

  return `${origin.origin}${pathname}${search}`;
}

/** A middleware step: the `www.` twin is sent to the bare host before any loader runs. */
export function redirectWwwToApex(request: Request): Response | null {
  const target = apexAddress(request);

  return target ? new Response(null, { status: 301, headers: { Location: target } }) : null;
}
