import { Dialog } from "@base-ui/react/dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { usePreferences } from "@/entities/account";
import { notesQuery } from "@/entities/note";
import { postQuery } from "@/entities/post";
import { sourcesQuery } from "@/entities/source";
import { CollectionPicker } from "@/features/collection-picker";
import { Comments } from "@/features/comments";
import { useFavorites } from "@/features/favorites";
import { m } from "@/shared/i18n";
import { formatCompact, formatDate } from "@/shared/lib/format";
import type { BrowseParams } from "@/shared/lib/routes";
import { useShortcuts } from "@/shared/lib/shortcuts/use-shortcuts";
import { ErrorState } from "@/shared/ui/components/ErrorState";
import { Spinner } from "@/shared/ui/components/Spinner";
import { PostActions } from "./PostActions";
import { PostStage, type Neighbors } from "./PostStage";
import { MoreFromArtist, SimilarPosts } from "./RelatedPosts";
import { ReversePanel } from "./ReversePanel";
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

/**
 * The detail view: a dialog over the grid, so the grid keeps its place behind it. Focus is trapped and Escape
 * closes it (Base UI Dialog); closing is the caller's navigation.
 */
export function PostDetail({
  postId,
  onClose,
  neighbors,
  onNavigate,
  search,
}: {
  postId: string;
  onClose: () => void;
  /** The Posts before and after this one in the list it was opened from; null where there is none. */
  neighbors: Neighbors;
  onNavigate: (postId: string) => void;
  /** The search behind the detail view, so a tile inside it opens a Post in the same context. */
  search: BrowseParams;
}) {
  const client = useQueryClient();
  const postResult = useQuery(postQuery(client, postId));
  const sources = useQuery(sourcesQuery);
  const post = postResult.data;
  const source = sources.data?.items.find((item) => item.id === (post?.source ?? "danbooru"));
  const sourceName = source?.name ?? "Danbooru";
  const { preferences } = usePreferences();
  const notesSupported = source?.capabilities.includes("notes") ?? false;
  const notes = useQuery(notesQuery(postId, notesSupported));
  const [notesOn, setNotesOn] = useState(preferences.translationNotes);
  const [reverseOpen, setReverseOpen] = useState(false);
  const favorites = useFavorites(post ? [post.id] : []);

  useShortcuts({
    next: () => {
      if (neighbors.next !== null) {
        onNavigate(neighbors.next);
      }
    },
    previous: () => {
      if (neighbors.previous !== null) {
        onNavigate(neighbors.previous);
      }
    },
    notes: () => {
      if (notesSupported && (notes.data?.items.length ?? 0) > 0) {
        setNotesOn(!notesOn);
      }
    },
    favorite: () => {
      if (post) {
        void favorites.toggle(post.id).catch(() => undefined);
      }
    },
  });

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
        <Dialog.Popup
          data-post-detail=""
          className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background outline-none lg:flex-row lg:overflow-hidden"
        >
          <Dialog.Title className="sr-only">
            {post ? m.post_alt({ id: post.sourceId }) : m.detail_loading()}
          </Dialog.Title>

          <div className="flex h-[70vh] min-h-0 flex-none flex-col lg:h-auto lg:flex-1">
            {post ? (
              <PostStage
                post={post}
                notes={notes.data?.items ?? []}
                notesSupported={notesSupported}
                sourceName={sourceName}
                notesOn={notesOn}
                onToggleNotes={() => {
                  setNotesOn(!notesOn);
                }}
                neighbors={neighbors}
                onNavigate={onNavigate}
              />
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
            <h2 className="font-mono text-xs tracking-widest text-primary uppercase">
              {m.detail_info_heading()}
            </h2>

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
                    post={post}
                    supported={source?.capabilities ?? []}
                    sourceName={sourceName}
                    reverseOpen={reverseOpen}
                    onToggleReverse={() => {
                      setReverseOpen(!reverseOpen);
                    }}
                  />
                </section>

                {reverseOpen ? <ReversePanel postId={post.id} /> : null}

                {source ? (
                  <section>
                    <h3 className="mb-2 font-mono text-xs tracking-widest text-muted-foreground uppercase">
                      {m.comments_heading()}
                    </h3>
                    <Comments
                      postId={post.id}
                      source={source}
                    />
                  </section>
                ) : null}

                <section>
                  <h3 className="mb-2 font-mono text-xs tracking-widest text-muted-foreground uppercase">
                    {m.detail_tags_heading()}
                  </h3>
                  {post.tags.length === 0 ? (
                    <p className="text-muted-foreground">{m.detail_tags_none()}</p>
                  ) : (
                    <TagRail
                      source={post.source}
                      sourceName={sourceName}
                      tags={post.tags}
                    />
                  )}
                </section>

                <SimilarPosts
                  post={post}
                  supported={source?.capabilities.includes("similar") ?? false}
                  sourceName={sourceName}
                  search={search}
                />
                <MoreFromArtist
                  post={post}
                  sourceName={sourceName}
                  search={search}
                />
              </>
            ) : null}
          </aside>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
