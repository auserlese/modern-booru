import { m } from "~/shared/i18n";

import type { PostCard } from "~/shared/api";

const spaced = (tag: string) => tag.replaceAll("_", " ");

/**
 * What a Post is called in a tab and in a search result: the character and the artist when the tags name them
 * ("rem (re:zero) by someone"), otherwise its number on the Source.
 */
export function postTitle(post: Pick<PostCard, "id" | "artist" | "character">): string {
  const nativeId = post.id.slice(post.id.indexOf(":") + 1);
  const subject = post.character ? spaced(post.character) : m.meta_post({ id: nativeId });

  return post.artist ? m.meta_post_by({ subject, artist: spaced(post.artist) }) : subject;
}
