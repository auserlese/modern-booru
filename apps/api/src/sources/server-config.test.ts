import { describe, expect, it } from "vitest";

import { testEnv } from "../../test/test-env";
import { nonDefaultUpstreams } from "./server-config";

describe("nonDefaultUpstreams", () => {
  it("is empty against the real sites", () => {
    expect(nonDefaultUpstreams(testEnv())).toEqual([]);
  });

  it("names each Source pointed anywhere else, with its URL", () => {
    const env = testEnv({ DANBOORU_BASE_URL: "http://127.0.0.1:8897", E621_BASE_URL: "https://e621.net/" });

    expect(nonDefaultUpstreams(env)).toEqual([{ source: "danbooru", url: "http://127.0.0.1:8897" }]);
  });
});
