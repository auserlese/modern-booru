import { safeRatings, tagCategorySchema, type TagCategory } from "@unibooru/schemas";
import { describe, expect, it } from "vitest";

import { type SourceAdapter, sourcePostSchema } from "../src/sources/adapter";
import { SourceError } from "../src/sources/errors";

export type ContractHarness = {
  adapter: SourceAdapter;
  /** A Post that exists, and one that does not. */
  knownPostId: string;
  unknownPostId: string;
  knownTag: string;
  unknownTag: string;
  /** Text that autocompletes to at least one tag. */
  autocompletePrefix: string;
  /** A query that matches several pages of Posts for this Source. */
  pagedQuery: string;
  /** Whether the data behind the harness holds posts outside Safe mode, so the safe flag has something to filter. */
  holdsUnsafePosts: boolean;
  /** False for a Source whose API cannot count tags in bulk, so a Post's Tags come without counts. Default true. */
  countsOnPost?: boolean;
  /** Required when the adapter reads pools: a Pool that exists, one that does not, and the visible Post ids of the first in Pool order. */
  pool?: { id: string; unknownId: string; orderedPostIds: string[] };
  /** Required when the adapter reads notes: a Post that has at least one active note. */
  notesPostId?: string;
  /** Required when the adapter reads a catalog: a tag the scan must return, with the category the Source gives it. */
  catalogTag?: { name: string; category: TagCategory };
};

async function expectSourceError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy(
    (error: unknown) => error instanceof SourceError && error.code === code
  );
}

/**
 * What every adapter must satisfy, whatever the Source. A new adapter runs this against recorded
 * fixtures served by a fake upstream and adds Source-specific tests next to it.
 */
