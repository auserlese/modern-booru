import type { PostCard, SourceId, TasteGroup, TasteProfile } from "~/shared/api";
import { m } from "~/shared/i18n";
import { tagLabel } from "~/shared/lib/format";
import { tastePostHref } from "~/shared/lib/routes";

export const GROUPS = [
  { key: "character", title: m.taste_group_character },
  { key: "artist", title: m.taste_group_artist },
  { key: "copyright", title: m.taste_group_copyright },
  { key: "general", title: m.taste_group_general },
] as const satisfies readonly { key: TasteGroup; title: () => string }[];

/** The window "lately" looks at; the API reads the same number from the schemas. */
export const RISING_DAYS = 30;

export type ProfileProps = { taste: TasteProfile; source: SourceId; sourceName: string };

/** What the sections need to draw a name: its Favorites, and where a Post opens. */
export type View = {
  source: SourceId;
  /** The Favorites that carry a tag (or an `a|b` pair), newest first; the first is its picture. */
  postsOf: (key: string) => PostCard[];
  hrefFor: (postId: string) => string;
};

/** Resolves the ids the profile names to the Posts it ships, leaving out any the Account's Blacklist covers. */
export function viewOf(
  taste: TasteProfile,
  source: SourceId
): { view: View; recent: PostCard[]; shelfIds: string[] } {
  const byId = new Map(taste.shelf.map((post) => [post.id, post]));
  const shown = (id: string) => {
    const post = byId.get(id);

    return post?.blacklistedBy === null ? [post] : [];
  };

  return {
    view: {
      source,
      postsOf: (key) => (taste.covers[key] ?? []).flatMap(shown),
      hrefFor: (postId) => tastePostHref(postId, source),
    },
    recent: taste.recent.flatMap(shown),
    shelfIds: taste.shelf.map((post) => post.id),
  };
}

/** How wide the liking runs, in a sentence. */
export const focusSentence = (focus: number): string =>
  focus >= 0.55
    ? m.taste_focus_narrow()
    : focus >= 0.4
      ? m.taste_focus_balanced()
      : m.taste_focus_wide();

/** How many tiles fill a four-column wall with no gap: one large (2x2) beside four small, then rows of four. */
export const wallSize = (count: number): number =>
  count >= 9 ? 9 : count >= 5 ? 5 : Math.min(count, 4);

/** A voice actor's name without the ending that says so, since the section already does. */
export const voiceActorName = (name: string): string =>
  tagLabel(name).replace(/ \(voice actor\)$/, "");
