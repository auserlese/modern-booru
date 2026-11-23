import { Dialog } from "@base-ui/react/dialog";

import { NoteOverlay } from "@/entities/note";
import { BlurCover, PostImage, PostMedia } from "@/entities/post";
import { ZoomStage } from "@/features/zoom-stage";
import type { Note, Post } from "@/shared/api";
import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";

export type Neighbors = { previous: string | null; next: string | null };

const hudButton =
  "inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background/80 px-2.5 text-xs outline-none backdrop-blur transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-auto disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-background/80";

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
      title={target === null ? m.detail_no_neighbor() : label}
      onClick={() => {
        if (target !== null) {
          onNavigate(target);
        }
      }}
      className={cn(
        "absolute top-1/2 z-10 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full border bg-background/80 text-lg outline-none backdrop-blur hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-30 aria-disabled:hover:bg-background/80",
        side === "previous" ? "left-3" : "right-3"
      )}
    >
      <span aria-hidden>{side === "previous" ? "‹" : "›"}</span>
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
    <div className="relative min-h-0 min-w-0 flex-1">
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

      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2">
          <Dialog.Close className={hudButton}>{m.detail_close()}</Dialog.Close>
          <span className="rounded-lg border bg-background/80 px-2.5 py-1.5 font-mono text-xs backdrop-blur">
            {`#${post.sourceId}`}
          </span>
          <span className="rounded-lg border bg-background/80 px-2.5 py-1.5 font-mono text-xs backdrop-blur">
            {m.detail_info_size_value({ width: post.width, height: post.height })}
          </span>
        </div>
        <span
          title={notesTitle}
          className="pointer-events-auto"
        >
          <button
            type="button"
            aria-pressed={notesOn}
            disabled={!notesSupported || notes.length === 0}
            onClick={onToggleNotes}
            className={cn(hudButton, "aria-pressed:border-primary aria-pressed:text-primary")}
          >
            {m.notes_toggle({ count: notes.length })}
          </button>
        </span>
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
    </div>
  );
}
