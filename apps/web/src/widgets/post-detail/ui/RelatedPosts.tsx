import { useQuery } from "@tanstack/react-query";

import { PostThumb, moreFromArtistQuery, similarQuery } from "@/entities/post";
import type { Post } from "@/shared/api";
import { m } from "@/shared/i18n";
import type { BrowseParams } from "@/shared/lib/routes";
import { ErrorState } from "@/shared/ui/components/ErrorState";
import { Spinner } from "@/shared/ui/components/Spinner";
import { cn } from "@/shared/lib/cn";
import { sectionTitle } from "@/shared/ui/components/section-title";

function Grid({
  posts,
  search,
  testId,
}: {
  posts: readonly Post[];
  search: BrowseParams;
  testId: string;
}) {
  return (
    <ul
      data-testid={testId}
      className="grid grid-cols-3 gap-1.5"
    >
      {posts.map((post) => (
        <li
          key={post.id}
          className="aspect-square min-w-0"
        >
          <PostThumb
            post={post}
            search={search}
            tileWidth={110}
            replace
          />
        </li>
      ))}
    </ul>
  );
}

const heading = cn(sectionTitle, "mb-2");

/** Posts that share the rarest tags of this one. Disabled, with the reason, on a Source that cannot. */
export function SimilarPosts({
  post,
  supported,
  sourceName,
  search,
}: {
  post: Post;
  supported: boolean;
  sourceName: string;
  search: BrowseParams;
}) {
  const similar = useQuery({ ...similarQuery(post.id), enabled: supported });

  return (
    <section aria-labelledby="similar-heading">
      <h3
        id="similar-heading"
        className={heading}
      >
        {m.similar_heading()}
      </h3>
      {!supported ? (
        <p className="text-sm text-muted-foreground">
          {m.capability_unsupported({ source: sourceName })}
        </p>
      ) : similar.isPending ? (
        <Spinner label={m.similar_loading()} />
      ) : similar.isError ? (
        <ErrorState
          error={similar.error}
          sourceName={sourceName}
          onRetry={() => void similar.refetch()}
        />
      ) : similar.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{m.similar_none()}</p>
      ) : (
        <>
          <p className="mb-2 text-xs text-muted-foreground">{m.similar_by_tags()}</p>
          <Grid
            posts={similar.data.items.map((item) => item.post)}
            search={search}
            testId="similar-grid"
          />
        </>
      )}
    </section>
  );
}

export function MoreFromArtist({
  post,
  sourceName,
  search,
}: {
  post: Post;
  sourceName: string;
  search: BrowseParams;
}) {
  const more = useQuery(moreFromArtistQuery(post.id));
  const artist = more.data?.artist ?? post.tags.find((tag) => tag.category === "artist")?.name;

  return (
    <section aria-labelledby="more-heading">
      <h3
        id="more-heading"
        className={heading}
      >
        {artist
          ? m.more_from_artist({ artist: artist.replaceAll("_", " ") })
          : m.more_from_artist_none_heading()}
      </h3>
      {more.isPending ? (
        <Spinner label={m.similar_loading()} />
      ) : more.isError ? (
        <ErrorState
          error={more.error}
          sourceName={sourceName}
          onRetry={() => void more.refetch()}
        />
      ) : more.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {more.data.artist ? m.more_from_artist_empty() : m.more_from_artist_no_artist()}
        </p>
      ) : (
        <Grid
          posts={more.data.items}
          search={search}
          testId="more-grid"
        />
      )}
    </section>
  );
}
