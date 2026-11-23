/** The Source's own id of a match, read from the last numeric segment of its address: `/posts/123?q=x` gives 123. */
export function matchId(url: string): string | null {
  try {
    const segments = new URL(url).pathname.split("/").filter(Boolean);

    return segments.findLast((segment) => /^\d+$/.test(segment)) ?? null;
  } catch {
    return null;
  }
}
