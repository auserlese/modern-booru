import { describe, expect, it } from "vitest";

import { createSeenTracker } from "./seen-tracker";

describe("seen tracker", () => {
  it("counts a Post only after it stays in view for a second", () => {
    const tracker = createSeenTracker();

    tracker.enter("a", 0);

    expect(tracker.flush(999)).toEqual([]);
    expect(tracker.flush(1000)).toEqual([["a"]]);
  });

  it("does not count a Post that left before the second was up, and starts over when it returns", () => {
    const tracker = createSeenTracker();

    tracker.enter("a", 0);
    tracker.leave("a", 600);
    tracker.enter("a", 700);

    expect(tracker.flush(1500)).toEqual([]);
    expect(tracker.flush(1700)).toEqual([["a"]]);
  });

  it("counts a Post that left after the second even when nobody asked in between", () => {
    const tracker = createSeenTracker();

    tracker.enter("a", 0);
    tracker.leave("a", 4000);

    expect(tracker.flush(4000)).toEqual([["a"]]);
  });

  it("reports each Post once", () => {
    const tracker = createSeenTracker();

    tracker.enter("a", 0);
    expect(tracker.flush(1000)).toEqual([["a"]]);

    tracker.leave("a", 1100);
    tracker.enter("a", 1200);

    expect(tracker.flush(5000)).toEqual([]);
  });

  it("holds seen Posts back until the batch interval has passed", () => {
    const tracker = createSeenTracker();

    tracker.enter("a", 0);
    expect(tracker.due(1000)).toEqual([["a"]]);

    tracker.enter("b", 1000);
    expect(tracker.due(2000)).toEqual([]);
    expect(tracker.due(5999)).toEqual([]);
    expect(tracker.due(6000)).toEqual([["b"]]);
  });

  it("forgets dwell progress when the reader goes away, but keeps what was already seen", () => {
    const tracker = createSeenTracker();

    tracker.enter("a", 0);
    tracker.enter("b", 500);
    tracker.leaveAll(1000);
    tracker.enter("b", 1100);

    expect(tracker.flush(1600)).toEqual([["a"]]);
    expect(tracker.flush(2100)).toEqual([["b"]]);
  });

  it("splits a flush into reports the API accepts", () => {
    const tracker = createSeenTracker({ maxIds: 2 });

    for (const id of ["a", "b", "c"]) {
      tracker.enter(id, 0);
    }

    expect(tracker.flush(1000)).toEqual([["a", "b"], ["c"]]);
  });
});
