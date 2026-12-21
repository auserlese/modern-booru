import { describe, expect, it } from "vitest";

import { createPrefetchScheduler } from "./prefetch-scheduler";

/** Lets the promise callbacks of a settled `run` finish. */
async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

/** A clock and a timer the test turns by hand, and a `run` whose answers the test settles itself. */
function setup(
  options: { has?: (id: string) => boolean; rateLimitOf?: (error: unknown) => number | null } = {}
) {
  let time = 0;
  const timers: { at: number; callback: () => void }[] = [];
  const started: string[] = [];
  const settle = new Map<string, { resolve: () => void; reject: (error: unknown) => void }>();
  const scheduler = createPrefetchScheduler({
    run: (id) =>
      new Promise((resolve, reject) => {
        started.push(id);
        settle.set(id, { resolve: () => resolve(undefined), reject });
      }),
    has: options.has ?? (() => false),
    rateLimitOf: options.rateLimitOf ?? ((error) => (error === "429" ? 3 : null)),
    now: () => time,
    setTimer: (callback, ms) => timers.push({ at: time + ms, callback }),
  });

  const advance = (ms: number) => {
    time += ms;

    for (const timer of timers.splice(0).toSorted((a, b) => a.at - b.at)) {
      if (timer.at <= time) {
        timer.callback();
      } else {
        timers.push(timer);
      }
    }
  };
  return { scheduler, started, settle, advance };
}

describe("createPrefetchScheduler", () => {
  it("asks for a Post once however often it is wanted", () => {
    const { scheduler, started } = setup();

    expect(scheduler.request("a", "high")).toBe(true);
    expect(scheduler.request("a", "high")).toBe(false);
    expect(started).toEqual(["a"]);
  });

  it("does not ask for a Post that is already held", () => {
    const { scheduler, started } = setup({ has: (id) => id === "a" });

    expect(scheduler.request("a", "high")).toBe(false);
    expect(started).toEqual([]);
  });

  it("keeps at most two in flight and spreads their starts", async () => {
    const { scheduler, started, settle, advance } = setup();

    for (const id of ["a", "b", "c", "d"]) {
      scheduler.request(id, "high");
    }

    expect(started).toEqual(["a"]);
    advance(400);
    expect(started).toEqual(["a", "d"]);
    advance(400);
    expect(started).toEqual(["a", "d"]);

    settle.get("a")?.resolve();
    await flush();
    advance(400);
    expect(started).toEqual(["a", "d", "c"]);
  });

  it("serves the freshest intent first and a press before a sighting", () => {
    const { scheduler, started, advance } = setup();

    scheduler.request("first", "high");
    scheduler.request("low-1", "low");
    scheduler.request("low-2", "low");
    scheduler.request("pressed", "high");
    advance(400);
    expect(started).toEqual(["first", "pressed"]);
  });

  it("lets only one sighting run at a time", () => {
    const { scheduler, started, advance } = setup();

    scheduler.request("low-1", "low");
    scheduler.request("low-2", "low");
    advance(400);
    advance(400);
    expect(started).toEqual(["low-1"]);
    expect(scheduler.stats()).toEqual({ queued: 1, running: 1 });
  });

  it("drops the oldest intents past the queue limit", () => {
    const { scheduler, started, advance } = setup();

    for (let index = 0; index < 10; index += 1) {
      scheduler.request(`p${index}`, "high");
    }

    expect(scheduler.stats().queued).toBe(6);
    advance(400);
    expect(started).toEqual(["p0", "p9"]);
  });

  it("pauses for the time a rate limit asks and forgets what was waiting", async () => {
    const { scheduler, started, settle, advance } = setup();

    scheduler.request("a", "high");
    scheduler.request("b", "high");
    settle.get("a")?.reject("429");
    await flush();
    expect(scheduler.stats().queued).toBe(0);

    scheduler.request("c", "high");
    advance(2900);
    expect(started).toEqual(["a"]);
    advance(200);
    expect(started).toEqual(["a", "c"]);
  });

  it("asks again after a failure but not after a success within the memory window", async () => {
    const { scheduler, settle, advance } = setup();

    scheduler.request("a", "high");
    settle.get("a")?.reject("boom");
    await flush();
    advance(6000);
    expect(scheduler.request("a", "high")).toBe(true);

    settle.get("a")?.resolve();
    await flush();
    expect(scheduler.request("a", "high")).toBe(false);
  });
});
