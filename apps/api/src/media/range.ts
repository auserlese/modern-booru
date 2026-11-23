export type RangeDecision =
  | { kind: "full" }
  | { kind: "partial"; start: number; end: number }
  | { kind: "unsatisfiable" };

const SINGLE_RANGE = /^bytes=(\d*)-(\d*)$/;

/**
 * Resolves a Range header against a file of `size` bytes (RFC 9110 section 14).
 * No header, another unit, or several ranges: serve the whole file, which the RFC lets a server do.
 * A single range that is malformed or starts past the end is unsatisfiable (416).
 */
export function resolveRange(header: string | undefined, size: number): RangeDecision {
  if (header === undefined) {
    return { kind: "full" };
  }

  const value = header.trim();

  if (!/^bytes\s*=/i.test(value) || value.includes(",")) {
    return { kind: "full" };
  }

  const match = SINGLE_RANGE.exec(value.replaceAll(/\s+/g, "").toLowerCase());

  if (!match) {
    return { kind: "unsatisfiable" };
  }

  const [, first = "", last = ""] = match;

  if (first === "" && last === "") {
    return { kind: "unsatisfiable" };
  }

  // `bytes=-N` is the last N bytes.
  if (first === "") {
    const count = Number(last);

    return count === 0
      ? { kind: "unsatisfiable" }
      : { kind: "partial", start: Math.max(0, size - count), end: size - 1 };
  }

  const start = Number(first);
  const end = last === "" ? size - 1 : Math.min(Number(last), size - 1);

  if (start >= size || (last !== "" && Number(last) < start) || !Number.isSafeInteger(start)) {
    return { kind: "unsatisfiable" };
  }

  return { kind: "partial", start, end };
}
