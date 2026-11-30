import { describe, expect, it } from "vitest";

import type { HistoryStatus } from "~/shared/api";

import { stepOf } from "./history";

const status = (state: HistoryStatus["state"]): HistoryStatus => ({
  source: "danbooru",
  state,
  kinds: ["favorites", "upVotes", "downVotes"],
  kindIndex: 0,
  read: 0,
  total: null,
  resumeAt: null,
  finishedAt: null,
  keepSynced: true,
  error: state === "failed" ? "credentials_required" : null,
});

describe("which setup step shows", () => {
  it("asks for a key when there is none, whatever the import did before", () => {
    expect(stepOf(false, undefined)).toBe("connect");
    expect(stepOf(false, status("idle"))).toBe("connect");
    expect(stepOf(false, status("failed"))).toBe("connect");
    expect(stepOf(false, status("done"))).toBe("connect");
  });

  it("shows the import while connected, and the review once a pass finished", () => {
    expect(stepOf(true, status("idle"))).toBe("import");
    expect(stepOf(true, status("running"))).toBe("import");
    expect(stepOf(true, status("failed"))).toBe("import");
    expect(stepOf(true, status("done"))).toBe("review");
  });
});
