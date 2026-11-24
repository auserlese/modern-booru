import { Dialog } from "@base-ui/react/dialog";

import { NoteOverlay } from "@/entities/note";
import { BlurCover, PostImage, PostMedia } from "@/entities/post";
import { ZoomStage } from "@/features/zoom-stage";
import type { Note, Post } from "@/shared/api";
import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { tip } from "@/shared/ui/components/tip";

import { ChevronIcon, CloseIcon } from "@/shared/ui/components/icons";

export type Neighbors = { previous: string | null; next: string | null };

const glass = "border bg-background/60 backdrop-blur-lg";

function Arrow({
  side,
  target,
  onNavigate,
}: {
  side: "previous" | "next";
  target: string | null;
  onNavigate: (id: string) => void;
}) {
  const label = side === "previous" ? m.detail_previous() : m.detail_next();

  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={target === null}
      data-tip={target === null ? m.detail_no_neighbor() : label}
      onClick={() => {
        if (target !== null) {
          onNavigate(target);
        }
      }}
      className={cn(
        tip,
        side === "previous" ? "col-start-1 after:left-0" : "col-start-3 after:right-0 after:left-auto",
        glass,
        "row-start-2 inline-flex h-18 w-9 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-30 aria-disabled:hover:bg-background/60 aria-disabled:hover:text-muted-foreground motion-safe:animate-di-fade"
      )}
    >
      <ChevronIcon dir={side === "previous" ? "left" : "right"} />
    </button>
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
}: {
  post: Post;
  notes: readonly Note[];
  notesSupported: boolean;
  sourceName: string;
  notesOn: boolean;
  onToggleNotes: () => void;
  neighbors: Neighbors;
  onNavigate: (id: string) => void;
}) {
  const notesTitle = !notesSupported
    ? m.capability_unsupported({ source: sourceName })
    : notes.length === 0
      ? m.notes_none()
      : undefined;

  return (
    <div className="grid min-h-0 min-w-0 flex-1 grid-cols-[52px_minmax(0,1fr)_52px] grid-rows-[auto_minmax(0,1fr)] items-center justify-items-center gap-x-2 gap-y-3 bg-stage/70 backdrop-blur-sm px-3.5 pt-3.5 pb-5">
      <div className="col-span-full flex h-8 items-center gap-2 justify-self-stretch font-mono text-[11px] text-muted-foreground motion-safe:animate-di-fade">
        <Dialog.Close
          aria-label={m.detail_close()}
          data-tip={m.detail_close()}
          className={cn(
            tip,
            glass,
            "inline-flex size-8 items-center justify-center rounded-md text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          )}
        >
          <CloseIcon />
        </Dialog.Close>
        <span>{`#${post.sourceId}`}</span>
        <span aria-hidden>·</span>
        <span>{m.detail_info_size_value({ width: post.width, height: post.height })}</span>
        <button
          type="button"
          aria-pressed={notesOn}
          aria-disabled={!notesSupported || notes.length === 0}
          data-tip={notesTitle ?? m.notes_tip()}
          onClick={() => {
            if (notesSupported && notes.length > 0) {
              onToggleNotes();
            }
          }}
          className={cn(
            tip,
            glass,
            "ml-1 rounded-xs px-[7px] py-[3px] font-mono text-[10px] tracking-[0.04em] text-subtle outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-pressed:border-[rgb(255_245_210/0.5)] aria-pressed:bg-[rgb(255_245_210/0.12)] aria-pressed:text-[#f0ead8]"
          )}
        >
          {m.notes_toggle({ count: notes.length })}
        </button>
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
      <div className="col-start-2 row-start-2 flex size-full min-h-0 items-center justify-center">
      <BlurCover term={post.blacklistedBy}>
        {post.kind === "image" ? (
          <ZoomStage
            key={post.id}
            natural={{ width: post.width, height: post.height }}
            onSwipe={(direction) => {
              const target = direction === 1 ? neighbors.next : neighbors.previous;

              if (target !== null) {
                onNavigate(target);
              }
            }}
            overlay={notesOn && notes.length > 0 ? <NoteOverlay notes={notes} /> : null}
          >
            {(box, scale) => (
              <PostImage
                alt={m.post_alt({ id: post.sourceId })}
                renditions={post.renditions.display}
                avif={post.renditions.displayAvif}
                placeholder={post.renditions.placeholder}
                sizes={scale > 1.5 ? "100vw" : `${Math.round(box.width)}px`}
                eager
                className="size-full"
                imgClassName="size-full object-contain"
                morph
              />
            )}
          </ZoomStage>
        ) : (
          <div className="flex size-full items-center justify-center p-4">
            <PostMedia
              post={post}
              variant="detail"
            />
          </div>
        )}
      </BlurCover>
      </div>
    </div>
  );
}
