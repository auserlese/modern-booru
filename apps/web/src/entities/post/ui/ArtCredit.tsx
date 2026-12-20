import type { Post, SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";
import { tagLabel } from "~/shared/lib/format";
import { browseHref } from "~/shared/lib/routes";
import { AppLink } from "~/shared/ui/components/app-link";

import { artistOf } from "../model/credited";

const NAMED = 4;

const linkClass =
  "text-muted-foreground underline decoration-border-strong underline-offset-2 hover:text-foreground";

/**
 * Credits Posts shown as an example: each artist by name, linked to their Posts on the board, and a Post whose board
 * does not tag its artist by its page there, where the artist is named.
 */
export function ArtCredit({
  posts,
  sourceName,
}: {
  posts: readonly Post[];
  sourceName: (id: SourceId) => string;
}) {
  const credits = [
    ...new Map(
      posts.map((post) => {
        const artist = artistOf(post);

        return [artist ?? post.id, { post, artist }] as const;
      })
    ).values(),
  ];
  const sources = [...new Set(posts.map((post) => post.source))].map(sourceName);

  if (credits.length === 0) {
    return null;
  }

  return (
    <>
      <span>{m.intro_art_by()}</span>{" "}
      {credits.slice(0, NAMED).map(({ post, artist }, index) => (
        <span key={artist ?? post.id}>
          {index > 0 ? <span>{", "}</span> : null}
          {artist === undefined ? (
            <a
              href={post.pageUrl}
              target="_blank"
              rel="noreferrer"
              className={linkClass}
            >
              {m.intro_art_post({ source: sourceName(post.source), id: post.sourceId })}
            </a>
          ) : (
            <AppLink
              to={browseHref({ source: post.source, q: artist })}
              className={linkClass}
            >
              {tagLabel(artist)}
            </AppLink>
          )}
        </span>
      ))}
      {credits.length > NAMED ? (
        <span>{` ${m.intro_art_more({ count: credits.length - NAMED })}`}</span>
      ) : null}
      <span>{". "}</span>
      <span>{m.intro_art_live({ sources: sources.join(" & ") })}</span>
    </>
  );
}
