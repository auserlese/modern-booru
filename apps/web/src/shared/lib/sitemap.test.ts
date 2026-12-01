import { describe, expect, it } from "vitest";

import { buildSitemap, siteOrigin } from "./sitemap";

describe("buildSitemap", () => {
  it("lists each path as an absolute <loc>", () => {
    const xml = buildSitemap("https://unibooru.com", ["/about", "/danbooru"]);

    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain("<loc>https://unibooru.com/about</loc>");
    expect(xml).toContain("<loc>https://unibooru.com/danbooru</loc>");
  });

  it("escapes characters XML reserves", () => {
    expect(buildSitemap("https://unibooru.com", ["/a?x=1&y=2"])).toContain("<loc>https://unibooru.com/a?x=1&amp;y=2</loc>");
  });
});

describe("siteOrigin", () => {
  const request = new Request("http://ssr:3000/sitemap.xml");

  it("takes the origin of the configured public address", () => {
    expect(siteOrigin(request, { AUTH_PUBLIC_URL: "https://unibooru.com/api" })).toBe("https://unibooru.com");
    expect(siteOrigin(request, { SITE_URL: "https://example.org/", AUTH_PUBLIC_URL: "https://unibooru.com/api" })).toBe("https://example.org");
  });

  it("falls back to the request's origin", () => {
    expect(siteOrigin(request, {})).toBe("http://ssr:3000");
  });
});
