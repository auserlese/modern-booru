import { describe, expect, it } from "vitest";

import { RenditionUrlBuilder, signImagorPath } from "./imagor";

const secret = "test-secret-0123456789";
const image = { url: "https://cdn.donmai.us/original/ab/cd/x.jpg", width: 2000, height: 1000 };

function builder(delivery: "direct" | "origin") {
  return new RenditionUrlBuilder({
    secret,
    publicBaseUrl: "/img",
    originBaseUrl: "http://api.internal/media/origin",
    delivery: () => delivery,
  });
}

describe("signImagorPath", () => {
  it("matches what scripts/imagor-sign.mjs prints for the same path and secret", () => {
    // Vector produced by `signImagorPath` in scripts/imagor-sign.mjs, the helper imagor was verified with.
    expect(signImagorPath("fit-in/10x10/https://cdn.donmai.us/x.jpg", secret)).toBe(
      "5QcYPT_VjAuTrPdS598GBPNkca1RKdFmV8wQVc3rDyE=/fit-in/10x10/https://cdn.donmai.us/x.jpg"
    );
  });
});

describe("RenditionUrlBuilder", () => {
  it("caps the width, keeps the aspect ratio and signs the path under the public base", () => {
    const rendition = builder("direct").rendition("danbooru", image, "image", 720);

    expect(rendition).toMatchObject({ width: 720, height: 360 });
    expect(rendition.url.startsWith("/img/")).toBe(true);

    const path =
      "fit-in/720x360/filters:format(webp):quality(85)/https://cdn.donmai.us/original/ab/cd/x.jpg";

    expect(rendition.url).toBe(`/img/${signImagorPath(path, secret)}`);
  });

  it("never upscales a small image", () => {
    expect(
      builder("direct").rendition("danbooru", { ...image, width: 300, height: 150 }, "image", 720)
    ).toMatchObject({
      width: 300,
      height: 150,
    });
  });

  it("keeps gifs as gifs", () => {
    expect(builder("direct").rendition("danbooru", image, "gif", 720).url).not.toContain(
      "format(webp)"
    );
  });

  it("loads through our origin route when the Source is switched to it", () => {
    const { url } = builder("origin").rendition("danbooru", image, "image", 720);

    expect(url).toContain("http://api.internal/media/origin/danbooru?url=");
    expect(url).not.toContain("cdn.donmai.us/original");
  });

  it("drops renditions that collapse to the same width and sorts ascending", () => {
    const renditions = builder("direct").renditions(
      "danbooru",
      [
        { url: "https://cdn.donmai.us/b.jpg", width: 4000, height: 2000 },
        { url: "https://cdn.donmai.us/a.jpg", width: 850, height: 425 },
        { url: "https://cdn.donmai.us/c.jpg", width: 3000, height: 1500 },
      ],
      "image",
      1920
    );

    expect(renditions.map((rendition) => rendition.width)).toEqual([850, 1920]);
  });
});
