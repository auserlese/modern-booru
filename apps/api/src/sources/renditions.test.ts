import { describe, expect, it } from "vitest";

import type { UpstreamImage } from "./adapter";
import { displayRenditions, posterRenditions, thumbRenditions } from "./renditions";

const image = (name: string, width: number, height = width): UpstreamImage => ({
  url: `https://cdn.example/${name}`,
  width,
  height,
});

const media = (parts: Partial<Record<"thumb" | "display" | "poster", UpstreamImage[]>>) => ({
  thumb: [image("t", 150)],
  display: [image("o", 2000)],
  poster: [],
  video: null,
  ...parts,
});

describe("thumbRenditions", () => {
  it("keeps the thumbnails sharp enough for a tile and drops the small one (Danbooru)", () => {
    const thumbs = [image("720", 720), image("180", 180), image("360", 360)];

    expect(thumbRenditions({ kind: "image", media: media({ thumb: thumbs }) }).map((r) => r.width)).toEqual([360, 720]);
  });

  it("adds the smallest still sample to a small preview, so a tile is not blown up from 150 pixels", () => {
    const result = thumbRenditions({
      kind: "image",
      media: media({ display: [image("sample", 850), image("o", 2000)] }),
    });

    expect(result.map((r) => r.url)).toEqual(["https://cdn.example/t", "https://cdn.example/sample"]);
  });

  it("never offers a gif's moving original as a tile still", () => {
    const result = thumbRenditions({
      kind: "gif",
      media: media({ display: [image("o.gif", 800)], poster: [image("still", 500)] }),
    });

    expect(result.map((r) => r.url)).toEqual(["https://cdn.example/t", "https://cdn.example/still"]);
  });

  it("is the preview alone when the Source has nothing else", () => {
    expect(thumbRenditions({ kind: "image", media: media({ display: [image("o", 100)] }) })).toHaveLength(1);
  });
});

describe("displayRenditions and posterRenditions", () => {
  it("lists each file once, ascending, with its real size", () => {
    const result = displayRenditions({
      media: media({ display: [image("o", 2000, 1000), image("s", 850, 425), image("s", 850, 425)] }),
    });

    expect(result).toEqual([
      { url: "https://cdn.example/s", width: 850, height: 425 },
      { url: "https://cdn.example/o", width: 2000, height: 1000 },
    ]);
  });

  it("has a poster only when the adapter gave one", () => {
    expect(posterRenditions({ media: media({}) })).toBeNull();
    expect(posterRenditions({ media: media({ poster: [image("p", 500)] }) })).toHaveLength(1);
  });
});
