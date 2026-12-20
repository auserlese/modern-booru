import type { TagCategory } from "@unibooru/schemas";

import type { SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";

import { DEFAULT_SOURCE } from "./routes";

/** Addresses that open the same page as another; search engines get the other. `/` shows the default Source's grid. */
const SHORT_ALIASES: Record<string, string> = {
  "/auth/login": "/login",
  "/auth/register": "/register",
  [`/${DEFAULT_SOURCE}`]: "/",
};

const LISTED_CATEGORIES: readonly TagCategory[] = ["artist", "character", "copyright"];

/**
 * Which tag categories a search of one tag on a Source is worth a place in a search engine for: the pages people look
 * for by name (an artist, a character, a series). An empty list keeps every tag page of that Source out.
 *
 * e621 is empty until the owner decides whether its tag pages should be listed; to list them, give it
 * `LISTED_CATEGORIES`.
 */
export const INDEXABLE_TAG_CATEGORIES: Record<SourceId, readonly TagCategory[]> = {
  danbooru: LISTED_CATEGORIES,
  gelbooru: LISTED_CATEGORIES,
  e621: [],
  yandere: LISTED_CATEGORIES,
  safebooru: LISTED_CATEGORIES,
  konachan: LISTED_CATEGORIES,
};

/** What a browse page tells a search engine: where it lives (null: nowhere else, so no canonical link) and whether to list it. */
export type Indexing = { indexable: boolean; canonical: string | null };

/** The verdict a browse route's loader put in its data, if any. */
export function indexingOf(loaderData: unknown): Indexing | undefined {
  if (typeof loaderData !== "object" || loaderData === null || !("indexing" in loaderData)) {
    return undefined;
  }

  const { indexing } = loaderData;

  return typeof indexing === "object" &&
    indexing !== null &&
    "indexable" in indexing &&
    typeof indexing.indexable === "boolean" &&
    "canonical" in indexing &&
    (typeof indexing.canonical === "string" || indexing.canonical === null)
    ? { indexable: indexing.indexable, canonical: indexing.canonical }
    : undefined;
}

const NOT_LISTED_PARAMS = new Set(["page", "cursor", "raw"]);

/**
 * The one tag a search is made of, spelled the way a canonical address spells it, or null when it is anything else:
 * several tags, an exclusion, an OR, a wildcard, a metatag (`order:`, `score:`...), raw mode or any other parameter.
 */
export function singleTagOf(search: string): string | null {
  const params = new URLSearchParams(search);
  const q = params.get("q")?.trim().toLowerCase() ?? "";

  if ([...params.keys()].some((key) => key !== "q") || params.getAll("q").length !== 1) {
    return null;
  }

  return /^[^\s\-~*{}:][^\s*{}:]*$/.test(q) ? q : null;
}

/**
 * Whether a browse page may be listed, and its canonical address. A search with no query is the Source's own page,
 * as before. A search for exactly one artist, character or copyright tag (as `category` says) is its own page; any
 * other search is a view of someone else's list, kept out with no canonical to hand its weight to.
 * `category` is what the Tag catalog holds for `singleTagOf(search)`: null or undefined when it does not know it.
 */
export function browseIndexing({
  source,
  search,
  category,
}: {
  source: SourceId;
  search: string;
  category?: TagCategory | null;
}): Indexing {
  const params = new URLSearchParams(search);
  const q = params.get("q")?.trim() ?? "";

  if (!q) {
    const paged = [...params.keys()].some((key) => NOT_LISTED_PARAMS.has(key));

    return paged
      ? { indexable: false, canonical: null }
      : { indexable: true, canonical: source === DEFAULT_SOURCE ? "/" : `/${source}` };
  }

  const tag = singleTagOf(search);

  if (tag === null || !category || !INDEXABLE_TAG_CATEGORIES[source].includes(category)) {
    return { indexable: false, canonical: null };
  }

  return { indexable: true, canonical: `/${source}?q=${encodeURIComponent(tag)}` };
}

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
