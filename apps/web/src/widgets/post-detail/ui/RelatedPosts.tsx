import { useQuery } from "@tanstack/react-query";

import { PostThumb, moreFromArtistQuery, similarQuery } from "~/entities/post";
import type { Post } from "~/shared/api";
import { m } from "~/shared/i18n";
import { EmptyState } from "~/shared/ui/components/EmptyState";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { useNearViewport } from "~/shared/lib/use-near-viewport";
import { SectionHead } from "~/shared/ui/components/SectionHead";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

const GRID_CAP = 8;

/** The tiles' place while they are not here yet: the same grid, so what arrives does not move what is under it. */
function GridSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
    >
      <ul
        aria-hidden
        className="grid grid-cols-4 gap-1"
      >
        {Array.from({ length: GRID_CAP }, (_, index) => (
          <li
            key={index}
            className="aspect-square min-w-0"
          >
            <Skeleton className="size-full rounded-[6px]" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Grid({
  posts,
  hrefFor,
  testId,
}: {
  posts: readonly Post[];
  hrefFor: (postId: string) => string;
  testId: string;
}) {
  return (
    <ul
      data-testid={testId}
      className="grid grid-cols-4 gap-1"
    >
      {posts.slice(0, GRID_CAP).map((post) => (
        <li
          key={post.id}
          className="aspect-square min-w-0"
        >
          <PostThumb
            post={post}
            to={hrefFor(post.id)}
            tileWidth={72}
            replace
          />
        </li>
      ))}
    </ul>
  );
}

/** Posts that share the rarest tags of this one. Disabled, with the reason, on a Source that cannot. */
export function SimilarPosts({
  post,
  supported,
  sourceName,
  hrefFor,
}: {
  post: Post;
  supported: boolean;
  sourceName: string;
  hrefFor: (postId: string) => string;
}) {
  // Below the fold: asked for when the reader is about to get here, not when the Post opens.
  const { ref, near } = useNearViewport<HTMLElement>();
  const similar = useQuery({ ...similarQuery(post.id), enabled: supported && near });

  return (
    <section
      ref={ref}
      aria-labelledby="similar-heading"
    >
      <SectionHead
        id="similar-heading"
        title={m.similar_heading()}
        aside={supported && (similar.data?.items.length ?? 0) > 0 ? m.similar_by_tags() : undefined}
      />
      {!supported ? (
        <p className="text-sm text-muted-foreground">
          {m.capability_unsupported({ source: sourceName })}
        </p>
      ) : similar.isPending ? (
        <GridSkeleton label={m.similar_loading()} />
      ) : similar.isError ? (
        <ErrorState
          error={similar.error}
          sourceName={sourceName}
          onRetry={() => void similar.refetch()}
        />
      ) : similar.data.items.length === 0 ? (
        <EmptyState
          compact
          title={m.similar_none()}
        />
      ) : (
        <>
          <Grid
            posts={similar.data.items.map((item) => item.post)}
            hrefFor={hrefFor}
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
  hrefFor,
}: {
  post: Post;
  sourceName: string;
  hrefFor: (postId: string) => string;
}) {
  const { ref, near } = useNearViewport<HTMLElement>();
  const more = useQuery({ ...moreFromArtistQuery(post.id), enabled: near });
  const artist = more.data?.artist ?? post.tags.find((tag) => tag.category === "artist")?.name;

  return (
    <section
      ref={ref}
      aria-labelledby="more-heading"
    >
      <SectionHead
        id="more-heading"
        title={
          artist
            ? m.more_from_artist({ artist: artist.replaceAll("_", " ") })
            : m.more_from_artist_none_heading()
        }
        aside={
          more.data && more.data.items.length > 0
            ? Math.min(more.data.items.length, GRID_CAP)
            : undefined
        }
      />
      {more.isPending ? (
        <GridSkeleton label={m.similar_loading()} />
      ) : more.isError ? (
        <ErrorState
          error={more.error}
          sourceName={sourceName}
          onRetry={() => void more.refetch()}
        />
      ) : more.data.items.length === 0 ? (
        <EmptyState
          compact
          title={more.data.artist ? m.more_from_artist_empty() : m.more_from_artist_no_artist()}
        />
      ) : (
        <Grid
          posts={more.data.items}
          hrefFor={hrefFor}
          testId="more-grid"
        />
      )}
    </section>
  );
}