export function runAdapterContract(
  name: string,
  create: () => Promise<ContractHarness> | ContractHarness
) {
  describe(`${name} satisfies the SourceAdapter contract`, () => {
    it("describes itself with a known capability list", async () => {
      const { adapter } = await create();

      expect(adapter.info.name.length).toBeGreaterThan(0);
      expect(new Set(adapter.info.capabilities).size).toBe(adapter.info.capabilities.length);
    });

    it("returns normalized Posts, within the limit, with ascending renditions", async () => {
      const { adapter, pagedQuery } = await create();
      const page = await adapter.listPosts({
        query: pagedQuery,
        cursor: null,
        limit: 4,
        safe: true,
      });

      expect(page.items.length).toBeGreaterThan(0);
      expect(page.items.length).toBeLessThanOrEqual(4);

      for (const post of page.items) {
        expect(sourcePostSchema.safeParse(post).success).toBe(true);
        expect(post.id).toBe(`${adapter.info.id}:${post.sourceId}`);
        expect(post.media.thumb.map((image) => image.width)).toEqual(
          post.media.thumb.map((image) => image.width).toSorted((a, b) => a - b)
        );
      }
    });

    it("pages with opaque cursors that never repeat a Post", async () => {
      const { adapter, pagedQuery } = await create();
      const seen = new Set<string>();
      let cursor: string | null = null;

      for (let i = 0; i < 3; i++) {
        const page = await adapter.listPosts({ query: pagedQuery, cursor, limit: 3, safe: true });

        for (const post of page.items) {
          expect(seen.has(post.id)).toBe(false);
          seen.add(post.id);
        }

        if (!page.nextCursor) {
          break;
        }

        cursor = page.nextCursor;
      }

      expect(seen.size).toBeGreaterThan(3);
    });

    it("ends with a null cursor", async () => {
      const { adapter, pagedQuery } = await create();
      let cursor: string | null = null;
      let pages = 0;

      do {
        const page = await adapter.listPosts({ query: pagedQuery, cursor, limit: 100, safe: true });

        cursor = page.nextCursor;
        pages += 1;
      } while (cursor && pages < 5);

      expect(cursor).toBeNull();
    });

    it("rejects a cursor it did not issue", async () => {
      const { adapter, pagedQuery } = await create();

      await expectSourceError(
        adapter.listPosts({ query: pagedQuery, cursor: "not-a-cursor", limit: 3, safe: true }),
        "invalid_cursor"
      );
    });

    it("returns only safe ratings when asked for Safe mode", async () => {
      const { adapter, pagedQuery } = await create();
      const page = await adapter.listPosts({
        query: pagedQuery,
        cursor: null,
        limit: 100,
        safe: true,
      });

      expect(page.items.every((post) => safeRatings.includes(post.rating))).toBe(true);
    });

    it("can return unsafe ratings when Safe mode is off", async () => {
      const harness = await create();
      const page = await harness.adapter.listPosts({
        query: harness.pagedQuery,
        cursor: null,
        limit: 100,
        safe: false,
      });

      expect(page.items.some((post) => !safeRatings.includes(post.rating))).toBe(
        harness.holdsUnsafePosts
      );
    });

    it("gets one Post with Tag counts, and reports a missing one as not_found", async () => {
      const harness = await create();
      const { adapter, knownPostId, unknownPostId } = harness;
      const post = await adapter.getPost(knownPostId);

      expect(post.sourceId).toBe(knownPostId);
      expect(post.tags.length).toBeGreaterThan(0);
      if (harness.countsOnPost !== false) {
        expect(post.tags.some((tag) => tag.postCount !== null)).toBe(true);
      }
      await expectSourceError(adapter.getPost(unknownPostId), "not_found");
    });

    it("gets one Tag, and reports a missing one as not_found", async () => {
      const { adapter, knownTag, unknownTag } = await create();
      const tag = await adapter.getTag(knownTag);

      expect(tag.name).toBe(knownTag);
      expect(tag.postCount).toBeGreaterThan(0);
      await expectSourceError(adapter.getTag(unknownTag), "not_found");
    });

    it("autocompletes tags within the limit", async () => {
      const { adapter, autocompletePrefix } = await create();
      const tags = await adapter.autocompleteTags(autocompletePrefix, 5);

      expect(tags.length).toBeGreaterThan(0);
      expect(tags.length).toBeLessThanOrEqual(5);
    });

    it("never reports a Capability its Source's API does not offer, and derives pools and notes from what it implements", async () => {
      const { adapter } = await create();

      for (const capability of adapter.info.capabilities) {
        expect(adapter.info.supports).toContain(capability);
      }

      expect(adapter.info.capabilities.includes("pools")).toBe(adapter.reads.pools !== undefined);
      expect(adapter.info.capabilities.includes("notes")).toBe(adapter.reads.notes !== undefined);
      expect(adapter.info.capabilities.includes("reverse_search")).toBe(adapter.reads.imageSearch !== undefined);
      expect(adapter.info.capabilities).toContain("similar");
    });

    it("reads Pools in Pool order, pages them without repeats, and reports a missing Pool as not_found", async () => {
      const { adapter, pool } = await create();
      const { pools } = adapter.reads;

      if (!pools) {
        return;
      }

      expect(pool).toBeDefined();

      if (!pool) {
        return;
      }

      const listed = await pools.listPools({ q: "", cursor: null, limit: 20 });

      expect(listed.items.length).toBeGreaterThan(0);
      expect(listed.items.some((row) => row.sourceId === pool.id)).toBe(true);

      const nativeId = pool.id;
      const one = await pools.getPool(nativeId);

      expect(one.sourceId).toBe(nativeId);
      expect(one.name.length).toBeGreaterThan(0);
      expect(one.description).not.toMatch(/[<>]/);

      const ordered: string[] = [];
      let cursor: string | null = null;

      for (let i = 0; i < 10; i++) {
        // oxlint-disable-next-line no-await-in-loop
        const page: Awaited<ReturnType<typeof pools.listPoolPosts>> = await pools.listPoolPosts(nativeId, { cursor, limit: 2 });

        expect(page.offset).toBeGreaterThanOrEqual(0);
        ordered.push(...page.items.map((post) => post.sourceId));
        cursor = page.nextCursor;

        if (!cursor) {
          break;
        }
      }

      expect(ordered).toEqual(pool.orderedPostIds);
      await expectSourceError(pools.getPool(pool.unknownId), "not_found");
      await expectSourceError(pools.listPoolPosts(pool.unknownId, { cursor: null, limit: 2 }), "not_found");
    });

    it("reads a Post's notes in the Source's pixels", async () => {
      const { adapter, notesPostId } = await create();
      const { notes } = adapter.reads;

      if (!notes) {
        return;
      }

      expect(notesPostId).toBeDefined();

      const list = await notes.listNotes(notesPostId ?? "");

      expect(list.length).toBeGreaterThan(0);

      for (const note of list) {
        expect(note.width).toBeGreaterThan(0);
        expect(note.height).toBeGreaterThan(0);
      }
    });

    it("scans its catalog: tags with names, categories and counts, the known tag among them", async () => {
      const { adapter, catalogTag } = await create();
      const { catalog } = adapter.reads;

      if (!catalog) {
        return;
      }

      expect(catalogTag).toBeDefined();

      const scanned = [];

      for await (const page of catalog.scan()) {
        scanned.push(...page);
      }

      expect(scanned.length).toBeGreaterThan(0);

      for (const tag of scanned) {
        expect(tag.name.length).toBeGreaterThan(0);
        expect(tagCategorySchema.safeParse(tag.category).success).toBe(true);
        expect(Number.isInteger(tag.postCount)).toBe(true);
        expect(tag.postCount).toBeGreaterThanOrEqual(0);
      }

      expect(scanned.find((tag) => tag.name === catalogTag?.name)?.category).toBe(catalogTag?.category);
    });
  });
}
