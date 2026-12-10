import type { Rating } from "~/shared/api";

/** Spread on the element that wraps a post's pixels. Session replay blocks it unless the rating is "g". */
export const ratingAttribute = (rating: Rating | null) => ({ "data-rating": rating ?? "unknown" });
