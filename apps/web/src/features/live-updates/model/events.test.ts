import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { historyKey } from "~/entities/history";
import { forYouKey, tasteKey } from "~/entities/taste";
import type { HistoryStatus } from "~/shared/api";

import { applyHistoryStatus, parseEvent, refreshTaste } from "./events";

const status = (source: HistoryStatus["source"], read: number): HistoryStatus => ({
  source,
  state: "running",
  kinds: ["favorites"],
  kindIndex: 0,
  read,
  total: null,
  resumeAt: null,
  finishedAt: null,
  keepSynced: true,
  error: null,
});

const stale = (client: QueryClient, key: readonly unknown[]) =>
  client.getQueryState(key)?.isInvalidated ?? false;

describe("reading what the API pushes", () => {
  it("parses the two events and refuses anything else", () => {
    const pushed = parseEvent(JSON.stringify({ type: "history", status: status("danbooru", 3) }));

    expect(pushed?.type).toBe("history");
    expect(parseEvent(JSON.stringify({ type: "taste" }))).toEqual({ type: "taste" });
    expect(
      parseEvent(JSON.stringify({ type: "history", status: { source: "nowhere" } }))
    ).toBeNull();
    expect(parseEvent(JSON.stringify({ type: "unknown" }))).toBeNull();
    expect(parseEvent("not json")).toBeNull();
    expect(parseEvent(undefined)).toBeNull();
  });
});

describe("a pushed import state", () => {
  it("replaces that Source's status and leaves the others, with no read", () => {
    const client = new QueryClient();

    client.setQueryData(historyKey, { items: [status("danbooru", 1), status("e621", 7)] });
    applyHistoryStatus(client, status("danbooru", 5));

    expect(client.getQueryData(historyKey)).toEqual({
      items: [status("danbooru", 5), status("e621", 7)],
    });
    expect(stale(client, historyKey)).toBe(false);
  });

  it("asks for a read when the page has no statuses yet", () => {
    const client = new QueryClient();

    client.setQueryData(historyKey, undefined);
    applyHistoryStatus(client, status("danbooru", 5));

    expect(client.getQueryData(historyKey)).toBeUndefined();
  });
});

describe("a change to the taste", () => {
  it("reads every taste again, and a For You feed that is still cold, but not one showing Posts", () => {
    const client = new QueryClient();
    const cold = [...forYouKey, "danbooru", "seed-a"] as const;
    const warm = [...forYouKey, "e621", "seed-b"] as const;

    client.setQueryData([...tasteKey, "danbooru"], { liked: 2 });
    client.setQueryData([...tasteKey, "e621"], { liked: 9 });
    client.setQueryData(cold, { pages: [{ ready: false, items: [] }], pageParams: [] });
    client.setQueryData(warm, { pages: [{ ready: true, items: [] }], pageParams: [] });
    refreshTaste(client);

    expect(stale(client, [...tasteKey, "danbooru"])).toBe(true);
    expect(stale(client, [...tasteKey, "e621"])).toBe(true);
    expect(stale(client, cold)).toBe(true);
    expect(stale(client, warm)).toBe(false);
  });
});
