import { Dialog } from "@base-ui/react/dialog";
import { LuChevronLeft, LuChevronRight, LuX } from "react-icons/lu";

import { usePreferences } from "~/entities/account";
import { NoteOverlay } from "~/entities/note";
import { BlurCover, PostImage, PostMedia, previewOf } from "~/entities/post";
import { ZoomStage } from "~/features/zoom-stage";
import type { Note, Post } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { Tip } from "~/shared/ui/components/Tip";

export type Neighbors = { previous: string | null; next: string | null };

const glass = "border bg-background/60 backdrop-blur-lg";

function Arrow({
  side,
  target,
  onNavigate,
}: {
  side: "previous" | "next";
  target: string | null;
  onNavigate: (id: string, method: "button" | "swipe") => void;
}) {
  const label = side === "previous" ? m.detail_previous() : m.detail_next();

  return (
    <Tip
      label={target === null ? m.detail_no_neighbor() : label}
      align={side === "previous" ? "start" : "end"}
    >
      <button
        type="button"
        data-attr={`post-${side === "previous" ? "prev" : "next"}`}
        aria-label={label}
        aria-disabled={target === null}
        onClick={() => {
          if (target !== null) {
            onNavigate(target, "button");
          }
        }}
        className={cn(
          side === "previous" ? "col-start-1" : "col-start-3",
          glass,
          "max-lg:hidden row-start-2 inline-flex h-18 w-9 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-30 aria-disabled:hover:bg-background/60 aria-disabled:hover:text-muted-foreground"
        )}
      >
        {side === "previous" ? <LuChevronLeft /> : <LuChevronRight />}
      </button>
    </Tip>
  );
}

/**
 * The stage of the detail view: the image under a zoom stage with translation notes drawn over it, a heads-up
 * display (close, id, size, notes toggle) and arrows to the neighbouring Posts. Video and gif keep their own player.
 */
export function PostStage({
  post,
  notes,
  notesSupported,
  sourceName,
  notesOn,
  onToggleNotes,
  neighbors,
  onNavigate,
  onImageLoad,
}: {
  post: Post;
  notes: readonly Note[];
  notesSupported: boolean;
  sourceName: string;
  notesOn: boolean;
  onToggleNotes: () => void;
  neighbors: Neighbors;
  onNavigate: (id: string, method: "button" | "swipe") => void;
  onImageLoad?: () => void;
}) {
  const { preferences } = usePreferences();
  const notesTitle = !notesSupported
    ? m.capability_unsupported({ source: sourceName })
    : notes.length === 0
      ? m.notes_none()
      : undefined;

  return (
    <div className="grid min-h-0 min-w-0 flex-1 max-lg:grid-cols-[minmax(0,1fr)] grid-cols-[52px_minmax(0,1fr)_52px] grid-rows-[auto_minmax(0,1fr)] items-center justify-items-center gap-x-2 gap-y-3 bg-stage/70 backdrop-blur-sm px-3.5 pt-3.5 pb-5 max-lg:px-0 max-lg:pt-[calc(0.875rem+env(safe-area-inset-top))] max-lg:pb-9">
      <div className="col-span-full flex h-8 items-center gap-2 justify-self-stretch max-lg:px-3.5 font-mono text-[11px] text-muted-foreground">
        <Tip label={m.detail_close()}>
          <Dialog.Close
            data-attr="post-close"
            aria-label={m.detail_close()}
            className={cn(
              glass,
              "inline-flex size-8 items-center justify-center rounded-md text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            )}
          >
            <LuX />
          </Dialog.Close>
        </Tip>
        <span>{`#${post.sourceId}`}</span>
        <span aria-hidden>·</span>
        <span>{m.detail_info_size_value({ width: post.width, height: post.height })}</span>
        <Tip label={notesTitle ?? m.notes_tip()}>
          <button
            type="button"
            aria-pressed={notesOn}
            aria-disabled={!notesSupported || notes.length === 0}
            onClick={() => {
              if (notesSupported && notes.length > 0) {
                onToggleNotes();
              }
            }}
            className={cn(
              glass,
              "ml-1 rounded-xs px-[7px] py-[3px] font-mono text-[10px] tracking-[0.04em] text-subtle outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-pressed:border-[rgb(255_245_210/0.5)] aria-pressed:bg-[rgb(255_245_210/0.12)] aria-pressed:text-[#f0ead8]"
            )}
          >
            {m.notes_toggle({ count: notes.length })}
          </button>
        </Tip>
      </div>

      <Arrow
        side="previous"
        target={neighbors.previous}
        onNavigate={onNavigate}
      />
      <Arrow
        side="next"
        target={neighbors.next}
        onNavigate={onNavigate}
      />
      <div className="col-start-2 max-lg:col-start-1 row-start-2 flex size-full min-h-0 items-center justify-center">
        <BlurCover term={post.blacklistedBy}>
          {post.kind === "image" ? (
            <ZoomStage
              key={post.id}
              natural={{ width: post.width, height: post.height }}
              onSwipe={(direction) => {
                const target = direction === 1 ? neighbors.next : neighbors.previous;

                if (target !== null) {
                  onNavigate(target, "button");
                }
              }}
              overlay={notesOn && notes.length > 0 ? <NoteOverlay notes={notes} /> : null}
            >
              {(box, scale) => (
                <PostImage
                  postId={post.id}
                  source={post.source}
                  alt={m.post_alt({ id: post.sourceId })}
                  renditions={post.renditions.display}
                  preview={previewOf(post)}
                  rating={post.rating}
                  sizes={scale > 1.5 ? "100vw" : `${Math.round(box.width)}px`}
                  eager
                  onLoad={onImageLoad}
                  className="size-full"
                  imgClassName="size-full object-contain"
                  morph
                />
              )}
            </ZoomStage>
          ) : (
            <div className="flex size-full items-center justify-center p-4">
              <PostMedia post={post} autoplay={preferences.autoplayVideos} />
            </div>
          )}
        </BlurCover>
      </div>
    </div>
  );
}
