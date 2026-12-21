import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Capture } from "./use-capture";

const history = (idx: number) => {
  vi.stubGlobal("window", { history: { state: { idx } } });
};

/** A fresh module, so each case starts as a new visit. */
const fresh = async () => import("./post-view");

describe("post views", () => {
  let calls: [string, unknown][];
  const capture: Capture = (name, ...properties) => {
    calls.push([name, properties[0]]);
  };

  beforeEach(() => {
    vi.resetModules();
    history(0);
    calls = [];
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("counts a post once, however many times the page renders it", async () => {
    const { trackPostView: view } = await fresh();

    view(capture, "e621:1", "e621");
    view(capture, "e621:1", "e621");
    view(capture, "e621:1", "e621");

    expect(calls).toEqual([["post:post_view", { source_id: "e621", entry: "landing" }]]);
  });

  it("calls the first page of a visit a landing, and a later one from the grid", async () => {
    const { trackPostClose: close, trackPostView: view } = await fresh();

    view(capture, "a", "danbooru");
    close(capture, "danbooru");
    history(3);
    view(capture, "b", "danbooru");

    expect(calls.filter(([name]) => name === "post:post_view").map(([, props]) => props)).toEqual([
      { source_id: "danbooru", entry: "landing" },
      { source_id: "danbooru", entry: "grid" },
    ]);
  });

  it("calls a page reached by stepping to a neighbour next_prev, once", async () => {
    const { markNeighborStep: step, trackPostView: view } = await fresh();

    view(capture, "a", "danbooru");
    step();
    view(capture, "b", "danbooru");
    view(capture, "c", "danbooru");

    expect(calls.map(([, props]) => props)).toEqual([
      { source_id: "danbooru", entry: "landing" },
      { source_id: "danbooru", entry: "next_prev" },
      { source_id: "danbooru", entry: "grid" },
    ]);
  });

  it("reports how long a post was open when it is closed, and counts a reopened post again", async () => {
    vi.useFakeTimers();
    const { trackPostClose: close, trackPostView: view } = await fresh();

    view(capture, "a", "gelbooru");
    vi.advanceTimersByTime(4200);
    close(capture, "gelbooru");
    view(capture, "a", "gelbooru");

    expect(calls).toContainEqual(["post:post_close", { source_id: "gelbooru", dwell_ms: 4200 }]);
    expect(calls.filter(([name]) => name === "post:post_view")).toHaveLength(2);
  });

  it("sends no close for a post that was never counted", async () => {
    const { trackPostClose: close } = await fresh();

    close(capture, "danbooru");

    expect(calls).toEqual([]);
  });
});
