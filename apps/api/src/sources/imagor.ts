import { createHmac } from "node:crypto";

import type { Rendition, SourceId } from "@unibooru/schemas";

import { originPath } from "../media/origin-signature";
import type { UpstreamImage } from "./adapter";

/** HMAC-SHA256 over the path, url-safe base64 WITH padding, as `scripts/imagor-sign.mjs` and imagor (IMAGOR_SIGNER_TYPE=sha256) expect. */
export function signImagorPath(path: string, secret: string): string {
  const hash = createHmac("sha256", secret)
    .update(path)
    .digest("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_");

  return `${hash}/${path}`;
}

export type MediaDelivery = "direct" | "origin";

export type ImagorConfig = {
  secret: string;
  publicBaseUrl: string;
  originBaseUrl: string;
  /** Per-Source switch (ADR 0007): where imagor fetches from. Sources not listed fetch their CDN directly. */
  delivery: (source: SourceId) => MediaDelivery;
};

/**
 * Widths each Rendition list is cut at, ascending caps. An image is never upscaled, and two sources that
 * collapse to one width are one Rendition. The grid asks for at most 720 (its tiles are 200 to 360 CSS
 * pixels, so 2x covers them); 340 is the rung a phone's tile (about 190 CSS pixels at 1.75x) lands on, so it
 * is not sent the 510 wide image it would otherwise take. The detail view ladders up to the screen sizes people have.
 */
export const THUMB_WIDTHS = [340, 720] as const;
export const DISPLAY_WIDTHS = [1280, 1920] as const;
export const POSTER_WIDTHS = [720] as const;
const PLACEHOLDER_WIDTH = 24;

/**
 * `still` is the first frame only (`max_frames(1)`, so a stray animated source never costs every frame).
 * `animated` keeps every frame the imagor deployment allows (VIPS_MAX_ANIMATION_FRAMES); WebP carries
 * animation, AVIF output would fall back to it. `avif` is a still in AVIF, offered beside the WebP one.
 */
export type RenditionStyle = "still" | "thumb" | "animated" | "avif";

const STYLE_FILTERS: Record<RenditionStyle, string> = {
  still: "filters:max_frames(1):format(webp):quality(85)/",
  // A tile is looked at small and among many: a lower quality keeps the grid light without being seen.
  thumb: "filters:max_frames(1):format(webp):quality(72)/",
  animated: "filters:format(webp):quality(80)/",
  avif: "filters:max_frames(1):format(avif):quality(55)/",
};
const PLACEHOLDER_FILTERS = "filters:format(webp):quality(30)/";
const STORED_FILTERS = "filters:format(webp):quality(80)/";

export class RenditionUrlBuilder {
  constructor(private readonly config: ImagorConfig) {}

  /** The URL imagor loads the original from. Direct is the Source's CDN; origin is our internal route. */
  private loadUrl(source: SourceId, upstreamUrl: string): string {
    if (this.config.delivery(source) === "direct") {
      return upstreamUrl;
    }

    return `${this.config.originBaseUrl.replace(/\/$/, "")}/${originPath(this.config.secret, source, upstreamUrl)}`;
  }

  private signed(path: string, width: number, height: number): Rendition {
    const base = this.config.publicBaseUrl.replace(/\/$/, "");

    return { url: `${base}/${signImagorPath(path, this.config.secret)}`, width, height };
  }

  private cut(
    source: SourceId,
    image: UpstreamImage,
    filters: string,
    maxWidth: number
  ): Rendition {
    const width = Math.min(image.width, maxWidth);
    const height = Math.max(1, Math.round((image.height * width) / image.width));

    // Percent-encoded so the signed path has no `//`: Cloudflare and other edges merge adjacent slashes, which turns
    // `https://host` into `https:/host` and breaks the signature. imagor decodes it before loading.
    return this.signed(
      `fit-in/${width}x${height}/${filters}${encodeURIComponent(this.loadUrl(source, image.url))}`,
      width,
      height
    );
  }

  rendition(
    source: SourceId,
    image: UpstreamImage,
    style: RenditionStyle,
    maxWidth: number
  ): Rendition {
    return this.cut(source, image, STYLE_FILTERS[style], maxWidth);
  }

  /** A tiny, low quality stand-in the browser stretches and blurs while the real image loads. */
  placeholder(source: SourceId, image: UpstreamImage): Rendition {
    return this.cut(source, image, PLACEHOLDER_FILTERS, PLACEHOLDER_WIDTH);
  }

  /** An image our own bucket holds, read by imagor's S3 loader under its key, converted to WebP at its own size. */
  stored(key: string, width: number, height: number): Rendition {
    return this.signed(`${STORED_FILTERS}${key}`, width, height);
  }

  /** Every image cut at every cap, ascending by width, one per width (the first image listed wins). */
  renditions(
    source: SourceId,
    images: UpstreamImage[],
    style: RenditionStyle,
    maxWidths: readonly number[]
  ): Rendition[] {
    const byWidth = new Map<number, Rendition>();

    for (const image of images) {
      for (const maxWidth of maxWidths) {
        const rendition = this.rendition(source, image, style, maxWidth);

        if (!byWidth.has(rendition.width)) {
          byWidth.set(rendition.width, rendition);
        }
      }
    }

    return [...byWidth.values()].toSorted((a, b) => a.width - b.width);
  }
}
