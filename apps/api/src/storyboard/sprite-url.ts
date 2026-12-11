import { createHmac } from "node:crypto";

import type { Rendition } from "@unibooru/schemas";

/** HMAC-SHA256 over the path, url-safe base64 WITH padding, as imagor expects (IMAGOR_SIGNER_TYPE=sha256). */
export function signImagorPath(path: string, secret: string): string {
  const hash = createHmac("sha256", secret)
    .update(path)
    .digest("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_");

  return `${hash}/${path}`;
}

export type SpriteUrlConfig = {
  secret: string;
  /** Where the browser reaches imagor. A path keeps the browser on our origin. */
  publicBaseUrl: string;
};

const STORED_FILTERS = "filters:format(webp):quality(80)/";

/**
 * The URL of a storyboard sprite. Sprites live in our own bucket and imagor serves them (the S3 loader), converted
 * to WebP at their own size. It is the only thing imagor does: Source media loads straight from each Source's CDN.
 */
export class SpriteUrlSigner {
  constructor(private readonly config: SpriteUrlConfig) {}

  stored(key: string, width: number, height: number): Rendition {
    const base = this.config.publicBaseUrl.replace(/\/$/, "");

    return {
      url: `${base}/${signImagorPath(`${STORED_FILTERS}${key}`, this.config.secret)}`,
      width,
      height,
    };
  }
}
