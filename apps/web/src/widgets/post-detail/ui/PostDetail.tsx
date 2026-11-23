import { Dialog } from "@base-ui/react/dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { BlurCover, HeartIcon, PostMedia, postQuery } from "@/entities/post";
import { sourcesQuery } from "@/entities/source";
import { CollectionPicker } from "@/features/collection-picker";
import { useFavorites } from "@/features/favorites";
import type { Post } from "@/shared/api";
import { m } from "@/shared/i18n";
import { formatCompact, formatDate } from "@/shared/lib/format";
import { ErrorState } from "@/shared/ui/components/ErrorState";
import { Spinner } from "@/shared/ui/components/Spinner";
import { Button } from "@/shared/ui/primitives/button";

import { PostActions } from "./PostActions";
import { TagRail } from "./TagRail";

const ratingLabel = { g: m.rating_g, s: m.rating_s, q: m.rating_q, e: m.rating_e };

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-mono text-xs">{children}</dd>
    </div>
  );
}

function Stage({ post }: { post: Post }) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-2 p-4">
      <BlurCover term={post.blacklistedBy}>
        <PostMedia
          post={post}
          variant="detail"
        />
      </BlurCover>
    </div>
  );
}

/**
 * The detail view: a dialog over the grid, so the grid keeps its place behind it. Focus is trapped and Escape
 * closes it (Base UI Dialog); closing is the caller's navigation.
 */
export function PostDetail({ postId, onClose }: { postId: string; onClose: () => void }) {
  const client = useQueryClient();
  const postResult = useQuery(postQuery(client, postId));
  const sources = useQuery(sourcesQuery);
  const post = postResult.data;
  const favorites = useFavorites(post ? [post.id] : []);
  const source = sources.data?.items.find((item) => item.id === (post?.source ?? "danbooru"));
  const sourceName = source?.name ?? "Danbooru";

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/70" />
        <Dialog.Popup className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background outline-none lg:flex-row lg:overflow-hidden">
          <Dialog.Title className="sr-only">
            {post ? m.post_alt({ id: post.sourceId }) : m.detail_loading()}
          </Dialog.Title>

          <div className="flex h-[70vh] min-h-0 flex-none flex-col lg:h-auto lg:flex-1">
            {post ? (
              <Stage post={post} />
            ) : postResult.isError ? (
              <ErrorState
                error={postResult.error}
                sourceName={sourceName}
                onRetry={() => void postResult.refetch()}
              />
            ) : (
              <Spinner label={m.detail_loading()} />
            )}
          </div>

          <aside className="flex w-full flex-none flex-col gap-5 border-t bg-card p-4 lg:w-[360px] lg:overflow-y-auto lg:border-t-0 lg:border-l">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-mono text-xs tracking-widest text-primary uppercase">
                {m.detail_info_heading()}
              </h2>
              <Dialog.Close
                render={
                  <Button
                    variant="outline"
                    size="sm"
                  />
                }
              >
                {m.detail_close()}
              </Dialog.Close>
            </div>

            {post ? (
              <>
                <dl className="space-y-1.5 text-sm">
                  <Fact label={m.detail_info_source()}>{sourceName}</Fact>
                  <Fact label={m.detail_info_rating()}>{ratingLabel[post.rating]()}</Fact>
                  <Fact label={m.detail_info_score()}>{formatCompact(post.score)}</Fact>
                  {post.favCount === null ? null : (
                    <Fact label={m.detail_info_favorites()}>{formatCompact(post.favCount)}</Fact>
                  )}
                  <Fact label={m.detail_info_size()}>
                    {m.detail_info_size_value({ width: post.width, height: post.height })}
                  </Fact>
                  <Fact label={m.detail_info_posted()}>{formatDate(post.createdAt)}</Fact>
                </dl>

                <div className="flex flex-col gap-1 text-sm">
                  <a
                    href={post.pageUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-primary hover:underline"
                  >
                    {m.detail_open_on_source({ source: sourceName })}
                  </a>
                  {post.originUrl ? (
                    <a
                      href={post.originUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-primary hover:underline"
                    >
                      {m.detail_open_origin()}
                    </a>
                  ) : null}
                </div>

                <section className="flex flex-col gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    aria-pressed={favorites.isFavorite(post.id)}
                    className="w-fit gap-1.5 aria-pressed:border-primary aria-pressed:text-primary"
                    onClick={() => void favorites.toggle(post.id).catch(() => undefined)}
                  >
                    <HeartIcon filled={favorites.isFavorite(post.id)} />
                    {favorites.isFavorite(post.id) ? m.favorite_remove() : m.favorite_add()}
                  </Button>
                  <h3 className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
                    {m.picker_open()}
                  </h3>
                  <CollectionPicker postId={post.id} />
                </section>

                <section>
                  <h3 className="mb-2 font-mono text-xs tracking-widest text-muted-foreground uppercase">
                    {m.detail_actions_heading()}
                  </h3>
                  <PostActions
                    supported={source?.capabilities ?? []}
                    sourceName={sourceName}
                  />
                </section>

                <section>
                  <h3 className="mb-2 font-mono text-xs tracking-widest text-muted-foreground uppercase">
                    {m.detail_tags_heading()}
                  </h3>
                  {post.tags.length === 0 ? (
                    <p className="text-muted-foreground">{m.detail_tags_none()}</p>
                  ) : (
                    <TagRail
                      source={post.source}
                      tags={post.tags}
                    />
                  )}
                </section>
              </>
            ) : null}
          </aside>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
