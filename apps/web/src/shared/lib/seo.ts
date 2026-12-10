import { m } from "~/shared/i18n";

import { DEFAULT_SOURCE } from "./routes";

/** Addresses that open the same page as another; search engines get the other. `/` shows the default Source's grid. */
const SHORT_ALIASES: Record<string, string> = {
  "/login": "/auth/login",
  "/register": "/auth/register",
  [`/${DEFAULT_SOURCE}`]: "/",
};

/** The address a page answers to for search engines: its path on the public origin, without the query, so one search or filter is not a page of its own. */
export function canonicalUrl(origin: string, pathname: string): string {
  const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const path = SHORT_ALIASES[trimmed] ?? trimmed;

  return new URL(path, origin).href;
}

/** What a search engine reads to name the site in its results: the name people use, and who runs it. */
export function siteStructuredData(origin: string) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        url: `${origin}/`,
        name: m.app_name(),
        description: m.seo_site_description(),
        inLanguage: "en",
        publisher: { "@id": `${origin}/#organization` },
      },
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: m.app_name(),
        url: `${origin}/`,
        logo: `${origin}/icon-512.png`,
      },
    ],
  };
}

/** JSON for an inline script: `<` is escaped so no value can close the tag early. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}
