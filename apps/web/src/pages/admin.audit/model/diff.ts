export type DiffRow =
  | { path: string; change: "same"; value: unknown }
  | { path: string; change: "added"; after: unknown }
  | { path: string; change: "removed"; before: unknown }
  | { path: string; change: "changed"; before: unknown; after: unknown };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isPrimitiveList = (value: unknown): value is (string | number | boolean | null)[] =>
  Array.isArray(value) && value.every((item) => item === null || typeof item !== "object");

const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

function walk(path: string, before: unknown, after: unknown, rows: DiffRow[]): void {
  if ((isRecord(before) || before === undefined) && (isRecord(after) || after === undefined) && before !== after) {
    const left = isRecord(before) ? before : {};
    const right = isRecord(after) ? after : {};

    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
      walk(path ? `${path}.${key}` : key, left[key], right[key], rows);
    }

    return;
  }

  if (isPrimitiveList(before) && isPrimitiveList(after)) {
    for (const item of before.filter((value) => !after.some((other) => same(other, value)))) {
      rows.push({ path, change: "removed", before: item });
    }

    for (const item of after.filter((value) => !before.some((other) => same(other, value)))) {
      rows.push({ path, change: "added", after: item });
    }

    for (const item of after.filter((value) => before.some((other) => same(other, value)))) {
      rows.push({ path, change: "same", value: item });
    }

    return;
  }

  if (before === undefined && after !== undefined) {
    rows.push({ path, change: "added", after });
  } else if (after === undefined && before !== undefined) {
    rows.push({ path, change: "removed", before });
  } else if (same(before, after)) {
    rows.push({ path, change: "same", value: after });
  } else {
    rows.push({ path, change: "changed", before, after });
  }
}

/**
 * The difference between an audit entry's before and after, one row per field. Objects are compared field by field;
 * a list of plain values (role keys, permission lines) is compared item by item, so one added permission is one row.
 * A missing side (a creation, a revocation) makes every field of the other side added or removed.
 */
export function diffOf(before: unknown, after: unknown): DiffRow[] {
  const rows: DiffRow[] = [];
  walk("", before ?? undefined, after ?? undefined, rows);

  return rows;
}

export const display = (value: unknown): string =>
  value === null || value === undefined ? "—" : typeof value === "string" ? value : JSON.stringify(value);
