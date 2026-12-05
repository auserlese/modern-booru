import type { Post } from "~/shared/api";

import { estimateDetailPixelWidth, fallbackOf, previewOf, selectRenditionForWidth } from "./srcset";

// Valid 1x1 lossless AVIF container used to detect browser AVIF decoding once per session.
const AVIF_PROBE =
  "data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIABoAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A=";

const MAX_WARMED = 200;
const warmed = new Set<string>();
const inflight = new Set<HTMLImageElement>();
let avifSupported: Promise<boolean> | undefined;

function supportsAvif(): Promise<boolean> {
  if (typeof document === "undefined") {
    return Promise.resolve(false);
  }

  avifSupported ??= new Promise<boolean>((resolve) => {
    const probe = new Image();

    probe.addEventListener(
      "load",
      () => {
        resolve(probe.width > 0 && probe.height > 0);
      },
      { once: true }
    );
    probe.addEventListener(
      "error",
      () => {
        resolve(false);
      },
      { once: true }
    );
    probe.src = AVIF_PROBE;
  });

  return avifSupported;
}

function warmUrl(url: string): void {
  const image = new Image();
  const release = () => {
    inflight.delete(image);
  };

  inflight.add(image);
  image.decoding = "async";
  image.addEventListener("load", release, { once: true });
  image.addEventListener("error", release, { once: true });
  image.src = url;
}

/**
 * Warms a Post's detail rendition (and its fast upstream `sample` preview when present) in browser cache
 * and imagor before navigation or neighbor stepping. Safe to call repeatedly: each PostId is warmed once.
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
      warmUrl(fallbackOf(post.renditions.poster).url);
    }

    return;
  }

  const targetWidth = estimateDetailPixelWidth(post, {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
  });

  if (post.kind === "gif") {
    warmUrl(selectRenditionForWidth(post.renditions.display, targetWidth).url);

    return;
  }

  const preview = previewOf(post);

  if (preview && preview.url === post.renditions.display[0]?.url) {
    warmUrl(preview.url);
  }

  void supportsAvif().then((canAvif) => {
    const candidates =
      canAvif && post.renditions.displayAvif && post.renditions.displayAvif.length > 0
        ? post.renditions.displayAvif
        : post.renditions.display;

    warmUrl(selectRenditionForWidth(candidates, targetWidth).url);
  });
}
