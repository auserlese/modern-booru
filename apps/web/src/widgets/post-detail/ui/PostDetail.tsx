import { Dialog } from "@base-ui/react/dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { usePreferences } from "@/entities/account";
import { notesQuery } from "@/entities/note";
import { postQuery } from "@/entities/post";
import { sourcesQuery } from "@/entities/source";
import { Comments } from "@/features/comments";
import { useFavorites } from "@/features/favorites";
import { m } from "@/shared/i18n";
import type { BrowseParams } from "@/shared/lib/routes";
import { useShortcuts } from "@/shared/lib/shortcuts/use-shortcuts";
import { ErrorState } from "@/shared/ui/components/ErrorState";
import { Spinner } from "@/shared/ui/components/Spinner";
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
          className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background outline-none lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:overflow-hidden"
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

          <aside className="flex w-full flex-none flex-col gap-[22px] border-t bg-background px-[18px] pt-5 pb-[60px] lg:w-[340px] lg:overflow-y-auto lg:border-t-0 lg:border-l motion-safe:lg:animate-di-panel motion-safe:*:animate-di-item motion-safe:[&>:nth-child(1)]:[animation-delay:0.08s] motion-safe:[&>:nth-child(2)]:[animation-delay:0.12s] motion-safe:[&>:nth-child(3)]:[animation-delay:0.16s] motion-safe:[&>:nth-child(4)]:[animation-delay:0.2s] motion-safe:[&>:nth-child(5)]:[animation-delay:0.24s] motion-safe:[&>:nth-child(6)]:[animation-delay:0.28s] motion-safe:[&>:nth-child(n+7)]:[animation-delay:0.32s]">
            {post ? (
              <>
                <TitleBlock post={post} />
                <StatsStrip
                  post={post}
                  notes={notesSupported ? (notes.data?.items ?? []) : null}
                />
                <PostActions
                  post={post}
                  supported={source?.capabilities ?? []}
                  sourceName={sourceName}
                  reverseOpen={reverseOpen}
                  onToggleReverse={() => {
                    setReverseOpen(!reverseOpen);
                  }}
                />
                {reverseOpen ? <ReversePanel postId={post.id} /> : null}
                {post.tags.length === 0 ? (
                  <p className="text-muted-foreground">{m.detail_tags_none()}</p>
                ) : (
                  <TagRail
                    source={post.source}
                    sourceName={sourceName}
                    tags={post.tags}
                  />
                )}
                <DetailsList
                  post={post}
                  sourceName={sourceName}
                />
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
                {source ? (
                  <Comments
                    postId={post.id}
                    source={source}
                  />
                ) : null}
              </>
            ) : null}
          </aside>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
