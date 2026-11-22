import { createHmac } from "node:crypto";

import type { MediaKind, Rendition, SourceId } from "@nocturne/schemas";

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

export const THUMB_MAX_WIDTH = 720;
export const DISPLAY_MAX_WIDTH = 1920;

export class RenditionUrlBuilder {
  constructor(private readonly config: ImagorConfig) {}

  /** The URL imagor loads the original from. Direct is the Source's CDN; origin is our internal route. */
  private loadUrl(source: SourceId, upstreamUrl: string): string {
    if (this.config.delivery(source) === "direct") {
      return upstreamUrl;
    }

    return `${this.config.originBaseUrl}/${source}?url=${encodeURIComponent(upstreamUrl)}`;
  }

  rendition(source: SourceId, image: UpstreamImage, kind: MediaKind, maxWidth: number): Rendition {
    const width = Math.min(image.width, maxWidth);
    const height = Math.max(1, Math.round((image.height * width) / image.width));
    // A gif must stay a gif; converting it to webp here would flatten the animation.
    const filters = kind === "gif" ? "" : "filters:format(webp):quality(85)/";
    const path = `fit-in/${width}x${height}/${filters}${this.loadUrl(source, image.url)}`;
    const base = this.config.publicBaseUrl.replace(/\/$/, "");

    return { url: `${base}/${signImagorPath(path, this.config.secret)}`, width, height };
  }

  renditions(
    source: SourceId,
    images: UpstreamImage[],
    kind: MediaKind,
    maxWidth: number
  ): Rendition[] {
    const byWidth = new Map<number, Rendition>();

    for (const image of images) {
      const rendition = this.rendition(source, image, kind, maxWidth);

      // Two upstream images capped to the same width are one Rendition; the first (smaller file) wins.
      if (!byWidth.has(rendition.width)) {
        byWidth.set(rendition.width, rendition);
      }
    }

    return [...byWidth.values()].toSorted((a, b) => a.width - b.width);
  }
}
