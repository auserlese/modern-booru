import type { Note } from "~/shared/api";

/** A note's box as CSS percentages of the image, which is how the API reports it. */
export function boxStyle(note: Pick<Note, "x" | "y" | "width" | "height">) {
  return {
    left: `${note.x}%`,
    top: `${note.y}%`,
    width: `${note.width}%`,
    height: `${note.height}%`,
  };
}

export type Placement = { horizontal: "start" | "end"; vertical: "above" | "below" };

/**
 * Which side of its box a note's popup opens on, so it stays over the image: below unless the box sits in the
 * lower part, and aligned to the box's left edge unless the box sits in the right part.
 */
export function popupPlacement(note: Pick<Note, "x" | "y" | "width" | "height">): Placement {
  return {
    horizontal: note.x + note.width / 2 > 60 ? "end" : "start",
    vertical: note.y + note.height > 65 ? "above" : "below",
  };
}
