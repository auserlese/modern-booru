import type { SourceId } from "@nocturne/schemas";

/** What we may fetch from a Source's CDN, and how it wants to be asked. One entry per Source. */
export type MediaPolicy = {
  /** Hosts media may come from: `host`, `host:port`, or `*.suffix`. Anything else is refused. */
  hosts: readonly string[];
  /** Sent as Referer. Null sends none. */
  referer: string | null;
};

/** Typed by SourceId, so a new Source cannot ship without saying where its media lives. */
export const MEDIA_POLICIES: Record<SourceId, MediaPolicy> = {
  // Danbooru documents no hotlink rule for its CDN. We send the site as Referer, as a browser on the site would.
  danbooru: { hosts: ["*.donmai.us"], referer: "https://danbooru.donmai.us/" },
  // static1.e621.net is the one CDN host e621's file docs name. No hotlink rule is published; the site is sent as Referer.
  e621: { hosts: ["e621.net", "*.e621.net"], referer: "https://e621.net/" },
  // Files come from files.yande.re and previews from assets.yande.re, as seen in the site's own post pages. No hotlink rule is published.
  yandere: { hosts: ["yande.re", "*.yande.re"], referer: "https://yande.re/" },
  // Safebooru serves files from safebooru.org/images, /samples and /thumbnails (the paths its own pages use).
  safebooru: { hosts: ["safebooru.org", "*.safebooru.org"], referer: "https://safebooru.org/" },
  // konachan.net serves its images from the site itself (konachan.net/image, /sample); konachan.com is the explicit twin.
  konachan: {
    hosts: ["konachan.net", "*.konachan.net", "konachan.com", "*.konachan.com"],
    referer: "https://konachan.net/",
  },
  // img3.gelbooru.com serves files and samples (seen in third-party datasets of API answers); video-cdn3.gelbooru.com
  // and the other numbered hosts are assumed from the pattern, so the whole domain is listed. No hotlink rule is
  // published; the site as Referer is a guess at what a browser on the site sends.
  gelbooru: { hosts: ["gelbooru.com", "*.gelbooru.com"], referer: "https://gelbooru.com/" },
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
