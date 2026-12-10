import { describe, expect, it } from "vitest";

import { canonicalUrl, jsonForScript, siteStructuredData } from "./seo";

describe("canonicalUrl", () => {
  it("drops the trailing slash and keeps the root", () => {
    expect(canonicalUrl("https://unibooru.com", "/about/")).toBe("https://unibooru.com/about");
    expect(canonicalUrl("https://unibooru.com", "/")).toBe("https://unibooru.com/");
  });

  it("points a short alias at the page it opens", () => {
    expect(canonicalUrl("https://unibooru.com", "/login")).toBe("https://unibooru.com/auth/login");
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

    expect(site).toMatchObject({ "@type": "WebSite", name: "Unibooru", url: "https://unibooru.com/" });
    expect(site?.publisher).toEqual({ "@id": organization?.["@id"] });
  });
});

describe("jsonForScript", () => {
  it("cannot close the script tag", () => {
    expect(jsonForScript({ a: "</script>" })).not.toContain("</script>");
  });
});
