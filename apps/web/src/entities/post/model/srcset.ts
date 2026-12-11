import type { Post, Rendition } from "~/shared/api";

/** The display width below which a sample is a fast preview, not a rendition worth showing on its own. */
const DISPLAY_CUT_MIN = 1280;

export function srcSetOf(renditions: readonly Rendition[]): string {
  return renditions.map((rendition) => `${rendition.url} ${rendition.width}w`).join(", ");
}

/** The smallest Rendition is the fallback for browsers that ignore srcset. */
export function fallbackOf(renditions: readonly Rendition[]): Rendition {
  const [first] = renditions;

  if (!first) {
    throw new Error("A post always carries at least one rendition.");
  }

  return first;
}

/**
 * A fast intermediate rendition to show while the large `original`-backed display rendition loads:
 * the Source's `sample` (already smaller than DISPLAY_WIDTHS[0]) when there is one, otherwise the
 * largest thumbnail when the display image itself is larger than thumbnails. Returns null while
 * `standIn` is showing `thumb` as `display`.
 */
export function previewOf(post: Post): Rendition | null {
  if (post.kind !== "image") {
    return null;
  }

  const { display, thumb } = post.renditions;
  const firstDisplay = display[0];
  const largestDisplay = display.at(-1);
  const largestThumb = thumb.at(-1);

  if (!firstDisplay || !largestDisplay || firstDisplay.url === thumb[0]?.url) {
    return null;
  }

  if (display.length > 1 && firstDisplay.width < DISPLAY_CUT_MIN) {
    return firstDisplay;
  }

  if (
    largestThumb &&
    largestDisplay.width > largestThumb.width &&
    firstDisplay.url !== largestThumb.url
  ) {
    return largestThumb;
  }

  return null;
}

/** Approximates the physical pixel width `PostStage` asks for at fit view so preloads match `srcset`. */
export function estimateDetailPixelWidth(
  natural: { width: number; height: number },
  viewport: { width: number; height: number; dpr: number }
): number {
  // Matches PostDetail's desktop sidebar (340px) + PostStage arrows/padding (~104px) above lg (1024px).
  const stageWidth = Math.max(1, viewport.width >= 1024 ? viewport.width - 444 : viewport.width);
  const stageHeight = Math.max(1, viewport.height - 96);
  const ratio = Math.min(stageWidth / natural.width, stageHeight / natural.height, 1);

  return natural.width * ratio * Math.max(1, viewport.dpr);
}

/** Picks the first ascending rendition wide enough for `targetPixelWidth`, else the largest. */
export function selectRenditionForWidth(
  renditions: readonly Rendition[],
  targetPixelWidth: number
): Rendition {
  const last = renditions.at(-1);

  if (!last) {
    throw new Error("A post always carries at least one rendition.");
  }

  return renditions.find((rendition) => rendition.width >= targetPixelWidth) ?? last;
}
