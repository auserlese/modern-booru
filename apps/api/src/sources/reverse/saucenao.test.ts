import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { type FakeSauceNao, startFakeSauceNao } from "../../../test/fake-saucenao";
import { SourceError } from "../errors";
import { MemoryBucketStore } from "../limits/bucket-store";
import { RateLimiter } from "../limits/rate-limiter";
import { SauceNaoClient } from "./saucenao";

let upstream: FakeSauceNao;

beforeAll(async () => {
  upstream = await startFakeSauceNao();
});

afterAll(async () => {
  await upstream.close();
});

beforeEach(() => {
  upstream.requests.length = 0;
  upstream.queue.length = 0;
});

const client = () =>
  new SauceNaoClient({
    apiKey: "server-key-123",
    baseUrl: upstream.url,
    userAgent: "Unibooru-test",
    limiter: new RateLimiter(new MemoryBucketStore(), { now: () => Date.now(), sleep: () => Promise.resolve() }),
  });

async function code(promise: Promise<unknown>) {
  return promise.then(
    () => null,
    (error: unknown) => (error instanceof SourceError ? error.code : String(error))
  );
}

describe("SauceNaoClient", () => {
  it("asks with the server's key, the image URL and Safe mode's hide level, and says who it is", async () => {
    await client().search("https://cdn.example/a.jpg", { safe: true });
    await client().search("https://cdn.example/a.jpg", { safe: false });

    expect(upstream.requests[0]?.query).toMatchObject({
      api_key: "server-key-123",
      output_type: "2",
      url: "https://cdn.example/a.jpg",
      hide: "3",
    });
    expect(upstream.requests[1]?.query.hide).toBe("0");
    expect(upstream.requests[0]?.userAgent).toBe("Unibooru-test");
  });

  it("normalizes matches: site names, http links only, similarity as a number, size when given", async () => {
    const matches = await client().search("https://cdn.example/a.jpg", { safe: false });

    expect(matches).toEqual([
      { provider: "saucenao", sourceName: "Pixiv", url: "https://www.pixiv.net/artworks/152100655", similarity: 93.41, width: null, height: null },
      { provider: "saucenao", sourceName: "Danbooru", url: "https://danbooru.donmai.us/posts/2", similarity: 71, width: 800, height: 600 },
      { provider: "saucenao", sourceName: "Some Booru", url: "https://obscure.example/p/3", similarity: 55, width: null, height: null },
    ]);
  });

  it("types its failures and never puts the key in a message", async () => {
    upstream.queue.push([429, {}], [200, { header: { status: -2, message: "daily limit key-in-here" } }], [500, {}], [200, { nope: true }]);

    const failures = [
      await code(client().search("https://x.example/a.jpg", { safe: true })),
      await code(client().search("https://x.example/a.jpg", { safe: true })),
      await code(client().search("https://x.example/a.jpg", { safe: true })),
      await code(client().search("https://x.example/a.jpg", { safe: true })),
    ];

    expect(failures).toEqual([
      "upstream_rate_limited",
      "upstream_rejected",
      "upstream_unavailable",
      "upstream_unavailable",
    ]);
    expect(JSON.stringify(failures)).not.toContain("server-key-123");
  });
});
