import { Fragment } from "react";

import type { Post, SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";
import { tagLabel } from "~/shared/lib/format";
import { browseHref } from "~/shared/lib/routes";
import { AppLink } from "~/shared/ui/components/app-link";

import { artistOf } from "../model/credited";

const NAMED = 4;

/** Names the artists behind Posts shown as an example, each a link to their Posts on the board they came from. */
export function ArtCredit({
  posts,
  sourceName,
}: {
  posts: readonly Post[];
  sourceName: (id: SourceId) => string;
}) {
  const artists = [
    ...new Map(
      posts.flatMap((post) => {
        const artist = artistOf(post);

        return artist === undefined ? [] : [[artist, post.source] as const];
      })
    ),
  ];
  const sources = [...new Set(posts.map((post) => post.source))].map(sourceName);

  if (artists.length === 0) {
    return null;
  }

  return (
    <>
      {m.intro_art_by()}{" "}
      {artists.slice(0, NAMED).map(([artist, source], index) => (
        <Fragment key={artist}>
          {index > 0 ? ", " : null}
          <AppLink
            to={browseHref({ source, q: artist })}
            className="text-muted-foreground underline decoration-border-strong underline-offset-2 hover:text-foreground"
          >
            {tagLabel(artist)}
          </AppLink>
        </Fragment>
      ))}
      {artists.length > NAMED ? ` ${m.intro_art_more({ count: artists.length - NAMED })}` : null}
      {". "}
      {m.intro_art_live({ sources: sources.join(" & ") })}
    </>
  );
}
