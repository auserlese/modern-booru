import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { deflateSync, crc32 } from "node:zlib";

import { z } from "zod";

const fixtureDir = new URL("./fixtures/danbooru/", import.meta.url);

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(name, fixtureDir), "utf8"));
}

const rawPostSchema = z.looseObject({
  id: z.number(),
  rating: z.string(),
  score: z.number(),
  image_width: z.number(),
  image_height: z.number(),
  md5: z.string(),
  tag_string: z.string(),
});
type RawPost = z.infer<typeof rawPostSchema>;

const rawTagSchema = z.looseObject({ name: z.string() });

const CDN = "https://cdn.donmai.us";

/** The recorded posts plus two synthetic unsafe ones, so Safe mode has something to hide. Newest id first, like Danbooru. */
function buildDataset(extraPosts: number): RawPost[] {
  const recorded = [
    ...z.array(rawPostSchema).parse(fixture("posts-page-1.json")),
    ...z.array(rawPostSchema).parse(fixture("posts-page-2.json")),
    ...z.array(rawPostSchema).parse(fixture("post-video.json")),
  ];
  const [template] = recorded;

  if (!template) {
    throw new Error("fixtures are empty");
  }

  const unsafe = [
    { ...template, id: 12607002, rating: "e", score: 90 },
    { ...template, id: 12607001, rating: "q", score: 80 },
  ];

  // Clones with their own md5 (so their image URLs differ) give a long feed to scroll and page through.
  const lowest = Math.min(...recorded.map((post) => post.id));
  const clones = Array.from({ length: extraPosts }, (_, index) => {
    const source = recorded[index % recorded.length] ?? template;
    const md5 = (index + 1).toString(16).padStart(32, "0");
    const text = JSON.stringify({ ...source, id: lowest - index - 1 }).replaceAll(source.md5, md5);

    return rawPostSchema.parse(JSON.parse(text));
  });

  return [...recorded, ...unsafe, ...clones].toSorted((a, b) => b.id - a.id);
}

function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}

function png(width: number, height: number, hue: number): Buffer {
  const rows: Buffer[] = [];

  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);

    for (let x = 0; x < width; x++) {
      const t = (x + y) / (width + height);
      row[1 + x * 3] = Math.round(40 + 160 * t * Math.abs(Math.sin(hue)));
      row[2 + x * 3] = Math.round(40 + 160 * (1 - t) * Math.abs(Math.cos(hue)));
      row[3 + x * 3] = Math.round(90 + 120 * t);
    }

    rows.push(row);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(2, 9);

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Tag relations the fake knows: `landscape` is an alias of `scenery`, and `tree` implies `nature`. */
const aliases: [string, string][] = [["landscape", "scenery"]];
const implications: [string, string][] = [["tree", "nature"]];

const COMPARE = /^(>=|<=|>|<|=)?(-?\d+)$/;
const RANGE = /^(-?\d+)?\.\.(-?\d+)?$/;

/** One Danbooru search term as a predicate over a raw post. Independent of the Query package on purpose. */
function conditionOf(term: string): (post: RawPost) => boolean {
  const numeric = /^(score|favcount|width|height|id):(.+)$/.exec(term);

  if (!numeric) {
    const pattern = new RegExp(
      `^${term.replace(/[.+?^${}()|[\]\\]/g, String.raw`\$&`).replaceAll("*", ".*")}$`
    );

    return (post) => post.tag_string.split(" ").some((tag) => pattern.test(tag));
  }

  const [, key = "", expression = ""] = numeric;
  const value = (post: RawPost) =>
    ({
      score: post.score,
      favcount: Number(post.fav_count ?? 0),
      width: post.image_width,
      height: post.image_height,
      id: post.id,
    })[key] ?? 0;
  const range = RANGE.exec(expression);

  if (range) {
    const min = range[1] === undefined ? -Infinity : Number(range[1]);
    const max = range[2] === undefined ? Infinity : Number(range[2]);

    return (post) => value(post) >= min && value(post) <= max;
  }

  const compare = COMPARE.exec(expression);
  const operand = Number(compare?.[2]);

  return (post) => {
    switch (compare?.[1] ?? "=") {
      case ">":
        return value(post) > operand;
      case ">=":
        return value(post) >= operand;
      case "<":
        return value(post) < operand;
      case "<=":
        return value(post) <= operand;
      default:
        return value(post) === operand;
    }
  };
}

export type Failure = { status: number; headers?: Record<string, string>; body?: string };

export type FakeDanbooru = {
  /** Origin to hand to the adapter as DANBOORU_BASE_URL. */
  url: string;
  /** Every request received, as `path?query`. */
  requests: string[];
  /** The next `times` API requests fail with this answer. */
  fail(failure: Failure, times?: number): void;
  reset(): void;
  close(): Promise<void>;
};

export type FakeDanbooruOptions = {
  port?: number;
  /** Rewrites the CDN host in every file URL, so a browser pipeline can load images from here instead of the real CDN. */
  cdnOrigin?: string;
  /** How many extra synthetic posts to append, for scrolling and paging. */
  extraPosts?: number;
};

