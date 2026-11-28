/** The ids before and after `current` in an ordered list; null at either end or when `current` is not in it. */
export function neighborsOf(
  ids: readonly string[],
  current: string
): { previous: string | null; next: string | null } {
  const at = ids.indexOf(current);

  if (at === -1) {
    return { previous: null, next: null };
  }

  return { previous: ids[at - 1] ?? null, next: ids[at + 1] ?? null };
}
