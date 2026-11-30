import { clamp } from "es-toolkit";
import type { Note } from "@unibooru/schemas";

import type { UpstreamNote } from "./adapter";
import { z } from "zod";

import { decodeEntities, loosely } from "./shared/helpers";

const MAX_BODY = 2000;

/** Markup that carries no text of its own: its content is dropped with it. */
const DROP_BLOCKS = /<(script|style|iframe|object|embed|svg|math|template)\b[\s\S]*?<\/\1\s*>/gi;
const BREAKS = /<\s*(?:br\s*\/?|\/p|\/div|\/li|\/h[1-6])\s*>/gi;
const TAGS = /<\/?[a-z!][^>]*>/gi;
/** DText and bbcode style tags (e621 note bodies), by name so a literal "[1]" stays. */
const BRACKETS = /\[\/?(?:b|i|u|s|o|sup|sub|spoiler|color(?:=[^\]]*)?|quote|code|section(?:=[^\]]*)?|small|big|tn)\]/gi;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function strip(text: string): string {
  let current = text;

  // A removal can expose a new tag (`<<b>script>`), so it runs until nothing changes.
  for (let round = 0; round < 10; round++) {
    const next = current.replace(DROP_BLOCKS, "").replace(BREAKS, "\n").replace(TAGS, "").replace(BRACKETS, "");

    if (next === current) {
      return next;
    }

    current = next;
  }

  return current;
}

/**
 * A note body as plain text, safe to render as text. The Sources store a small HTML or DText subset; we keep
 * only the words and the line breaks, never any markup, so nothing a note author wrote can run in the browser.
 */
export function noteText(body: string): string {
  // Decoding can produce tag-like text from `&lt;script&gt;`, so tags are stripped on both sides of it.
  const decoded = decodeEntities(strip(body.replaceAll("&nbsp;", " ")));

  return strip(decoded)
    .replace(CONTROL, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_BODY);
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;
const percent = (value: number) => clamp(value, 0, 100);

/**
 * Pixels of the Post's original image to percent of its width and height. A box that sticks out of the image
 * is cut at the edge, and a note with no text, no area or an unusable image is dropped.
 */
export function toPercentNotes(notes: readonly UpstreamNote[], image: { width: number; height: number }): Note[] {
  return notes.flatMap((note) => {
    const body = noteText(note.body);

    if (!body || image.width <= 0 || image.height <= 0 || note.width <= 0 || note.height <= 0) {
      return [];
    }

    const x = percent((note.x / image.width) * 100);
    const y = percent((note.y / image.height) * 100);

    return [
      {
        id: note.id,
        x: round(x),
        y: round(y),
        width: round(Math.min(100 - x, (note.width / image.width) * 100)),
        height: round(Math.min(100 - y, (note.height / image.height) * 100)),
        body,
        version: note.version,
        updatedAt: loosely(note.updatedAt),
      },
    ];
  });
}

const noteRowSchema = z.looseObject({
  id: z.union([z.number(), z.string()]),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  body: z.string().nullish(),
  version: z.number().int().nullish(),
  updated_at: z.union([z.string(), z.number()]).nullish(),
  is_active: z.boolean().nullish(),
});

/**
 * Notes from a list answer in the shape Danbooru, e621 and Moebooru share. Inactive (deleted) notes and rows
 * that do not parse are dropped; the text is still the Source's own markup, cleaned later by `toPercentNotes`.
 */
export function upstreamNotesOf(raw: unknown): UpstreamNote[] {
  return (Array.isArray(raw) ? raw : []).flatMap((row) => {
    const parsed = noteRowSchema.safeParse(row);

    if (!parsed.success || parsed.data.is_active === false) {
      return [];
    }

    const { id, x, y, width, height, body, version, updated_at } = parsed.data;

    return [
      {
        id: String(id),
        x: Math.max(0, x),
        y: Math.max(0, y),
        width: Math.max(0, width),
        height: Math.max(0, height),
        body: body ?? "",
        version: version !== null && version !== undefined && version >= 0 ? version : null,
        updatedAt: loosely(updated_at),
      },
    ];
  });
}