export async function startFakeDanbooru(options: FakeDanbooruOptions = {}): Promise<FakeDanbooru> {
  const dataset = buildDataset(options.extraPosts ?? 0);
  const tagTable = [
    ...z.array(rawTagSchema).parse(fixture("tags-post.json")),
    ...z.array(rawTagSchema).parse(fixture("tags-search.json")),
  ];
  const autocomplete = z
    .array(z.looseObject({ value: z.string() }))
    .parse(fixture("autocomplete.json"));
  const tagLimitError = fixture("error-tag-limit.json");
  const requests: string[] = [];
  let failures: { failure: Failure; remaining: number } | null = null;

  const json = (res: ServerResponse, status: number, body: unknown) => {
    const text = JSON.stringify(body);
    res.writeHead(status, { "content-type": "application/json" });
    res.end(options.cdnOrigin ? text.replaceAll(CDN, options.cdnOrigin) : text);
  };

  const handleApi = (url: URL, res: ServerResponse) => {
    if (failures && failures.remaining > 0) {
      failures.remaining -= 1;
      res.writeHead(failures.failure.status, failures.failure.headers);
      res.end(failures.failure.body ?? "");
      return;
    }

    const limit = Number(url.searchParams.get("limit") ?? 20);

    if (url.pathname === "/posts.json") {
      const terms = (url.searchParams.get("tags") ?? "").split(/\s+/).filter(Boolean);
      const ratings = terms
        .find((term) => term.startsWith("rating:"))
        ?.slice("rating:".length)
        .split(",");
      // Like Danbooru for an anonymous reader (checked live): rating, order, filetype and score are free, everything else counts.
      const searched = terms.filter((term) => !/^(rating|order|filetype):/.test(term));
      const counted = searched.filter((term) => !term.startsWith("score:"));

      if (counted.length > 2) {
        json(res, 422, tagLimitError);
        return;
      }

      let matches = dataset.filter((post) => !ratings || ratings.includes(post.rating));
      const conditions = searched.map((term) => {
        const mode = term.startsWith("-") ? "not" : term.startsWith("~") ? "or" : "and";

        return { mode, test: conditionOf(mode === "and" ? term : term.slice(1)) };
      });

      matches = matches.filter((post) => {
        const ors = conditions.filter((condition) => condition.mode === "or");

        return (
          conditions.every(
            ({ mode, test }) => mode === "or" || (mode === "and" ? test(post) : !test(post))
          ) &&
          (ors.length === 0 || ors.some((condition) => condition.test(post)))
        );
      });

      if (terms.includes("order:score")) {
        matches = matches.toSorted((a, b) => b.score - a.score || b.id - a.id);
      }

      const page = url.searchParams.get("page") ?? "1";

      if (page.startsWith("b")) {
        matches = matches.filter((post) => post.id < Number(page.slice(1)));
      } else {
        matches = matches.slice((Number(page) - 1) * limit);
      }

      json(res, 200, matches.slice(0, limit));
      return;
    }

    const relation = /^\/tag_(aliases|implications)\.json$/.exec(url.pathname);

    if (relation) {
      const names = (url.searchParams.get("search[antecedent_name_comma]") ?? "").split(",");
      const table = relation[1] === "aliases" ? aliases : implications;

      json(
        res,
        200,
        table
          .filter(([antecedent]) => names.includes(antecedent))
          .map(([antecedent, consequent]) => ({
            antecedent_name: antecedent,
            consequent_name: consequent,
            status: "active",
          }))
      );
      return;
    }

    const single = /^\/posts\/(\d+)\.json$/.exec(url.pathname);

    if (single) {
      const post = dataset.find((candidate) => String(candidate.id) === single[1]);

      if (post) {
        json(res, 200, post);
      } else {
        json(res, 404, { success: false, error: "ActiveRecord::RecordNotFound" });
      }
      return;
    }

    if (url.pathname === "/tags.json") {
      const names = (url.searchParams.get("search[name_comma]") ?? "").split(",");
      json(
        res,
        200,
        tagTable.filter((tag) => names.includes(tag.name))
      );
      return;
    }

    if (url.pathname === "/autocomplete.json") {
      const query = url.searchParams.get("search[query]") ?? "";
      json(res, 200, autocomplete.filter((entry) => entry.value.includes(query)).slice(0, limit));
      return;
    }

    json(res, 404, { success: false });
  };

  const handleImage = (url: URL, res: ServerResponse) => {
    const md5 = /[0-9a-f]{32}/.exec(url.pathname)?.[0];
    const post = dataset.find((candidate) => candidate.md5 === md5);
    const box = Number(
      /\/(\d+)x\1\//.exec(url.pathname)?.[1] ?? (url.pathname.includes("/sample/") ? 850 : 1280)
    );
    const scale = Math.min(1, box / Math.max(post?.image_width ?? 1, post?.image_height ?? 1));
    const width = Math.max(1, Math.round((post?.image_width ?? box) * scale));
    const height = Math.max(1, Math.round((post?.image_height ?? box) * scale));

    res.writeHead(200, { "content-type": "image/png" });
    res.end(png(width, height, Number.parseInt((md5 ?? "0").slice(0, 4), 16)));
  };

  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://fake");

    if (url.pathname.endsWith(".json")) {
      requests.push(`${url.pathname}${url.search}`);
      handleApi(url, res);
    } else {
      handleImage(url, res);
    }
  });

  await new Promise<void>((resolve) => server.listen(options.port ?? 0, "0.0.0.0", resolve));
  const address = server.address();

  if (typeof address !== "object" || address === null) {
    throw new Error("fake upstream is not listening on a port");
  }

  const { port } = address;

  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    fail(failure, times = 1) {
      failures = { failure, remaining: times };
    },
    reset() {
      failures = null;
      requests.length = 0;
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
