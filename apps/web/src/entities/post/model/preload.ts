import type { SourceId } from "@unibooru/schemas";

import type { Post } from "~/shared/api";

import { referrerPolicyOf } from "./referrer";
import { estimateDetailPixelWidth, fallbackOf, previewOf, selectRenditionForWidth } from "./srcset";

const MAX_WARMED = 200;
const warmed = new Set<string>();
const inflight = new Set<HTMLImageElement>();

function warmUrl(url: string, source: SourceId): void {
  const image = new Image();
  const release = () => {
    inflight.delete(image);
  };

  inflight.add(image);
  image.decoding = "async";
  image.referrerPolicy = referrerPolicyOf(source);
  image.addEventListener("load", release, { once: true });
  image.addEventListener("error", release, { once: true });
  image.src = url;
}

/**
 * Warms a Post's detail rendition (and its fast upstream `sample` preview when present) in the browser cache
 * before navigation or neighbor stepping. Safe to call repeatedly: each PostId is warmed once.
 */
export function preloadPostMedia(post: Post): void {
  if (typeof document === "undefined" || warmed.has(post.id)) {
    return;
  }

  if (warmed.size >= MAX_WARMED) {
    const oldest = warmed.values().next().value;

    if (oldest !== undefined) {
      warmed.delete(oldest);
    }
  }

  warmed.add(post.id);

  if (post.kind === "video") {
    if (post.renditions.poster) {
      warmUrl(fallbackOf(post.renditions.poster).url, post.source);
    }

    return;
  }

  const targetWidth = estimateDetailPixelWidth(post, {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
  });

  if (post.kind === "gif") {
    warmUrl(selectRenditionForWidth(post.renditions.display, targetWidth).url, post.source);

    return;
  }

  const preview = previewOf(post);

  if (preview && preview.url === post.renditions.display[0]?.url) {
    warmUrl(preview.url, post.source);
  }

  warmUrl(selectRenditionForWidth(post.renditions.display, targetWidth).url, post.source);
}
