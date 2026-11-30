import type { Storyboard } from "~/shared/api";

export type StoryboardReady = Extract<Storyboard, { status: "ready" }>;

/** Where the scrub preview gets its picture: the prebuilt sprite, or the live second video that is always there to fall back on. */
export type PreviewSource =
  | { kind: "sprite"; storyboard: StoryboardReady }
  | { kind: "video"; src: string; aspect: number };

/** The sprite is used only once it is ready and has finished loading, so a hover never paints an empty frame. */
export function previewSource(
  answer: Storyboard | undefined,
  loadedSprite: string | null,
  video: { src: string; aspect: number }
): PreviewSource {
  return answer?.status === "ready" && answer.sprite.url === loadedSprite
    ? { kind: "sprite", storyboard: answer }
    : { kind: "video", ...video };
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
