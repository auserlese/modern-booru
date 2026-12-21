import { Dialog } from "@base-ui/react/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { usePreferences } from "~/entities/account";
import { loadedPostOf, postDetailQuery, preloadPostMedia } from "~/entities/post";
import { Comments } from "~/features/comments";
import { useFavorites } from "~/features/favorites";
import {
  ErrorStateWatch,
  markNeighborStep,
  trackPostClose,
  trackPostView,
  useCapture,
  useRetryClick,
} from "~/shared/analytics";
import { m } from "~/shared/i18n";
import { useShortcuts } from "~/shared/lib/shortcuts/use-shortcuts";
import { ErrorBoundary } from "~/shared/ui/components/ErrorBoundary";
import { Spinner } from "~/shared/ui/components/Spinner";
import { usePostDetail } from "../model/use-post-detail";
import { useSourceLink } from "../model/use-source-link";
import { InfoSheet } from "./InfoSheet";
import { PostActions } from "./PostActions";
import { PostDetailError } from "./PostDetailError";
import { DetailsList, DetailsSkeleton, HeaderSkeleton, StatsStrip, TitleBlock } from "./PostInfo";
import { PostStage, type Neighbors } from "./PostStage";
import { MoreFromArtist, SimilarPosts } from "./RelatedPosts";
import { ReversePanel } from "./ReversePanel";
import { TagRail, TagRailSkeleton } from "./TagRail";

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
  const client = useQueryClient();
  const postResult = usePostDetail(postId);
  const post = postResult.data?.post;
  const capabilities = postResult.data?.capabilities ?? [];
  const notes = postResult.data?.notes?.items ?? [];
  const link = useSourceLink(postId, post?.pageUrl);
  const { source, sourceName } = link;
  // The answer failed: the grid's copy of the Post, if there is one, keeps the image on stage under the error.
  const failed = post === undefined && postResult.isError;
  const stand = failed ? loadedPostOf(client, postId) : undefined;
  const { preferences } = usePreferences();
  const capture = useCapture();
  const trackRetry = useRetryClick(postResult.error);
  const viewedId = post?.id;
  const viewedSource = post?.source;
  const [settledId, setSettledId] = useState<string | null>(null);
  const imageReady =
    post !== undefined &&
    !postResult.isPlaceholderData &&
    (post.kind !== "image" || settledId === post.id);

  // Once per post, when its own data is in: the grid's copy that stands in first, and a hydration pass, do not count.
  const viewReady = !postResult.isPlaceholderData;

  useEffect(() => {
    if (viewReady && viewedId !== undefined && viewedSource !== undefined) {
      trackPostView(capture, viewedId, viewedSource);
    }
  }, [capture, viewReady, viewedId, viewedSource]);

  const step = (target: string, method: "button" | "key" | "swipe") => {
    if (viewedSource !== undefined) {
      capture("post:post_navigate", {
        source_id: viewedSource,
        direction: target === neighbors.next ? "next" : "previous",
        method,
      });
    }

    markNeighborStep();
    onNavigate(target);
  };

  useEffect(() => {
    if (!imageReady) {
      return undefined;
    }

    const targets = [neighbors.next, neighbors.previous].filter((id): id is string => id !== null);

    if (targets.length === 0) {
      return undefined;
    }

    let cancelled = false;

    void (async () => {
      for (const neighborId of targets) {
        if (cancelled) {
          return;
        }

        const query = postDetailQuery(client, neighborId);

        try {
          // Sequential: warm `next` before `previous` so stepping forward is never slowed down.
          // oxlint-disable-next-line no-await-in-loop
          await client.prefetchQuery(query);
        } catch {
          continue;
        }

        if (cancelled) {
          return;
        }

        const detail = client.getQueryData(query.queryKey);

        if (detail) {
          preloadPostMedia(detail.post);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [client, imageReady, neighbors.next, neighbors.previous]);
  const notesSupported = capabilities.includes("notes");
  const [notesOn, setNotesOn] = useState(preferences.translationNotes);
  const [reverseOpen, setReverseOpen] = useState(false);
  // The grid's copy of the Post stands in first; the Favorite is read once the answer that carries it is here.
  const favorites = useFavorites(post && !postResult.isPlaceholderData ? [post.id] : []);

  useShortcuts({
    next: () => {
      if (neighbors.next !== null) {
        step(neighbors.next, "key");
      }
    },
    previous: () => {
      if (neighbors.previous !== null) {
        step(neighbors.previous, "key");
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
          trackPostClose(capture, viewedSource);
          onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/70" />
        <Dialog.Popup
          data-post-detail=""
          className="fixed inset-0 z-50 flex flex-col overflow-hidden outline-none lg:grid lg:grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_340px] lg:overflow-hidden"
        >
          <Dialog.Title className="sr-only">
            {post ? m.post_alt({ id: post.sourceId }) : m.detail_loading()}
          </Dialog.Title>

          <div className="relative flex min-h-0 flex-1 flex-col lg:contents">
            <div className="flex min-h-0 flex-1 flex-col lg:col-start-1 lg:row-start-1">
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
                    onNavigate={step}
                    onImageLoad={() => {
                      if (!postResult.isPlaceholderData) {
                        setSettledId(post.id);
                      }
                    }}
                  />
                </ErrorBoundary>
              ) : failed ? (
                stand ? (
                  <ErrorBoundary
                    sourceName={sourceName}
                    resetKey={postId}
                    className="m-auto"
                  >
                    <PostStage
                      post={stand}
                      notes={[]}
                      notesSupported={false}
                      sourceName={sourceName}
                      notesOn={false}
                      onToggleNotes={() => undefined}
                      neighbors={neighbors}
                      onNavigate={onNavigate}
                    />
                  </ErrorBoundary>
                ) : (
                  <div className="m-auto font-mono text-[11px] text-muted-foreground">
                    {`#${postId.slice(postId.indexOf(":") + 1)}`}
                  </div>
                )
              ) : (
                <Spinner label={m.detail_loading()} />
              )}
            </div>

            {failed ? (
              <>
                <ErrorStateWatch error={postResult.error} />
                <PostDetailError
                  error={postResult.error}
                  sourceName={sourceName}
                  sourceUrl={link.url}
                  onRetry={() => {
                    trackRetry();
                    void postResult.refetch();
                  }}
                  retrying={postResult.isFetching}
                  onClose={onClose}
                />
              </>
            ) : (
              <InfoSheet>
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
                        key={post.id}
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
                        <TagRailSkeleton />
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
                        <DetailsSkeleton />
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
                ) : (
                  <>
                    <HeaderSkeleton />
                    <TagRailSkeleton />
                    <DetailsSkeleton />
                  </>
                )}
              </InfoSheet>
            )}
          </div>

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
