import { describe, expect, it } from "vitest";

import { SourceError } from "../sources/errors";
import { MediaFetcher } from "./media-fetcher";

const CDN = "https://cdn.donmai.us/original/ab/cd/x.mp4";

function stub(respond: (init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (input: URL, init: RequestInit) => {
    calls.push({ url: String(input), init });
    return Promise.resolve(respond(init));
  };

  return { calls, fetcher: new MediaFetcher({ userAgent: "Nocturne-test", fetch: fetchImpl }) };
}

const hangUntilAborted = (_url: URL, init: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => {
      reject(new Error("aborted", { cause: init.signal?.reason }));
    });
  });

describe("MediaFetcher", () => {
  it("sends the User-Agent, the Source's Referer and the exact range, and follows no redirect", async () => {
    const { calls, fetcher } = stub(() => new Response("ok"));

    await fetcher.open("danbooru", CDN, { signal: new AbortController().signal, range: "bytes=0-9" });

    expect(calls[0]?.init.redirect).toBe("manual");
    expect(calls[0]?.init.headers).toMatchObject({
      "user-agent": "Nocturne-test",
      referer: "https://danbooru.donmai.us/",
      range: "bytes=0-9",
    });
  });

  it("never calls out for a URL outside the Source's hosts", async () => {
    const { calls, fetcher } = stub(() => new Response("ok"));

    for (const url of ["https://example.com/x.mp4", "http://cdn.donmai.us/x.mp4", "not a url"]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        fetcher.open("danbooru", url, { signal: new AbortController().signal })
      ).rejects.toSatisfy((error) => error instanceof SourceError && error.code === "forbidden");
    }

    expect(calls).toHaveLength(0);
  });

  it("aborts the upstream request when the client's signal aborts", async () => {
    let upstreamSignal: AbortSignal | undefined;
    const { fetcher } = stub((init) => {
      upstreamSignal = init.signal ?? undefined;
      return new Response("ok");
    });
    const client = new AbortController();

    await fetcher.open("danbooru", CDN, { signal: client.signal });
    expect(upstreamSignal?.aborted).toBe(false);

    client.abort();
    expect(upstreamSignal?.aborted).toBe(true);
  });

  it("gives up on a CDN that never answers, as a typed timeout", async () => {
    const fetcher = new MediaFetcher({
      userAgent: "Nocturne-test",
      headersTimeoutMs: 20,
      fetch: hangUntilAborted,
    });

    await expect(
      fetcher.open("danbooru", CDN, { signal: new AbortController().signal })
    ).rejects.toSatisfy((error) => error instanceof SourceError && error.code === "upstream_timeout");
  });

  it("maps a missing file to not_found and a transport failure to upstream_unavailable", async () => {
    const missing = stub(() => new Response("", { status: 404 }));
    const broken = new MediaFetcher({
      userAgent: "x",
      fetch: () => Promise.reject(new TypeError("fetch failed")),
    });

    await expect(
      missing.fetcher.open("danbooru", CDN, { signal: new AbortController().signal })
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      broken.open("danbooru", CDN, { signal: new AbortController().signal })
    ).rejects.toMatchObject({ code: "upstream_unavailable" });
  });
});
