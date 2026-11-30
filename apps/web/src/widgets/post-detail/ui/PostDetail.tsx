import { Dialog } from "@base-ui/react/dialog";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { usePreferences } from "~/entities/account";
import { sourcesQuery } from "~/entities/source";
import { Comments } from "~/features/comments";
import { useFavorites } from "~/features/favorites";
import { m } from "~/shared/i18n";
import { useShortcuts } from "~/shared/lib/shortcuts/use-shortcuts";
import { ErrorBoundary } from "~/shared/ui/components/ErrorBoundary";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { Spinner } from "~/shared/ui/components/Spinner";
import { Skeleton } from "~/shared/ui/primitives/skeleton";
import { usePostDetail } from "../model/use-post-detail";
import { PostActions } from "./PostActions";
import { DetailsList, StatsStrip, TitleBlock } from "./PostInfo";
import { PostStage, type Neighbors } from "./PostStage";
import { MoreFromArtist, SimilarPosts } from "./RelatedPosts";
import { ReversePanel } from "./ReversePanel";
import { TagRail } from "./TagRail";

/**
 * The detail view: a dialog over the grid, so the grid keeps its place behind it. Focus is trapped and Escape
 * closes it (Base UI Dialog); closing is the caller's navigation.
 */
export function PostDetail({
  postId,
  onClose,
  neighbors,
  onNavigate,
  hrefFor,
  footer,
}: {
  postId: string;
  onClose: () => void;
  /** The Posts before and after this one in the list it was opened from; null where there is none. */
  neighbors: Neighbors;
  onNavigate: (postId: string) => void;
  /** The list's own URL for a Post, so a similar or more-from tile opens over that list rather than over Browse. */
  hrefFor: (postId: string) => string;
  /** Extra content in a full-width row at the bottom of the dialog (the Pool strip). */
  footer?: React.ReactNode;
}) {
  const postResult = usePostDetail(postId);
  const sources = useQuery(sourcesQuery);
  const post = postResult.data?.post;
  const capabilities = postResult.data?.capabilities ?? [];
  const notes = postResult.data?.notes?.items ?? [];
  const source = sources.data?.items.find((item) => item.id === (post?.source ?? "danbooru"));
  const sourceName = source?.name ?? "Danbooru";
  const { preferences } = usePreferences();
  const notesSupported = capabilities.includes("notes");
  const [notesOn, setNotesOn] = useState(preferences.translationNotes);
  const [reverseOpen, setReverseOpen] = useState(false);
  // The grid's copy of the Post stands in first; the Favorite is read once the answer that carries it is here.
  const favorites = useFavorites(post && !postResult.isPlaceholderData ? [post.id] : []);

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
      if (notesSupported && notes.length > 0) {
        setNotesOn(!notesOn);
      }
    },
    favorite: () => {
      if (post) {
        void favorites.toggle(post.id);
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
          className="fixed inset-0 z-50 flex flex-col overflow-y-auto outline-none lg:grid lg:grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_340px] lg:overflow-hidden"
        >
          <Dialog.Title className="sr-only">
            {post ? m.post_alt({ id: post.sourceId }) : m.detail_loading()}
          </Dialog.Title>

          <div className="flex h-[70vh] min-h-0 flex-none flex-col lg:col-start-1 lg:row-start-1 lg:h-auto lg:flex-1">
            {post ? (
              <ErrorBoundary
                sourceName={sourceName}
                resetKey={post.id}
                className="m-auto"
              >
                <PostStage
                  post={post}
                  notes={notes}
                  notesSupported={notesSupported}
                  sourceName={sourceName}
                  notesOn={notesOn}
                  onToggleNotes={() => {
                    setNotesOn(!notesOn);
                  }}
                  neighbors={neighbors}
                  onNavigate={onNavigate}
                />
              </ErrorBoundary>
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

          <aside className="flex w-full flex-none flex-col gap-[22px] border-t bg-background px-[18px] pt-5 pb-[60px] lg:col-start-2 lg:row-start-1 lg:w-[340px] lg:overflow-y-auto lg:border-t-0 lg:border-l motion-safe:lg:animate-di-panel motion-safe:*:animate-di-item motion-safe:[&>:nth-child(1)]:[animation-delay:0.08s] motion-safe:[&>:nth-child(2)]:[animation-delay:0.12s] motion-safe:[&>:nth-child(3)]:[animation-delay:0.16s] motion-safe:[&>:nth-child(4)]:[animation-delay:0.2s] motion-safe:[&>:nth-child(5)]:[animation-delay:0.24s] motion-safe:[&>:nth-child(6)]:[animation-delay:0.28s] motion-safe:[&>:nth-child(n+7)]:[animation-delay:0.32s]">
            {post ? (
              <>
                <ErrorBoundary
                  sourceName={sourceName}
                  resetKey={post.id}
                >
                  <TitleBlock post={post} />
                  <StatsStrip
                    post={post}
                    notes={notesSupported ? notes : null}
                  />
                </ErrorBoundary>
                <ErrorBoundary
                  sourceName={sourceName}
                  resetKey={post.id}
                >
                  <PostActions
                    post={post}
                    supported={capabilities}
                    sourceName={sourceName}
                  ready={!postResult.isPlaceholderData}
                    reverseOpen={reverseOpen}
                    onToggleReverse={() => {
                      setReverseOpen(!reverseOpen);
                    }}
                  />
                </ErrorBoundary>
                <ErrorBoundary
                  sourceName={sourceName}
                  resetKey={post.id}
                >
                  {reverseOpen ? <ReversePanel postId={post.id} /> : null}
                </ErrorBoundary>
                <ErrorBoundary
                  sourceName={sourceName}
                  resetKey={post.id}
                >
                  {postResult.isPlaceholderData ? (
                    <Skeleton
                      aria-hidden
                      className="h-32 w-full rounded-md"
                    />
                  ) : post.tags.length === 0 ? (
                    <p className="text-muted-foreground">{m.detail_tags_none()}</p>
                  ) : (
                    <TagRail
                      source={post.source}
                      sourceName={sourceName}
                      tags={post.tags}
                    />
                  )}
                </ErrorBoundary>
                <ErrorBoundary
                  sourceName={sourceName}
                  resetKey={post.id}
                >
                  {postResult.isPlaceholderData ? (
                    <Skeleton
                      aria-hidden
                      className="h-44 w-full rounded-md"
                    />
                  ) : (
                    <DetailsList
                      post={post}
                      sourceName={sourceName}
                    />
                  )}
                </ErrorBoundary>
                <ErrorBoundary
                  sourceName={sourceName}
                  resetKey={post.id}
                >
                  <SimilarPosts
                    post={post}
                    supported={capabilities.includes("similar")}
                    sourceName={sourceName}
                    hrefFor={hrefFor}
                  />
                </ErrorBoundary>
                <ErrorBoundary
                  sourceName={sourceName}
                  resetKey={post.id}
                >
                  <MoreFromArtist
                    post={post}
                    sourceName={sourceName}
                    hrefFor={hrefFor}
                  />
                </ErrorBoundary>
                <ErrorBoundary
                  sourceName={sourceName}
                  resetKey={post.id}
                >
                  {source ? (
                    <Comments
                      key={post.id}
                      postId={post.id}
                      source={source}
                    />
                  ) : null}
                </ErrorBoundary>
              </>
            ) : null}
          </aside>

          {footer ? (
            <div className="sticky bottom-0 z-10 bg-background lg:static lg:col-span-2 lg:row-start-2">
              <ErrorBoundary
                sourceName={sourceName}
                resetKey={postId}
              >
                {footer}
              </ErrorBoundary>
            </div>
          ) : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
