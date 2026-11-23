import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { SourceId } from "@nocturne/schemas";
import { describe, expect, it } from "vitest";

import { isAllowedMediaUrl, MEDIA_POLICIES } from "./policy";

const allowed = (url: string, extra: string[] = []) =>
  isAllowedMediaUrl("danbooru", new URL(url), extra);

describe("isAllowedMediaUrl", () => {
  it("allows the Source's CDN over https", () => {
    expect(allowed("https://cdn.donmai.us/original/ab/cd/x.mp4")).toBe(true);
  });

  it.each([
    ["another host", "https://example.com/x.mp4"],
    ["a look-alike suffix", "https://evildonmai.us/x.mp4"],
    ["the bare suffix", "https://donmai.us/x.mp4"],
    ["a CDN host as a subdomain of another domain", "https://cdn.donmai.us.evil.test/x.mp4"],
    ["plain http", "http://cdn.donmai.us/x.mp4"],
    ["a non-default port", "https://cdn.donmai.us:8443/x.mp4"],
    ["credentials", "https://user:pass@cdn.donmai.us/x.mp4"],
    ["loopback", "https://127.0.0.1/x.mp4"],
    ["the cloud metadata address", "http://169.254.169.254/latest/meta-data"],
    ["a file URL", "file:///etc/passwd"],
  ])("refuses %s", (_name, url) => {
    expect(allowed(url)).toBe(false);
  });

  it("allows development hosts only when they are listed, with their port", () => {
    expect(allowed("http://127.0.0.1:8897/x.webm")).toBe(false);
    expect(allowed("http://127.0.0.1:8897/x.webm", ["127.0.0.1:8897"])).toBe(true);
    expect(allowed("http://127.0.0.1:9999/x.webm", ["127.0.0.1:8897"])).toBe(false);
  });
});

describe("every Source's media allowlist", () => {
  const cdns: [SourceId, string][] = [
    ["danbooru", "https://cdn.donmai.us/original/ab/cd/x.jpg"],
    ["gelbooru", "https://img3.gelbooru.com/images/ab/cd/x.jpg"],
    ["e621", "https://static1.e621.net/data/ab/cd/x.jpg"],
    ["yandere", "https://files.yande.re/image/x/y.jpg"],
    ["safebooru", "https://safebooru.org/images/4187/x.jpg"],
    ["konachan", "https://konachan.net/image/x/y.jpg"],
  ];

  it.each(cdns)("lets %s fetch from its own CDN, over https only", (source, url) => {
    expect(isAllowedMediaUrl(source, new URL(url))).toBe(true);
    expect(isAllowedMediaUrl(source, new URL(url.replace("https:", "http:")))).toBe(false);
  });

  it.each(cdns)("keeps %s away from the other Sources' CDNs and from look-alikes", (source, url) => {
    const host = new URL(url).host;

    for (const [other, otherUrl] of cdns) {
      if (other !== source) {
        expect(isAllowedMediaUrl(source, new URL(otherUrl))).toBe(false);
      }
    }

    expect(isAllowedMediaUrl(source, new URL(`https://${host}.evil.test/x.jpg`))).toBe(false);
    expect(isAllowedMediaUrl(source, new URL(`https://cdn.evil${host.split(".").slice(-2).join(".")}/x.jpg`))).toBe(false);
  });
});

describe("the real CDN host names", () => {
  // Named by the sources in docs/sources.md: API answers and open datasets for Gelbooru (img3, samples under the same host),
  // e621's file docs, the sites' own post pages for yande.re, observed answers for Safebooru and Konachan.
  const listed: [SourceId, string][] = [
    ["danbooru", "cdn.donmai.us"],
    ["gelbooru", "img3.gelbooru.com"],
    ["gelbooru", "img4.gelbooru.com"],
    ["gelbooru", "video-cdn3.gelbooru.com"],
    ["e621", "static1.e621.net"],
    ["yandere", "files.yande.re"],
    ["yandere", "assets.yande.re"],
    ["safebooru", "safebooru.org"],
    ["konachan", "konachan.net"],
    ["konachan", "konachan.com"],
  ];
  const unlisted: [SourceId, string][] = [
    ["e621", "static1.e926.net"],
    ["e621", "e621.net.evil.test"],
    ["gelbooru", "img3.gelbooru.net"],
    ["yandere", "files.yande.re.evil.test"],
    ["safebooru", "img3.gelbooru.com"],
    ["konachan", "konachan.org"],
    ["danbooru", "cdn.donmai.us.evil.test"],
  ];

  it.each(listed)("%s may fetch from %s", (source, host) => {
    expect(isAllowedMediaUrl(source, new URL(`https://${host}/x.jpg`))).toBe(true);
  });

  it.each(unlisted)("%s may not fetch from %s", (source, host) => {
    expect(isAllowedMediaUrl(source, new URL(`https://${host}/x.jpg`))).toBe(false);
  });
});

describe("imagor's allowlist defaults", () => {
  const root = resolve(import.meta.dirname, "../../../..");
  const everyPattern = new Set(Object.values(MEDIA_POLICIES).flatMap((policy) => policy.hosts));
  const defaultOf = (file: string, pattern: RegExp) => {
    const match = pattern.exec(readFileSync(resolve(root, file), "utf8"));

    if (!match?.[1]) {
      throw new Error(`no IMAGOR_ALLOWED_SOURCES default in ${file}`);
    }

    return match[1].split(",");
  };
  const defaults = {
    ".env.example": defaultOf(".env.example", /^IMAGOR_ALLOWED_SOURCES=(.+)$/m),
    "docker-compose.yml": defaultOf("docker-compose.yml", /IMAGOR_ALLOWED_SOURCES:-([^}]+)\}/),
    "docker-compose.prod.yml": defaultOf("docker-compose.prod.yml", /IMAGOR_ALLOWED_SOURCES:-([^}]+)\}/),
  };

  it.each(Object.entries(defaults))("%s lists every Source CDN pattern and nothing else but the API's own origin route", (_file, list) => {
    const cdns = list.filter((entry) => !entry.includes(":"));
    const ours = list.filter((entry) => entry.includes(":"));

    expect(new Set(cdns)).toEqual(everyPattern);
    expect(ours).toHaveLength(1);
  });
});
