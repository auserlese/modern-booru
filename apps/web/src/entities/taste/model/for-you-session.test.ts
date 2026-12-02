import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FOR_YOU_STALE_TIME } from "../api/taste-queries";
import { dismissPost, readSession, restartSession } from "./for-you-session";

describe("For You session", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    restartSession("danbooru");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the seed and the dismissed Posts when the page is opened again within the stale time", () => {
    const first = readSession("danbooru");

    dismissPost("danbooru", "danbooru:1");
    vi.advanceTimersByTime(FOR_YOU_STALE_TIME - 1);

    const again = readSession("danbooru");

    expect(again.seed).toBe(first.seed);
    expect([...again.dismissed]).toEqual(["danbooru:1"]);
  });

  it("starts a new feed once the old one would be stale", () => {
    const first = readSession("danbooru");

    vi.advanceTimersByTime(FOR_YOU_STALE_TIME);

    const next = readSession("danbooru");

    expect(next.seed).not.toBe(first.seed);
    expect(next.dismissed.size).toBe(0);
  });

  it("keeps each Source's feed apart", () => {
    expect(readSession("danbooru").seed).not.toBe(readSession("e621").seed);
  });
});
