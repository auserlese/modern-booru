import type { Term } from "./ast";
import { type MatchablePost, matches } from "./match";
import { parse } from "./parse";
import { serialize } from "./serialize";

export type BlacklistEntryParse =
  | { ok: true; text: string; terms: readonly Term[] }
  | { ok: false; reason: "empty" | "invalid" | "needs_required_term" | "unsupported_term" };

/**
 * A Blacklist entry is a small Query that a Post either matches or not. It must hold at least one required
 * term, or `-solo` would hide everything without it, and it cannot carry `~` groups or an `order:`.
 */
export function parseBlacklistEntry(text: string): BlacklistEntryParse {
  const { query, issues } = parse(text);

  if (query.terms.length === 0) {
    return { ok: false, reason: "empty" };
  }

  if (issues.length > 0) {
    return { ok: false, reason: "invalid" };
  }

  if (query.terms.some((term) => term.kind === "order" || term.kind === "invalid" || term.mode === "or")) {
    return { ok: false, reason: "unsupported_term" };
  }

  if (!query.terms.some((term) => term.kind !== "order" && term.kind !== "invalid" && term.mode === "and")) {
    return { ok: false, reason: "needs_required_term" };
  }

  return { ok: true, text: serialize(query), terms: query.terms };
}

export type CompiledBlacklist = readonly { readonly text: string; readonly terms: readonly Term[] }[];

/** Entries that do not parse are dropped: a bad row must not break browsing. */
export function compileBlacklist(texts: readonly string[]): CompiledBlacklist {
  return texts.flatMap((text) => {
    const entry = parseBlacklistEntry(text);

    return entry.ok ? [{ text: entry.text, terms: entry.terms }] : [];
  });
}

/** The first entry the Post matches, as text, or null. */
export function blacklistedBy(blacklist: CompiledBlacklist, post: MatchablePost): string | null {
  return blacklist.find((entry) => matches(post, entry.terms))?.text ?? null;
}
