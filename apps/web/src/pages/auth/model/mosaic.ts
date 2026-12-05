import { safeRatings } from "@unibooru/schemas";

import type { Post } from "~/shared/api";

/** The design's art panel shows 18 thumbnails. */
export const MOSAIC_SIZE = 18;

/**
 * Height over width of each of the 18 slots, fixed so the collage is the same size whether it shows the
 * loading placeholders or the real thumbnails (no layout shift). The mix of tall and squat gives the masonry rhythm.
 */
export const SLOT_RATIOS = [
  1.78, 1.33, 1.6, 1, 2, 1.5, 1.6, 1.33, 1.78, 1, 1.7, 1.5, 2, 1.33, 1.78, 1.6, 1.2, 1.9,
] as const;

const distance = (post: Post, ratio: number) =>
  Math.abs(Math.log(post.height / post.width / ratio));

/** What the collage may show: still images only, since a gif or video thumbnail would not sit still behind a form. */
export const isArtPost = (post: Post) =>
  post.kind === "image" && safeRatings.includes(post.rating);

/**
 * Puts each post in the free slot whose shape fits it best, in list order, so the first (featured) post is always
 * shown. Slots no post reaches stay null and keep their placeholder.
 */
export function fillSlots(posts: readonly Post[]): (Post | null)[] {
  const slots: (Post | null)[] = SLOT_RATIOS.map(() => null);

  for (const post of posts.filter(isArtPost).slice(0, MOSAIC_SIZE)) {
    let best = -1;

    for (const [index, ratio] of SLOT_RATIOS.entries()) {
      if (
        slots[index] === null &&
        (best === -1 || distance(post, ratio) < distance(post, SLOT_RATIOS[best] ?? ratio))
      ) {
        best = index;
      }
    }

    if (best !== -1) {
      slots[best] = post;
    }
  }

  return slots;
}

/** The post the footer credits: the first one the collage shows. */
export const featuredOf = (posts: readonly Post[]): Post | undefined => posts.find(isArtPost);
