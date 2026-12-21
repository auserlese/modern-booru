import { describe, expect, it } from "vitest";

import { apexAddress, redirectWwwToApex } from "./canonical-host.server";

const asked = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });

describe("apexAddress", () => {
  it("sends the www host to the bare one, path and query kept", () => {
    expect(apexAddress(asked("https://www.unibooru.com/danbooru?q=horse&raw=1"))).toBe(
      "https://unibooru.com/danbooru?q=horse&raw=1"
    );
  });

  it("reads the host people typed behind a proxy", () => {
    const request = asked("http://ssr:3000/register?from=%2Fe621", {
      "x-forwarded-host": "www.unibooru.com",
      "x-forwarded-proto": "https",
    });

    expect(apexAddress(request)).toBe("https://unibooru.com/register?from=%2Fe621");
  });

  it("leaves the bare host and other hosts alone", () => {
    expect(apexAddress(asked("https://unibooru.com/"))).toBeNull();
    expect(apexAddress(asked("http://localhost:5173/"))).toBeNull();
    expect(apexAddress(asked("http://wwwhatever.test/"))).toBeNull();
  });
});

describe("redirectWwwToApex", () => {
  it("answers 301 with the new address", () => {
    const response = redirectWwwToApex(asked("https://www.unibooru.com/about"));

    expect(response?.status).toBe(301);
    expect(response?.headers.get("location")).toBe("https://unibooru.com/about");
  });

  it("answers nothing for the bare host", () => {
    expect(redirectWwwToApex(asked("https://unibooru.com/about"))).toBeNull();
  });
});
