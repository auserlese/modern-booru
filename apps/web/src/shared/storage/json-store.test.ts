import { z } from "zod";
import { describe, expect, it } from "vitest";

import { createJsonStore, type StorageArea } from "./json-store";

function memory(
  initial: Record<string, string> = {}
): StorageArea & { data: Record<string, string> } {
  const data = { ...initial };

  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
    removeItem: (key) => {
      delete data[key];
    },
  };
}

const schema = z.object({ n: z.number() });

describe("createJsonStore", () => {
  it("round-trips a value and returns the same object while the text is unchanged", () => {
    const store = createJsonStore("k", schema, memory());

    store.write({ n: 1 });

    expect(store.read()).toEqual({ n: 1 });
    expect(store.read()).toBe(store.read());
  });

  it("reads null for missing, malformed and mismatching content", () => {
    expect(createJsonStore("k", schema, memory()).read()).toBeNull();
    expect(createJsonStore("k", schema, memory({ k: "{oops" })).read()).toBeNull();
    expect(createJsonStore("k", schema, memory({ k: '{"n":"x"}' })).read()).toBeNull();
  });

  it("works without storage at all", () => {
    const store = createJsonStore("k", schema, null);

    store.write({ n: 1 });

    expect(store.read()).toBeNull();
  });

  it("tells subscribers about writes and removals, until they unsubscribe", () => {
    const store = createJsonStore("k", schema, memory());
    let calls = 0;
    const stop = store.subscribe(() => {
      calls += 1;
    });

    store.write({ n: 1 });
    store.remove();
    stop();
    store.write({ n: 2 });

    expect(calls).toBe(2);
  });
});
