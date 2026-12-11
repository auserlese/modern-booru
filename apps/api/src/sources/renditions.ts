import type { Rendition } from "@unibooru/schemas";

import type { SourcePost, UpstreamImage } from "./adapter";

/**
 * A Rendition is the Source's own file: its URL and its real size, nothing cut or re-encoded here. A list is one
 * file per distinct URL, ascending by width.
 */
function ascending(images: readonly UpstreamImage[]): Rendition[] {
  const byUrl = new Map<string, Rendition>();

  for (const { url, width, height } of images) {
    byUrl.set(url, byUrl.get(url) ?? { url, width, height });
  }

  return [...byUrl.values()].toSorted((a, b) => a.width - b.width);
}

/** Tiles are 200 to 360 CSS pixels; a preview shorter than this on its longest side looks soft on them. */
const SHARP_TILE_SIDE = 300;

const longestSide = ({ width, height }: Rendition) => Math.max(width, height);

/**
 * What a grid tile may load: the Source's thumbnails that are sharp enough for a tile (Danbooru's 360 and 720
 * variants), else the largest thumbnail with the smallest still sample bigger than it (Gelbooru, e621, the Moebooru
 * sites, whose previews are 150 to 250 pixels). A gif's moving original is never a tile still.
 */
export function thumbRenditions({ media, kind }: Pick<SourcePost, "media" | "kind">): Rendition[] {
  const thumbs = ascending(media.thumb);
  const sharp = thumbs.filter((thumb) => longestSide(thumb) >= SHARP_TILE_SIDE);

  if (sharp.length > 0) {
    return sharp;
  }

  const [largest] = thumbs.slice(-1);
  const stills = ascending(kind === "image" ? media.display : media.poster);
  const sample = stills.find((still) => largest !== undefined && still.width > largest.width);

  return largest ? [largest, ...(sample ? [sample] : [])] : thumbs;
}

/** What the detail view may load: the sample, then the original. A gif's is its animated file; a video's is its poster. */
export function displayRenditions({ media }: Pick<SourcePost, "media">): Rendition[] {
  return ascending(media.display);
}

/** A still of a gif or a video; null for an image. */
export function posterRenditions({ media }: Pick<SourcePost, "media">): Rendition[] | null {
  return media.poster.length > 0 ? ascending(media.poster) : null;
}
