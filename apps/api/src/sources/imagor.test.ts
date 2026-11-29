import { describe, expect, it } from "vitest";

import { decodeTarget, signOrigin } from "../media/origin-signature";
import { DISPLAY_WIDTHS, RenditionUrlBuilder, signImagorPath } from "./imagor";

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

const pathOf = (url: string) => url.replace(/^\/img\/[^/]+\//, "");

describe("RenditionUrlBuilder", () => {
  it("caps the width, keeps the aspect ratio and signs the path under the public base", () => {
    const rendition = builder("direct").rendition("danbooru", image, "still", 720);

    expect(rendition).toMatchObject({ width: 720, height: 360 });
    expect(rendition.url.startsWith("/img/")).toBe(true);

    const path =
      "fit-in/720x360/filters:max_frames(1):format(webp):quality(85)/https%3A%2F%2Fcdn.donmai.us%2Foriginal%2Fab%2Fcd%2Fx.jpg";

    expect(rendition.url).toBe(`/img/${signImagorPath(path, secret)}`);
  });

  it("never puts two slashes in a signed path, so an edge that merges them cannot break the signature", () => {
    for (const delivery of ["direct", "origin"] as const) {
      const { url } = builder(delivery).rendition("danbooru", image, "still", 720);
      const [, signature, path] = /^\/img\/([^/]+)\/(.+)$/.exec(url) ?? [];

      expect(path).not.toContain("//");
      expect(signature).toBe(signImagorPath(path ?? "", secret).split("/")[0]);
      expect(decodeURIComponent(path?.split("/").at(-1) ?? "")).toContain(
        delivery === "direct" ? image.url : "http://api.internal/media/origin/danbooru/"
      );
    }
  });

  it("never upscales a small image", () => {
    expect(
      builder("direct").rendition("danbooru", { ...image, width: 300, height: 150 }, "still", 720)
    ).toMatchObject({ width: 300, height: 150 });
  });

  it("keeps every frame of an animated rendition, and cuts a still down to one", () => {
    const animated = builder("direct").rendition("danbooru", image, "animated", 720).url;
    const still = builder("direct").rendition("danbooru", image, "still", 720).url;

    // No max_frames filter on the animated path: imagor loads the frames its VIPS_MAX_ANIMATION_FRAMES allows.
    expect(pathOf(animated)).toBe(
      "fit-in/720x360/filters:format(webp):quality(80)/https%3A%2F%2Fcdn.donmai.us%2Foriginal%2Fab%2Fcd%2Fx.jpg"
    );
    expect(pathOf(animated)).not.toContain("max_frames");
    expect(pathOf(still)).toContain("filters:max_frames(1):format(webp):quality(85)/");
  });

  it("offers an AVIF still, one frame, at a lower quality", () => {
    const avif = builder("direct").rendition("danbooru", image, "avif", 1280);

    expect(avif).toMatchObject({ width: 1280, height: 640 });
    expect(pathOf(avif.url)).toBe(
      "fit-in/1280x640/filters:max_frames(1):format(avif):quality(55)/https%3A%2F%2Fcdn.donmai.us%2Foriginal%2Fab%2Fcd%2Fx.jpg"
    );
  });

  it("makes a tiny low quality placeholder", () => {
    const placeholder = builder("direct").placeholder("danbooru", image);

    expect(placeholder).toMatchObject({ width: 24, height: 12 });
    expect(placeholder.url).toContain("filters:format(webp):quality(30)");
  });

  it("loads through our origin route when the Source is switched to it", () => {
    const { url } = builder("origin").rendition("danbooru", image, "still", 720);
    const loaded = decodeURIComponent(url.slice(url.indexOf("http%3A")));
    const [, source, sig, target] = /\/origin\/([^/]+)\/([^/]+)\/([^/?]+)$/.exec(loaded) ?? [];

    expect(loaded.startsWith("http://api.internal/media/origin/danbooru/")).toBe(true);
    expect(url).not.toContain("cdn.donmai.us/original");
    expect(source).toBe("danbooru");
    expect(sig).toBe(signOrigin(secret, "danbooru", image.url));
    expect(decodeTarget(target ?? "")).toBe(image.url);
  });

  it("builds every rendition list from the same switch, so flipping it needs no other change", () => {
    for (const style of ["still", "animated", "avif"] as const) {
      expect(builder("direct").renditions("danbooru", [image], style, [720]).length).toBe(1);
      expect(
        decodeURIComponent(builder("origin").renditions("danbooru", [image], style, [720])[0]?.url ?? "")
      ).toContain("/media/origin/danbooru/");
    }

    expect(decodeURIComponent(builder("origin").placeholder("danbooru", image).url)).toContain("/media/origin/");
  });

  it("cuts a large original at each cap and a sample once, ascending", () => {
    const renditions = builder("direct").renditions(
      "danbooru",
      [
        { url: "https://cdn.donmai.us/sample/a.jpg", width: 850, height: 425 },
        { url: "https://cdn.donmai.us/original/a.jpg", width: 4000, height: 2000 },
      ],
      "still",
      DISPLAY_WIDTHS
    );

    expect(renditions.map((rendition) => rendition.width)).toEqual([850, 1280, 1920]);
  });

  it("drops renditions that collapse to the same width", () => {
    const renditions = builder("direct").renditions(
      "danbooru",
      [
        { url: "https://cdn.donmai.us/b.jpg", width: 4000, height: 2000 },
        { url: "https://cdn.donmai.us/a.jpg", width: 850, height: 425 },
        { url: "https://cdn.donmai.us/c.jpg", width: 3000, height: 1500 },
      ],
      "still",
      [1920]
    );

    expect(renditions.map((rendition) => rendition.width)).toEqual([850, 1920]);
  });
});
