import type { Storyboard } from "~/shared/api";

export type StoryboardReady = Extract<Storyboard, { status: "ready" }>;

/** The sprite is used only once it is ready and has finished loading, so a hover never paints an empty frame. */
export function readyStoryboard(
  answer: Storyboard | undefined,
  loadedSprite: string | null
): StoryboardReady | null {
  return answer?.status === "ready" && answer.sprite.url === loadedSprite ? answer : null;
}

/** The frame for second `at` is tile `min(count - 1, floor(at / interval))`. */
export function tileIndex({ interval, count }: StoryboardReady, at: number): number {
  return Math.max(0, Math.min(count - 1, Math.floor(at / interval)));
}

/** Draws tile `tileIndex(at)` of the sprite into a box `width` wide, whose height follows the tile's aspect. */
export function tileStyle(storyboard: StoryboardReady, at: number, width: number) {
  const { tile, columns, count, sprite } = storyboard;
  const scale = width / tile.width;
  const height = tile.height * scale;
  const index = tileIndex(storyboard, at);
  const rows = Math.ceil(count / columns);

  return {
    width,
    height,
    backgroundImage: `url("${sprite.url}")`,
    backgroundSize: `${columns * width}px ${rows * height}px`,
    backgroundPosition: `${-(index % columns) * width}px ${-Math.floor(index / columns) * height}px`,
  };
}
