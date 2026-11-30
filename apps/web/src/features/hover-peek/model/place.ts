import { clamp } from "es-toolkit";

export type Box = { left: number; top: number; width: number; height: number };
export type Viewport = { width: number; height: number };
export type Size = { width: number; height: number };

export const PEEK_WIDTH = 380;
/** The caption under the image, in pixels. */
export const PEEK_CAPTION = 44;
export const PEEK_GAP = 12;
export const PEEK_MARGIN = 8;
/** The share of the viewport's height the card may take. */
const MAX_HEIGHT_SHARE = 0.8;

/** The card for a Post: 380 px wide, narrower when a tall image would not fit the viewport. */
export function peekSize(post: Size, viewport: Viewport): Size {
  const aspect = post.height / post.width;
  const imageMax = viewport.height * MAX_HEIGHT_SHARE - PEEK_CAPTION;
  const width = Math.min(PEEK_WIDTH, imageMax / aspect);

  return { width, height: width * aspect + PEEK_CAPTION };
}

const within = (value: number, low: number, high: number) => clamp(value, low, Math.max(low, high));

/**
 * Where the card goes: beside the tile (right, or left when the right has no room), centred on it vertically
 * and kept inside the viewport. When neither side fits, it is pinned to the viewport's edge over the tile.
 */
export function placePeek(
  tile: Box,
  viewport: Viewport,
  card: Size
): { left: number; top: number } {
  const right = tile.left + tile.width + PEEK_GAP;
  const left = tile.left - PEEK_GAP - card.width;
  const fitsRight = right + card.width <= viewport.width - PEEK_MARGIN;
  const fitsLeft = left >= PEEK_MARGIN;
  const x = fitsRight ? right : fitsLeft ? left : viewport.width - card.width - PEEK_MARGIN;

  return {
    left: within(x, PEEK_MARGIN, viewport.width - card.width - PEEK_MARGIN),
    top: within(
      tile.top + tile.height / 2 - card.height / 2,
      PEEK_MARGIN,
      viewport.height - card.height - PEEK_MARGIN
    ),
  };
}
