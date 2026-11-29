import type { MediaKind, Rating, Tag, TagCategory, VideoMimeType } from "@unibooru/schemas";

import { SourceError } from "../errors";
import { UpstreamStatusError } from "../upstream-client";
import type { UpstreamImage } from "../adapter";
import { inMilliseconds, inMinutes, TIME_UNIT } from "../../platform/duration";

export const VIDEO_MIME: Record<string, VideoMimeType> = { mp4: "video/mp4", webm: "video/webm" };

export function kindOfExtension(extension: string): MediaKind {
  const ext = extension.toLowerCase();

  if (ext in VIDEO_MIME) {
    return "video";
  }

  return ext === "gif" ? "gif" : "image";
}

export function extensionOf(url: string): string {
  return /\.([a-z0-9]+)(?:[?#]|$)/i.exec(url)?.[1]?.toLowerCase() ?? "";
}

/** Scales `size` so its longer side is `box`, never below one pixel. */
export function fitWithin(size: { width: number; height: number }, box: number) {
  const scale = box / Math.max(size.width, size.height);

  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

export function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Gelbooru and its 0.2 relatives HTML-escape tag names in JSON and XML answers; the rest of the code wants the real name. */
export function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi,
    (_match: string, dec?: string, hex?: string, named?: string) => {
      if (dec) {
        return String.fromCodePoint(Number(dec));
      }

      return hex ? String.fromCodePoint(Number.parseInt(hex, 16)) : (ENTITIES[(named ?? "").toLowerCase()] ?? "");
    }
  );
}

/** A rating word as a Source spells it, in our four letters. An unknown word counts as explicit, so Safe mode never lets it through. */
export function ratingOf(word: string): Rating {
  switch (word.trim().toLowerCase()) {
    case "g":
    case "general":
      return "g";
    case "s":
    case "safe":
    case "sensitive":
      return "s";
    case "q":
    case "questionable":
      return "q";
    default:
      return "e";
  }
}

/** Unix seconds, or a date text the Source gave, as UTC ISO. Null when it is neither. */
export function isoOf(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const date = typeof value === "number" ? new Date(inMilliseconds(value, TIME_UNIT.SECOND)) : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Gelbooru writes `Mon Feb 01 12:00:00 -0600 2021`. Parsed by hand: the engine's date parser guesses. */
export function parseGelbooruDate(text: string): string | null {
  const match = /^\w{3} (\w{3}) (\d{1,2}) (\d\d):(\d\d):(\d\d) ([+-])(\d\d)(\d\d) (\d{4})$/.exec(text.trim());

  if (!match) {
    return isoOf(text);
  }

  const [, month = "", day = "0", hour = "0", minute = "0", second = "0", sign = "+", zh = "0", zm = "0", year = "0"] = match;
  const monthIndex = MONTHS.indexOf(month);

  if (monthIndex < 0) {
    return null;
  }

  const offset = (sign === "-" ? -1 : 1) * (inMinutes(Number(zh), TIME_UNIT.HOUR) + Number(zm));
  const utc = Date.UTC(Number(year), monthIndex, Number(day), Number(hour), Number(minute) - offset, Number(second));

  return new Date(utc).toISOString();
}

/** What an adapter has learned about tags, so lists (which carry names only) can wear categories seen on earlier lookups. */
export class TagMemo {
  private readonly known = new Map<string, { category: TagCategory; postCount: number | null }>();

  constructor(private readonly max = 20_000) {}

  remember(tags: readonly Tag[]): void {
    for (const tag of tags) {
      this.known.delete(tag.name);
      this.known.set(tag.name, { category: tag.category, postCount: tag.postCount });

      if (this.known.size > this.max) {
        const oldest = this.known.keys().next().value;

        if (oldest !== undefined) {
          this.known.delete(oldest);
        }
      }
    }
  }

  /** The tag with whatever is known about it: `general` and no count when nothing is. */
  dress(name: string): Tag {
    const entry = this.known.get(name);

    return { name, category: entry?.category ?? "general", postCount: entry?.postCount ?? null };
  }

  has(name: string): boolean {
    return this.known.has(name);
  }
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size)
  );
}

export function notFound(what: string, cause?: unknown): SourceError {
  return new SourceError("not_found", what, { cause });
}

export type { UpstreamImage };

/**
 * Runs one write and judges what the Source answers. `already` lists statuses that mean "it was already so":
 * repeating a write must end in the same state, so those count as success. A refused key is `forbidden`; any
 * other refusal is `upstream_rejected` with the status, for the UI to report. Slow-down and 5xx are retried by the queue.
 */
export async function attemptWrite(
  sourceName: string,
  run: () => Promise<unknown>,
  already: readonly number[] = []
): Promise<void> {
  try {
    await run();
  } catch (error) {
    if (!(error instanceof UpstreamStatusError)) {
      throw error;
    }

    if (already.includes(error.status)) {
      return;
    }

    if (error.status === 401 || error.status === 403) {
      throw new SourceError("forbidden", `${sourceName} refused the key.`, { cause: error });
    }

    throw new SourceError("upstream_rejected", `${sourceName} refused the request (${error.status}).`, {
      cause: error,
    });
  }
}

/** A Source's time in any of its spellings (ISO, unix seconds, Gelbooru's `Mon Feb 01 12:00:00 -0600 2021`), as ISO UTC or null. */
export function loosely(value: unknown): string | null {
  if (typeof value === "number") {
    return new Date(inMilliseconds(value, TIME_UNIT.SECOND)).toISOString();
  }

  if (typeof value !== "string" || value === "") {
    return null;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
