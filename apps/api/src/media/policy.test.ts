import { describe, expect, it } from "vitest";

import { isAllowedMediaUrl } from "./policy";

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
