import { describe, expect, it } from "vitest";

import { testEnv } from "../../test/test-env";
import { nonDefaultUpstreams, userAgentsOf } from "./server-config";

describe("nonDefaultUpstreams", () => {
  it("is empty against the real sites", () => {
    expect(nonDefaultUpstreams(testEnv())).toEqual([]);
  });

  it("names each Source pointed anywhere else, with its URL", () => {
    const env = testEnv({ DANBOORU_BASE_URL: "http://127.0.0.1:8897", E621_BASE_URL: "https://e621.net/" });

    expect(nonDefaultUpstreams(env)).toEqual([{ source: "danbooru", url: "http://127.0.0.1:8897" }]);
  });
});

describe("userAgentsOf", () => {
  it("leaves Sources on UPSTREAM_USER_AGENT unless they have their own", () => {
    expect(userAgentsOf(testEnv())).toEqual({});
    expect(userAgentsOf(testEnv({ DANBOORU_USER_AGENT: "Unibooru (me)", E621_USER_AGENT: "Unibooru (e)" }))).toEqual({
      danbooru: "Unibooru (me)",
      e621: "Unibooru (e)",
    });
  });
});
