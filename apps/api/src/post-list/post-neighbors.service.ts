import { Inject, Injectable } from "@nestjs/common";
import type { PostNeighbors } from "@unibooru/schemas";
import { createHash } from "node:crypto";
import { z } from "zod";

import type { Viewer } from "../auth/viewer";
import { inSeconds, TIME_UNIT } from "../platform/duration";
import type { UpstreamCache } from "../sources/cache";
import { SourcesService, type PostQuery } from "../sources/sources.service";
import { UPSTREAM_CACHE } from "../sources/tokens";

/** The grid's page size, so the walk reads the same pages the grid already put in the cache. */
const WALK_PAGE_SIZE = 30;

/** Pages read in one request to find a Post the walk has not reached yet (a shared link, a Post deep in a search). */
const MAX_FIND_PAGES = 5;

/** Pages read in one request past the end of the walk, when filters leave the next ones empty. */
const MAX_EXTEND_PAGES = 3;

/** Longest walk kept: past it, the Post at the end has no next. */
const MAX_WALK_PAGES = 200;

/** A walk lives while someone steps through it, and goes this long after the last step. */
const WALK_TTL = inSeconds(30, TIME_UNIT.MINUTE);

/**
 * The search read so far, page by page in its own order: each page's cursor and the Post ids it showed, and the
 * cursor of the page after the last one. Ids only, so the stored walk stays small however far it goes.
 */
const walkSchema = z.object({
  pages: z.array(z.object({ cursor: z.string().nullable(), ids: z.array(z.string()) })),
  next: z.string().nullable(),
  done: z.boolean(),
});
type Walk = z.infer<typeof walkSchema>;

const EMPTY_WALK: Walk = { pages: [], next: null, done: false };
const NO_NEIGHBORS: PostNeighbors = { previous: null, next: null };

/** The part of `SourcesService` a walk reads: the viewer's scope of a search and its pages. */
export type SearchReader = {
  listingScope(source: PostQuery["source"], viewer: Viewer): Promise<string>;
  listPosts(
    query: PostQuery,
    viewer: Viewer
  ): Promise<{ items: readonly { id: string }[]; nextCursor: string | null }>;
};

const keyOf = (parts: unknown[]) => createHash("sha1").update(JSON.stringify(parts)).digest("hex");

/**
 * The Posts on either side of one Post in a search, answered from the search itself rather than from whatever a grid
 * happened to load. The server keeps the walk through the search for each viewer and reads one more page of it only
 * when a step reaches its end, through the same `listPosts` the grid uses, so filters, Safe mode and the Blacklist
 * agree with the grid.
 */
@Injectable()
export class PostNeighborsService {
  constructor(
    @Inject(SourcesService) private readonly sources: SearchReader,
    @Inject(UPSTREAM_CACHE) private readonly cache: UpstreamCache
  ) {}

  async around(search: Omit<PostQuery, "cursor" | "limit">, postId: string, viewer: Viewer): Promise<PostNeighbors> {
    const scope = await this.sources.listingScope(search.source, viewer);
    const key = `walk:${scope}:${keyOf([search.q, search.raw])}`;
    const read = (cursor: string | null) =>
      this.sources.listPosts({ ...search, cursor, limit: WALK_PAGE_SIZE }, viewer);

    const stored = await this.cache.peek(key, walkSchema);
    // A Post the walk has not met is further down the search, or newer than the first page the walk once read: read
    // on, and failing that start over from the top.
    let walk = await find(read, stored ?? EMPTY_WALK, postId);

    if (indexOf(walk, postId) === -1 && stored !== null && stored.pages.length > 0) {
      walk = await find(read, EMPTY_WALK, postId);
    }

    const at = indexOf(walk, postId);

    if (at === -1) {
      await this.cache.put(key, WALK_TTL, walk);

      return NO_NEIGHBORS;
    }

    for (let pages = 0; at === size(walk) - 1 && !walk.done && pages < MAX_EXTEND_PAGES; pages++) {
      // Each page needs the cursor of the one before.
      // oxlint-disable-next-line no-await-in-loop
      walk = await extend(read, walk);
    }

    await this.cache.put(key, WALK_TTL, walk);

    const ids = walk.pages.flatMap((page) => page.ids);

    return { previous: ids[at - 1] ?? null, next: ids[at + 1] ?? null };
  }
}

type Read = (cursor: string | null) => ReturnType<SearchReader["listPosts"]>;

function size(walk: Walk): number {
  return walk.pages.reduce((sum, page) => sum + page.ids.length, 0);
}

function indexOf(walk: Walk, postId: string): number {
  return walk.pages.flatMap((page) => page.ids).indexOf(postId);
}

/** The walk as it is when it already shows the Post, else with up to `MAX_FIND_PAGES` more pages, stopping at the one that does. */
async function find(read: Read, walk: Walk, postId: string): Promise<Walk> {
  let current = walk;

  for (let pages = 0; indexOf(current, postId) === -1 && !current.done && pages < MAX_FIND_PAGES; pages++) {
    // Each page needs the cursor of the one before.
    // oxlint-disable-next-line no-await-in-loop
    current = await extend(read, current);
  }

  return current;
}

/** The walk with its next page read. */
async function extend(read: Read, walk: Walk): Promise<Walk> {
  if (walk.done) {
    return walk;
  }

  const cursor = walk.pages.length === 0 ? null : walk.next;
  const page = await read(cursor);
  const pages = [...walk.pages, { cursor, ids: page.items.map((post) => post.id) }];

  return { pages, next: page.nextCursor, done: page.nextCursor === null || pages.length >= MAX_WALK_PAGES };
}
