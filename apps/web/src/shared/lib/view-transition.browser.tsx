import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runViewTransition } from "@/shared/lib/view-transition";

const rejections: unknown[] = [];
const onRejection = (event: PromiseRejectionEvent) => {
  rejections.push(event.reason);
};
const frames = () => new Promise((resolve) => setTimeout(resolve, 150));

beforeEach(() => {
  rejections.length = 0;
  window.addEventListener("unhandledrejection", onRejection);
});

afterEach(() => {
  window.removeEventListener("unhandledrejection", onRejection);
  vi.restoreAllMocks();
});

describe("runViewTransition", () => {
  it("runs every update and cleanup when transitions supersede each other, with no unhandled rejection", async () => {
    const updates: number[] = [];
    const cleanups: number[] = [];
    const runs = [1, 2, 3, 4].map((id) =>
      runViewTransition({
        update: async () => {
          updates.push(id);
          await new Promise((resolve) => setTimeout(resolve, 20));
        },
        cleanup: () => cleanups.push(id),
      })
    );

    await expect(Promise.all(runs)).resolves.toBeDefined();
    await frames();

    expect(updates).toEqual([1, 2, 3, 4]);
    expect(cleanups.toSorted((a, b) => a - b)).toEqual([1, 2, 3, 4]);
    expect(rejections).toEqual([]);
  });

  it("runs the update plainly when the browser has no View Transitions", async () => {
    Object.defineProperty(document, "startViewTransition", { value: undefined, configurable: true });
    const update = vi.fn();
    const cleanup = vi.fn();

    await runViewTransition({ update, cleanup });

    Reflect.deleteProperty(document, "startViewTransition");

    expect(update).toHaveBeenCalledOnce();
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it("swallows a skipped transition but surfaces any other failure", async () => {
    const boom = new Error("boom");

    await expect(
      runViewTransition({
        update: () => {
          throw boom;
        },
      })
    ).rejects.toBe(boom);
    await frames();
  });
});
