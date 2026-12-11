import { type SourceId, sourceMedia } from "@unibooru/schemas";

/** What we may fetch from a Source's CDN, and how it wants to be asked. One entry per Source. */
export type MediaPolicy = {
  /** Hosts media may come from: `host`, `host:port`, or `*.suffix`. Anything else is refused. */
  hosts: readonly string[];
  /** Sent as Referer. Null sends none. */
  referer: string | null;
};

const policy = (source: SourceId, referer: string): MediaPolicy => ({ hosts: sourceMedia[source].hosts, referer });

/**
 * Typed by SourceId, so a new Source cannot ship without saying how to ask its CDN. The hosts are the shared table the
 * web's CSP reads too. No Source publishes a hotlink rule; the site is sent as Referer, as a browser on the site would.
 */
export const MEDIA_POLICIES: Record<SourceId, MediaPolicy> = {
  danbooru: policy("danbooru", "https://danbooru.donmai.us/"),
  e621: policy("e621", "https://e621.net/"),
  yandere: policy("yandere", "https://yande.re/"),
  safebooru: policy("safebooru", "https://safebooru.org/"),
  konachan: policy("konachan", "https://konachan.net/"),
  gelbooru: policy("gelbooru", "https://gelbooru.com/"),
};

function matches(pattern: string, host: string): boolean {
  return pattern.startsWith("*.") ? host.endsWith(pattern.slice(1)) : pattern === host;
}

/**
 * Whether `url` may be fetched for `source`. Policy hosts need https and the default port. `extraHosts`
 * (MEDIA_EXTRA_HOSTS, development and tests only) may be plain http and carry a port.
 */
export function isAllowedMediaUrl(
  source: SourceId,
  url: URL,
  extraHosts: readonly string[] = []
): boolean {
  if (url.username !== "" || url.password !== "") {
    return false;
  }

  if (extraHosts.some((pattern) => matches(pattern, url.host))) {
    return url.protocol === "http:" || url.protocol === "https:";
  }

  return (
    url.protocol === "https:" &&
    MEDIA_POLICIES[source].hosts.some((pattern) => matches(pattern, url.host))
  );
}
