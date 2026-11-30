import { chunk, uniq } from "es-toolkit";
import { makePoolId, type PoolCategory, type SourceId } from "@unibooru/schemas";
import { z } from "zod";

import type { SourcePool, SourcePoolPage, SourcePoolPosts, SourcePost, SourceReads } from "../adapter";
import type { RequestContext } from "../credentials";
import { decodeCursor, encodeCursor } from "../cursor";
import { SourceError } from "../errors";
import { loosely } from "./helpers";

type PoolReads = NonNullable<SourceReads["pools"]>;

const offsetCursor = z.object({ offset: z.number().int().positive().max(1_000_000) });
const pageCursor = z.object({ page: z.number().int().min(2).max(100_000) });

/** Pool text from a Source as plain text: tags and DText brackets out. */
export function plainDescription(text: string | null | undefined): string {
  return (text ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/\[\/?[a-z]+(?:=[^\]]*)?\]/gi, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, 2000);
}

/**
 * A page of a Pool whose Source gives the ordered list of post ids and a way to fetch Posts by id list
 * (Danbooru, e621). The Posts come back in Pool order; ones the reader cannot see are skipped, and the
 * cursor moves by ids, so a skipped Post never stalls paging.
 */
export async function pageByIds(
  ids: readonly number[],
  params: { cursor: string | null; limit: number },
  fetchByIds: (ids: number[]) => Promise<SourcePost[]>
): Promise<SourcePoolPosts> {
  const offset = params.cursor ? decodeCursor(params.cursor, offsetCursor).offset : 0;
  const slice = ids.slice(offset, offset + params.limit);
  const found = new Map(
    (slice.length > 0 ? await fetchByIds([...slice]) : []).map((post) => [Number(post.sourceId), post])
  );
  const end = offset + slice.length;

  return {
    items: slice.flatMap((id) => found.get(id) ?? []),
    nextCursor: end < ids.length ? encodeCursor({ offset: end }) : null,
    offset,
  };
}

/** A pool row as Danbooru and e621 list it: the whole ordered id list rides along. */
const idListRowSchema = z.looseObject({
  id: z.number().int().positive(),
  name: z.string(),
  description: z.string().nullish(),
  post_ids: z.array(z.number().int().positive()),
  category: z.string().nullish(),
  post_count: z.number().int().nonnegative().nullish(),
  updated_at: z.union([z.string(), z.number()]).nullish(),
  creator_name: z.string().nullish(),
  is_deleted: z.boolean().nullish(),
});
type IdListRow = z.infer<typeof idListRowSchema>;

const parseRows = (raw: unknown): IdListRow[] =>
  (Array.isArray(raw) ? raw : []).flatMap((row) => {
    const parsed = idListRowSchema.safeParse(row);

    return parsed.success && !parsed.data.is_deleted ? [parsed.data] : [];
  });

const categoryOf = (value: string | null | undefined): PoolCategory | null =>
  value === "series" || value === "collection" ? value : null;

/** Pool names are stored with underscores. */
const displayName = (name: string) => name.replaceAll("_", " ");

function toPool(source: SourceId, row: IdListRow, cover: SourcePost | null): SourcePool {
  return {
    id: makePoolId(source, row.id),
    source,
    sourceId: String(row.id),
    name: displayName(row.name),
    description: plainDescription(row.description),
    postCount: row.post_count ?? row.post_ids.length,
    creator: row.creator_name ?? null,
    updatedAt: loosely(row.updated_at),
    category: categoryOf(row.category),
    cover,
  };
}

export type IdListPoolsConfig = {
  source: SourceId;
  /** GET a JSON path on the Source. Maps 404 to `not_found` itself. */
  request(path: string, params: Record<string, string | number | undefined>, context?: RequestContext): Promise<unknown>;
  /** Posts by id, in any order. Missing and hidden ones are simply absent. */
  postsByIds(ids: number[], context?: RequestContext): Promise<SourcePost[]>;
  /** The Source's own spelling of "name contains", and any extra list parameters. */
  searchParams(q: string): Record<string, string | undefined>;
  /** Most Posts one `postsByIds` call may ask for. */
  idsPerFetch: number;
};

/** Pools for the Sources that list a Pool's ids in order (Danbooru, e621): `pools.json`, `pools/:id.json`, then Posts by id list. */
export function idListPools(config: IdListPoolsConfig): PoolReads {
  const { source } = config;
  const fetchCovers = async (rows: IdListRow[], context?: RequestContext): Promise<Map<number, SourcePost>> => {
    const firsts = uniq(rows.flatMap((row) => (row.post_ids[0] === undefined ? [] : [row.post_ids[0]])));
    const groups = await Promise.all(chunk(firsts, config.idsPerFetch).map((ids) => config.postsByIds(ids, context)));

    return new Map(groups.flat().map((post) => [Number(post.sourceId), post]));
  };

  return {
    async listPools({ q, cursor, limit, context }): Promise<SourcePoolPage> {
      const page = cursor ? decodeCursor(cursor, pageCursor).page : 1;
      const rows = parseRows(
        await config.request("/pools.json", { ...config.searchParams(q.trim()), limit, page }, context)
      );
      const covers = await fetchCovers(rows, context);

      return {
        items: rows.map((row) => toPool(source, row, covers.get(row.post_ids[0] ?? 0) ?? null)),
        // Rows that are deleted are dropped after the fact, so only a page shorter than asked ends the list.
        nextCursor: rows.length >= limit && page < 100_000 ? encodeCursor({ page: page + 1 }) : null,
      };
    },

    async getPool(nativeId, context) {
      const [row] = parseRows([await config.request(`/pools/${nativeId}.json`, {}, context)]);

      if (!row) {
        throw new SourceError("not_found", "No such pool.");
      }

      return toPool(source, row, (await fetchCovers([row], context)).get(row.post_ids[0] ?? 0) ?? null);
    },

    async listPoolPosts(nativeId, { cursor, limit, context }) {
      const [row] = parseRows([await config.request(`/pools/${nativeId}.json`, {}, context)]);

      if (!row) {
        throw new SourceError("not_found", "No such pool.");
      }

      return pageByIds(row.post_ids, { cursor, limit: Math.min(limit, config.idsPerFetch) }, (ids) =>
        config.postsByIds(ids, context)
      );
    },
  };
}
