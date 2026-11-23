export type RelationRow = { antecedent_name: string; consequent_name: string };

const MAX_DEPTH = 3;

/**
 * Follows implications a few levels deep, one request per level, and answers each name's whole closure
 * (names with nothing implied are left out). `fetchLevel` asks the Source for the active implications of some names.
 */
export async function implicationClosure(
  names: string[],
  fetchLevel: (names: string[]) => Promise<RelationRow[]>
): Promise<Record<string, string[]>> {
  const direct = new Map<string, string[]>();
  let frontier = names;

  for (let depth = 0; depth < MAX_DEPTH && frontier.length > 0; depth++) {
    // Each level asks about the tags the previous level found.
    // oxlint-disable-next-line no-await-in-loop
    const rows = await fetchLevel(frontier);
    const next = new Set<string>();

    for (const row of rows) {
      direct.set(row.antecedent_name, [...(direct.get(row.antecedent_name) ?? []), row.consequent_name]);

      if (!direct.has(row.consequent_name)) {
        next.add(row.consequent_name);
      }
    }

    frontier = [...next];
  }

  const closure = (name: string, seen = new Set<string>()): Set<string> => {
    for (const target of direct.get(name) ?? []) {
      if (!seen.has(target)) {
        seen.add(target);
        closure(target, seen);
      }
    }

    return seen;
  };

  return Object.fromEntries(
    names.flatMap((name) => {
      const implied = [...closure(name)];

      return implied.length > 0 ? [[name, implied]] : [];
    })
  );
}
