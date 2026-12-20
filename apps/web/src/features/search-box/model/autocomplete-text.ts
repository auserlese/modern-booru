import type { Mode } from "@unibooru/query";

/** Text that is not a plain tag word (a metatag in progress, a quote) is not sent to autocomplete. */
export function autocompleteText(draft: string): { text: string; mode: Mode } | null {
  const mode: Mode = draft.startsWith("-") ? "not" : draft.startsWith("~") ? "or" : "and";
  const body = mode === "and" ? draft : draft.slice(1);
  const text = body.trim().replaceAll(/\s+/g, "_").toLowerCase();

  return text.length < 2 || /["*:]/.test(text) ? null : { text, mode };
}
