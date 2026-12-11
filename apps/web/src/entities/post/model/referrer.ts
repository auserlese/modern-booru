import { type SourceId, sourceMedia } from "@unibooru/schemas";

/** The referrer policy to load an image of this Source with: no Referer unless its CDN refuses a request without one. */
export const referrerPolicyOf = (source: SourceId) => sourceMedia[source].referrerPolicy;
