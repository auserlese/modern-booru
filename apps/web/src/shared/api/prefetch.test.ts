import { describe, expect, it } from "vitest";

import { dehydratedOf, mergeDehydrated, prefetch } from "./prefetch";

describe("prefetch", () => {
  it("hands over what was fetched", async () => {
    const result = await prefetch((client) =>
      client.prefetchQuery({ queryKey: ["x"], queryFn: () => 1 })
    );

    expect(result.dehydrated.queries.map((query) => query.queryKey)).toEqual([["x"]]);
  });

  it("leaves a failed call to the browser instead of failing the page", async () => {
    const result = await prefetch((client) =>
      client.fetchQuery({
        queryKey: ["down"],
        queryFn: () => {
          throw new Error("API unreachable");
        },
        retry: false,
      })
    );

    expect(result.dehydrated.queries).toEqual([]);
  });
});

describe("dehydratedOf and mergeDehydrated", () => {
  it("reads the cache out of a loader's answer and ignores any other answer", async () => {
    const { dehydrated } = await prefetch((client) =>
      client.prefetchQuery({ queryKey: ["y"], queryFn: () => 2 })
    );

    expect(dehydratedOf({ dehydrated })).toBe(dehydrated);
    expect(dehydratedOf(null)).toBeUndefined();
    expect(dehydratedOf({ dehydrated: "no" })).toBeUndefined();
  });

  it("joins the caches of every matched route", () => {
    const a = { mutations: [], queries: [] };
    const merged = mergeDehydrated([a, undefined, a]);

    expect(merged.queries).toEqual([]);
  });
});
