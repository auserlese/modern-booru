import type { Rendition } from "~/shared/api";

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
