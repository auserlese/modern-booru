import { describe, expect, it } from "vitest";

import {
  browseIndexing,
  canonicalUrl,
  jsonForScript,
  singleTagOf,
  siteStructuredData,
} from "./seo";

describe("canonicalUrl", () => {
  it("drops the trailing slash and keeps the root", () => {
    expect(canonicalUrl("https://unibooru.com", "/about/")).toBe("https://unibooru.com/about");
    expect(canonicalUrl("https://unibooru.com", "/")).toBe("https://unibooru.com/");
  });

  it("points the old auth addresses at the public ones", () => {
    expect(canonicalUrl("https://unibooru.com", "/auth/login")).toBe("https://unibooru.com/login");
    expect(canonicalUrl("https://unibooru.com", "/register")).toBe("https://unibooru.com/register");
  });

  it("points the default Source's browse page at the home page, which shows the same grid", () => {
    expect(canonicalUrl("https://unibooru.com", "/danbooru")).toBe("https://unibooru.com/");
    expect(canonicalUrl("https://unibooru.com", "/danbooru/")).toBe("https://unibooru.com/");
    expect(canonicalUrl("https://unibooru.com", "/gelbooru")).toBe("https://unibooru.com/gelbooru");
  });
});

describe("siteStructuredData", () => {
  it("names the site and links its publisher by id", () => {
    const [site, organization] = siteStructuredData("https://unibooru.com")["@graph"];

    expect(site).toMatchObject({
      "@type": "WebSite",
      name: "Unibooru",
      url: "https://unibooru.com/",
    });
    expect(site?.publisher).toEqual({ "@id": organization?.["@id"] });
  });
});

describe("jsonForScript", () => {
  it("cannot close the script tag", () => {
    expect(jsonForScript({ a: "</script>" })).not.toContain("</script>");
  });
});

describe("browseIndexing", () => {
  const A = "artist" as const;
  const table: [
    string,
    Parameters<typeof browseIndexing>[0],
    { indexable: boolean; canonical: string | null },
  ][] = [
    [
      "no query, default Source",
      { source: "danbooru", search: "" },
      { indexable: true, canonical: "/" },
    ],
    [
      "no query, other Source",
      { source: "gelbooru", search: "" },
      { indexable: true, canonical: "/gelbooru" },
    ],
    ["empty q", { source: "danbooru", search: "?q=" }, { indexable: true, canonical: "/" }],
    [
      "artist tag",
      { source: "danbooru", search: "?q=aphractal", category: A },
      { indexable: true, canonical: "/danbooru?q=aphractal" },
    ],
    [
      "character tag",
      { source: "danbooru", search: "?q=finch_(nikke)", category: "character" },
      { indexable: true, canonical: "/danbooru?q=finch_(nikke)" },
    ],
    [
      "copyright tag",
      { source: "gelbooru", search: "?q=nikke", category: "copyright" },
      { indexable: true, canonical: "/gelbooru?q=nikke" },
    ],
    [
      "tag spelled with case and +",
      { source: "danbooru", search: "?q=Finch_(Nikke)+", category: "character" },
      { indexable: true, canonical: "/danbooru?q=finch_(nikke)" },
    ],
    [
      "general tag",
      { source: "danbooru", search: "?q=horse", category: "general" },
      { indexable: false, canonical: null },
    ],
    [
      "meta tag category",
      { source: "danbooru", search: "?q=highres", category: "meta" },
      { indexable: false, canonical: null },
    ],
    [
      "unknown category",
      { source: "danbooru", search: "?q=whoever", category: null },
      { indexable: false, canonical: null },
    ],
    [
      "category not looked up",
      { source: "danbooru", search: "?q=whoever" },
      { indexable: false, canonical: null },
    ],
    [
      "two tags",
      { source: "danbooru", search: "?q=finch_(nikke)+smile", category: "character" },
      { indexable: false, canonical: null },
    ],
    [
      "metatag",
      { source: "danbooru", search: "?q=order:score", category: "character" },
      { indexable: false, canonical: null },
    ],
    [
      "rating metatag",
      { source: "danbooru", search: "?q=rating:g", category: "character" },
      { indexable: false, canonical: null },
    ],
    [
      "excluded tag",
      { source: "danbooru", search: "?q=-horse", category: "character" },
      { indexable: false, canonical: null },
    ],
    [
      "or tag",
      { source: "danbooru", search: "?q=~finch_(nikke)", category: "character" },
      { indexable: false, canonical: null },
    ],
    [
      "wildcard",
      { source: "danbooru", search: "?q=finch*", category: "character" },
      { indexable: false, canonical: null },
    ],
    [
      "raw mode",
      { source: "danbooru", search: "?q=aphractal&raw=1", category: A },
      { indexable: false, canonical: null },
    ],
    [
      "page param",
      { source: "danbooru", search: "?q=aphractal&page=2", category: A },
      { indexable: false, canonical: null },
    ],
    [
      "cursor param",
      { source: "danbooru", search: "?q=aphractal&cursor=abc", category: A },
      { indexable: false, canonical: null },
    ],
    [
      "other param",
      { source: "danbooru", search: "?q=aphractal&density=7", category: A },
      { indexable: false, canonical: null },
    ],
    [
      "paged without a query",
      { source: "danbooru", search: "?page=2" },
      { indexable: false, canonical: null },
    ],
    [
      "e621 artist (not decided yet)",
      { source: "e621", search: "?q=somebody", category: A },
      { indexable: false, canonical: null },
    ],
    [
      "e621 without a query",
      { source: "e621", search: "" },
      { indexable: true, canonical: "/e621" },
    ],
  ];

  it.each(table)("%s", (_name, input, expected) => {
    expect(browseIndexing(input)).toEqual(expected);
  });
});

describe("singleTagOf", () => {
  it("is the tag of a search of exactly one", () => {
    expect(singleTagOf("?q=Finch_(Nikke)")).toBe("finch_(nikke)");
    expect(singleTagOf("?q=a+b")).toBeNull();
    expect(singleTagOf("?q=score:>5")).toBeNull();
    expect(singleTagOf("?q=a&q=b")).toBeNull();
    expect(singleTagOf("")).toBeNull();
  });
});
