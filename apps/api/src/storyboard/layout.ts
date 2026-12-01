import { z } from "zod";

export const TILE_WIDTH = 160;
export const MAX_TILES = 100;
export const MAX_COLUMNS = 10;

/** How the frames sit in the sprite. It is also the manifest stored beside the sprite: ready means this exists. */
export const storyboardLayoutSchema = z.object({
  tile: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }),
  columns: z.number().int().positive(),
  count: z.number().int().positive(),
  interval: z.number().positive(),
});
export type StoryboardLayout = z.infer<typeof storyboardLayoutSchema>;

/**
 * One tile per second at most, never more than MAX_TILES, spread evenly over the whole video. The tile height keeps
 * the frame's aspect, rounded to an even number (what JPEG chroma subsampling and ffmpeg's scaler want).
 */
export function storyboardLayout(
  durationSeconds: number,
  frame: { width: number; height: number }
): StoryboardLayout {
  const count = Math.min(MAX_TILES, Math.max(1, Math.ceil(durationSeconds)));
  const height = Math.max(2, Math.round((TILE_WIDTH * frame.height) / frame.width / 2) * 2);

  return {
    tile: { width: TILE_WIDTH, height },
    // A short video gets one row as wide as its tiles, not a row of padding.
    columns: Math.min(MAX_COLUMNS, count),
    count,
    interval: durationSeconds / count,
  };
}

export function spriteSize(layout: StoryboardLayout): { width: number; height: number } {
  return {
    width: layout.columns * layout.tile.width,
    height: Math.ceil(layout.count / layout.columns) * layout.tile.height,
  };
}
