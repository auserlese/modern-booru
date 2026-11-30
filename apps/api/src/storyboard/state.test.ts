import { describe, expect, it } from "vitest";

import { storyboardLayout } from "./layout";
import { storyboardState, storyboardTarget } from "./state";

const MAX = 1000;
const video = (size: number) => ({
  source: "danbooru" as const,
  sourceId: "42",
  media: {
    video: { url: "https://cdn.donmai.us/original/a.webm", mimeType: "video/webm" as const, size },
  },
});
const image = { source: "danbooru" as const, sourceId: "43", media: { video: null } };
const layout = storyboardLayout(12, { width: 16, height: 9 });

describe("storyboardTarget", () => {
  it("names the sprite of a video, keyed by Source, id and file size", () => {
    expect(storyboardTarget(true, video(500), MAX)).toEqual({
      kind: "video",
      build: {
        source: "danbooru",
        url: "https://cdn.donmai.us/original/a.webm",
        key: "storyboards/v1/danbooru/42-500.jpg",
      },
    });
  });

  it("is unavailable when the feature is off, the Post is not a video, or the file is over the cap", () => {
    expect(storyboardTarget(false, video(500), MAX)).toEqual({ kind: "unavailable" });
    expect(storyboardTarget(true, image, MAX)).toEqual({ kind: "unavailable" });
    expect(storyboardTarget(true, video(MAX + 1), MAX)).toEqual({ kind: "unavailable" });
    expect(storyboardTarget(true, video(MAX), MAX).kind).toBe("video");
  });
});

describe("storyboardState", () => {
  it("is ready whenever the manifest exists, whatever the queue says", () => {
    for (const build of ["none", "queued", "failed"] as const) {
      expect(storyboardState("k.jpg", layout, build)).toEqual({
        kind: "ready",
        key: "k.jpg",
        layout,
      });
    }
  });

  it("is pending while a build is queued, unavailable after it failed, and missing when nobody asked", () => {
    expect(storyboardState("k.jpg", null, "queued")).toEqual({ kind: "pending" });
    expect(storyboardState("k.jpg", null, "failed")).toEqual({ kind: "unavailable" });
    expect(storyboardState("k.jpg", null, "none")).toEqual({ kind: "missing" });
  });
});
