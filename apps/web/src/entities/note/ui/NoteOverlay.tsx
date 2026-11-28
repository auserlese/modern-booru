import { useState } from "react";

import type { Note } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";

import { boxStyle, popupPlacement } from "../model/note-box";

function NoteBox({ note, index }: { note: Note; index: number }) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hovered || pinned;
  const placement = popupPlacement(note);
  const popupId = `note-${note.id}`;

  return (
    <div
      className="absolute"
      style={boxStyle(note)}
      onPointerEnter={() => {
        setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
      }}
    >
      <button
        type="button"
        data-testid="note-box"
        aria-label={m.note_label({ n: index + 1 })}
        aria-expanded={open}
        aria-controls={popupId}
        // A press on a note must not start a pan or a swipe of the stage underneath.
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
        onClick={() => {
          setPinned(!pinned);
        }}
        onBlur={() => {
          setPinned(false);
        }}
        className="absolute inset-0 rounded-sm border border-primary/80 bg-primary/15 outline-none hover:bg-primary/30 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          aria-hidden
          className="absolute -top-2 -left-2 grid size-4 place-items-center rounded-full bg-primary font-mono text-[9px] font-semibold text-primary-foreground"
          style={{ transform: "scale(calc(1 / var(--zoom, 1)))" }}
        >
          {index + 1}
        </span>
      </button>
      {open ? (
        <div
          id={popupId}
          role="tooltip"
          data-testid="note-popup"
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
          className={cn(
            "absolute z-10 w-56 max-w-[60vw] rounded-lg border bg-card p-2.5 text-sm whitespace-pre-line text-card-foreground shadow-lg",
            placement.vertical === "below" ? "top-full mt-1" : "bottom-full mb-1",
            placement.horizontal === "start" ? "left-0" : "right-0"
          )}
          style={{
            // The stage scales its content; the popup stays at reading size.
            transform: "scale(calc(1 / var(--zoom, 1)))",
            transformOrigin: `${placement.vertical === "below" ? "top" : "bottom"} ${
              placement.horizontal === "start" ? "left" : "right"
            }`,
          }}
        >
          {note.body}
        </div>
      ) : null}
    </div>
  );
}

/** Numbered boxes over an image. Put it inside a box exactly the size of the image. A body is shown as text. */
export function NoteOverlay({ notes }: { notes: readonly Note[] }) {
  return (
    <div
      data-testid="note-overlay"
      className="absolute inset-0"
    >
      {notes.map((note, index) => (
        <NoteBox
          key={note.id}
          note={note}
          index={index}
        />
      ))}
    </div>
  );
}
