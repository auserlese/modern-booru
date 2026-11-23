import type { Comment } from "@nocturne/schemas";
import { z } from "zod";

import { decodeEntities, loosely } from "./helpers";

const named = z.union([z.string(), z.object({ name: z.string() }).transform((value) => value.name)]);

/** One comment in any Source's answer. Names differ (`creator`, `creator_name`, `author`) and are all optional. */
const rowSchema = z.looseObject({
  id: z.union([z.number(), z.string()]),
  body: z.string().nullish(),
  score: z.number().nullish(),
  created_at: z.union([z.string(), z.number()]).nullish(),
  creator: named.nullish(),
  creator_name: z.string().nullish(),
  author: z.string().nullish(),
  is_deleted: z.boolean().nullish(),
  is_hidden: z.boolean().nullish(),
});

/** Comments from a list answer, oldest first. Deleted and hidden ones are dropped; rows that do not parse are skipped. */
export function commentsOf(raw: unknown, { escaped = false }: { escaped?: boolean } = {}): Comment[] {
  const rows = Array.isArray(raw) ? raw : [];
  const text = (value: string) => (escaped ? decodeEntities(value) : value);

  return rows
    .flatMap((row) => {
      const parsed = rowSchema.safeParse(row);

      if (!parsed.success || parsed.data.is_deleted || parsed.data.is_hidden || !parsed.data.body) {
        return [];
      }

      const { id, body, score, created_at, creator, creator_name, author } = parsed.data;
      const name = creator_name ?? author ?? creator ?? null;

      return [
        {
          id: String(id),
          author: name ? text(name) : null,
          score: score === undefined || score === null ? null : Math.trunc(score),
          createdAt: loosely(created_at),
          body: text(body),
        },
      ];
    })
    .toSorted((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? "") || a.id.localeCompare(b.id, undefined, { numeric: true }));
}
