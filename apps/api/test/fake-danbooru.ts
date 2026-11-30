import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { deflateSync, crc32 } from "node:zlib";

import { z } from "zod";

const fixtureDir = new URL("./fixtures/danbooru/", import.meta.url);
const mediaDir = new URL("./fixtures/media/", import.meta.url);

/** A real, playable clip and a real animated gif, so a browser and imagor can decode what the fake serves. */
const VIDEO_EXTENSIONS = new Set(["mp4", "webm"]);
const clip = readFileSync(new URL("clip.webm", mediaDir));
const animatedGif = readFileSync(new URL("anim.gif", mediaDir));
const CLIP_DURATION = 4;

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

const GIF_TAG = "gifdemo";

/** The recorded video, as a webm the browser can play: same post, the clip's own size and duration. */
function asPlayableVideo(post: RawPost): RawPost {
  const text = JSON.stringify(post)
    .replaceAll(".mp4", ".webm")
    .replaceAll('"file_ext":"mp4"', '"file_ext":"webm"')
    .replaceAll(String(post.file_size), String(clip.length));

  return rawPostSchema.parse(JSON.parse(text));
}

/** Every recorded video is served as the clip; an mp4 left alone would be answered with an image that ignores Range. */
const playableIfVideo = (post: RawPost): RawPost =>
  JSON.stringify(post).includes('"file_ext":"mp4"') ? asPlayableVideo(post) : post;

const gifMediaSchema = z.looseObject({
  variants: z.array(
    z.looseObject({ type: z.string(), url: z.string(), width: z.number(), height: z.number() })
  ),
});

/** A gif post, found only by searching `gifdemo` so it does not shift the feed the browse e2e pages through. */
function gifPost(template: RawPost): RawPost {
  const md5 = "9".repeat(32);
  const text = JSON.stringify({ ...template, id: 12607003 })
    .replaceAll(template.md5, md5)
    .replaceAll('"file_ext":"jpg"', '"file_ext":"gif"');
  const post = rawPostSchema.extend({ media_asset: gifMediaSchema }).parse(JSON.parse(text));
  const variants = post.media_asset.variants.flatMap((variant) => {
    // A gif has no still sample; its own file is what moves.
    if (variant.type === "sample") {
      return [];
    }

    if (variant.type === "original") {
      return [{ ...variant, url: variant.url.replace(/\.jpg$/, ".gif"), width: 96, height: 72 }];
    }

    return [variant];
  });
  const original = variants.find((variant) => variant.type === "original");

  return rawPostSchema.parse({
    ...post,
    file_url: original?.url,
    large_file_url: undefined,
    image_width: 96,
    image_height: 72,
    file_size: animatedGif.length,
    tag_string: `${GIF_TAG} animated_gif`,
    media_asset: { ...post.media_asset, variants, file_size: animatedGif.length },
  });
}

/** The recorded posts plus two synthetic unsafe ones, so Safe mode has something to hide. Newest id first, like Danbooru. */
function buildDataset(extraPosts: number): RawPost[] {
  const recorded = [
    ...z.array(rawPostSchema).parse(fixture("posts-page-1.json")),
    ...z.array(rawPostSchema).parse(fixture("posts-page-2.json")).map(playableIfVideo),
    ...z.array(rawPostSchema).parse(fixture("post-video.json")).map(asPlayableVideo),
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

  // Well liked general-rated images, oldest in the feed, for the login art (`rating:g score:>150`).
  const popular = Array.from({ length: 6 }, (_, index) => {
    const source = recorded.find((post) => post.rating === "g" && !VIDEO_EXTENSIONS.has(String(post.file_ext))) ?? template;
    const md5 = (0xf000 + index).toString(16).padStart(32, "0");
    const text = JSON.stringify({ ...source, id: lowest - extraPosts - index - 1, score: 200 + index, fav_count: 0, tag_string: "showcase absurdres", tag_string_general: "showcase absurdres", tag_string_artist: "", tag_string_character: "", tag_string_copyright: "", tag_string_meta: "" }).replaceAll(source.md5, md5);

    return rawPostSchema.parse(JSON.parse(text));
  });

  return [...recorded, ...unsafe, ...clones, ...popular, gifPost(template)].toSorted((a, b) => b.id - a.id);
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

export type FakeRelation = { antecedent: string; consequent: string; created_at?: string };

/** Tag relations the fake knows: `landscape` is an alias of `scenery`, and `tree` implies `nature`. */
const defaultAliases = (): FakeRelation[] => [{ antecedent: "landscape", consequent: "scenery" }];
const defaultImplications = (): FakeRelation[] => [{ antecedent: "tree", consequent: "nature" }];

const poolDate = "2026-02-03T04:05:06.000-05:00";

/** Pools as `pools.json` answers them: the whole ordered id list rides along. 12999999 is a Post the reader cannot see. */
const pools = [
  {
    id: 7001,
    name: "scenery_cats",
    description: "Cats on [b]cliffs[/b]. <script>alert(1)</script>",
    category: "series",
    post_ids: [12606674, 12999999, 12606686, 12606671, 12607104],
    post_count: 5,
    is_deleted: false,
    is_active: true,
    created_at: poolDate,
    updated_at: poolDate,
  },
  {
    id: 7002,
    name: "ichika_set",
    description: "",
    category: "collection",
    post_ids: [12604124, 12604088, 12604036],
    post_count: 3,
    is_deleted: false,
    is_active: true,
    created_at: poolDate,
    updated_at: poolDate,
  },
  {
    id: 7003,
    name: "gone_pool",
    description: "",
    category: "series",
    post_ids: [],
    post_count: 0,
    is_deleted: true,
    is_active: false,
    created_at: poolDate,
    updated_at: poolDate,
  },
];

/** Notes in the original image's pixels (post 12607104 is 2480 by 2480). One is inactive, one carries markup. */
const notes = [
  { id: 501, post_id: 12607104, x: 248, y: 496, width: 620, height: 310, version: 2, is_active: true, body: "Hello<br>there", created_at: poolDate, updated_at: poolDate },
  { id: 502, post_id: 12607104, x: 1240, y: 1240, width: 248, height: 124, version: 1, is_active: true, body: "<b>Bold</b> <img src=x onerror=alert(1)>&lt;script&gt;alert(2)&lt;/script&gt;", created_at: poolDate, updated_at: poolDate },
  { id: 503, post_id: 12607104, x: 0, y: 0, width: 100, height: 100, version: 3, is_active: false, body: "deleted note", created_at: poolDate, updated_at: poolDate },
];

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

  // A comma list of ids, the form Pool pages use to fetch Posts: `id:1,2,3`.
  if (key === "id" && expression.includes(",")) {
    const ids = new Set(expression.split(",").map(Number));

    return (post) => ids.has(post.id);
  }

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

/** A request for a video or gif file, with the headers the "CDN" saw. */
export type MediaRequest = {
  path: string;
  method: string;
  range: string | null;
  headers: IncomingMessage["headers"];
};

/** The one key the fake accepts for writes and signed reads. A request with any other Basic login is refused with 401. */
export const FAKE_DANBOORU_KEY = { user: "e2e-user", secret: "e2e-danbooru-key" };

function signedIn(req: IncomingMessage): "valid" | "invalid" | "absent" {
  const [scheme, encoded] = (req.headers.authorization ?? "").split(" ");

  if (scheme !== "Basic") {
    return "absent";
  }

  const [user = "", ...rest] = Buffer.from(encoded ?? "", "base64").toString().split(":");

  return user === FAKE_DANBOORU_KEY.user && rest.join(":") === FAKE_DANBOORU_KEY.secret ? "valid" : "invalid";
}

/** One write the fake received: what the adapter really sent. */
export type WriteRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  form: Record<string, string>;
  authorization: string | null;
  userAgent: string | null;
};

type FakeComment = { id: number; post_id: number; body: string; score: number; created_at: string; creator: { name: string } };

export type FakeDanbooru = {
  /** Writes, in order. */
  writes: WriteRequest[];
  /** What the fake's one signed-in user has done. */
  state: { favorites: number[]; votes: Record<string, number>; comments: FakeComment[] };
  /** The next `times` write requests fail with this answer. */
  failWrites(failure: Failure, times?: number): void;
  /** Replaces what the signed-in user favorited and voted on the site, as if done there. */
  setHistory(history: { favorites: number[]; votes?: Record<number, 1 | -1> }): void;
  /** Replaces the tags `/tags.json` lists when no names are asked for, as the Tag catalog scan reads them. Ids and `updated_at` decide paging and deltas. */
  setCatalog(tags: FakeCatalogTag[]): void;
  /** Replaces the active aliases and implications. An edge with no `created_at` is from 2020; ids follow the order given. */
  setRelations(relations: { aliases?: FakeRelation[]; implications?: FakeRelation[] }): void;
  /** While on, `/tags.json` answers a lookup by name with a 500, as when a test forbids asking the Source for counts. */
  refuseTagLookups(on: boolean): void;
  /** Origin to hand to the adapter as DANBOORU_BASE_URL. */
  url: string;
  /** Every request received, as `path?query`. */
  requests: string[];
  /** The User-Agent of each API request in `requests`, in the same order. */
  userAgents: (string | null)[];
  /** Every video and gif file request received. */
  media: MediaRequest[];
  /** The next `times` API requests fail with this answer. */
  fail(failure: Failure, times?: number): void;
  /** The Post disappears from every endpoint, as when a Source deletes it. */
  deletePost(id: number): void;
  /** A new Post, newer than everything the fake has, tagged as given (space separated). Returns its id. */
  addPost(post: { tags: string; rating?: string; score?: number }): number;
  reset(): void;
  close(): Promise<void>;
};

export const FAKE_CLIP = { size: clip.length, duration: CLIP_DURATION };

export type FakeCatalogTag = { id: number; name: string; category: number; post_count: number; updated_at: string };

export type FakeDanbooruOptions = {
  port?: number;
  /** Rewrites the CDN host in every file URL, so a pipeline loads files from here instead of the real CDN. "self" means this server. */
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
  // A renamed tag keeps no Posts on the real site, so an alias's old name is not in what it lists.
  const defaultCatalog = (): FakeCatalogTag[] =>
    tagTable.filter((tag) => !defaultAliases().some(({ antecedent }) => antecedent === tag.name)).map((tag, index) => ({
      id: index + 1,
      name: tag.name,
      category: Number(tag.category ?? 0),
      post_count: Number(tag.post_count ?? 0),
      updated_at: "2020-01-01T00:00:00.000Z",
    }));
  let catalog = defaultCatalog();
  let aliases = defaultAliases();
  let implications = defaultImplications();
  let refuseLookups = false;
  const requests: string[] = [];
  const userAgents: (string | null)[] = [];
  const added: number[] = [];
  // "self" points file URLs back at this server, whose port is only known once it listens.
  let cdnOrigin = options.cdnOrigin === "self" ? undefined : options.cdnOrigin;
  const media: MediaRequest[] = [];
  let failures: { failure: Failure; remaining: number } | null = null;
  let writeFailures: { failure: Failure; remaining: number } | null = null;
  const writes: WriteRequest[] = [];
  const favorites = new Set<number>();
  const votes = new Map<number, number>();
  const comments: FakeComment[] = [
    {
      id: 1,
      post_id: 12607104,
      body: "Lovely colors.",
      score: 3,
      created_at: "2026-01-02T10:00:00.000Z",
      creator: { name: "first_commenter" },
    },
  ];
  const state = () => ({
    favorites: [...favorites],
    votes: Object.fromEntries(votes),
    comments,
  });

  const json = (res: ServerResponse, status: number, body: unknown) => {
    const text = JSON.stringify(body);
    res.writeHead(status, { "content-type": "application/json" });
    res.end(cdnOrigin ? text.replaceAll(CDN, cdnOrigin) : text);
  };

  /** Danbooru's write routes (favorites, post votes, comments). Repeats answer 422 or 404 like the real site's controllers. */
  const handleWrite = (req: IncomingMessage, url: URL, form: Record<string, string>, res: ServerResponse) => {
    writes.push({
      method: req.method ?? "",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      form,
      authorization: req.headers.authorization ?? null,
      userAgent: req.headers["user-agent"] ?? null,
    });

    if (signedIn(req) !== "valid") {
      json(res, 401, { success: false, error: "Authentication failed" });
      return;
    }

    if (writeFailures && writeFailures.remaining > 0) {
      writeFailures.remaining -= 1;
      res.writeHead(writeFailures.failure.status, writeFailures.failure.headers);
      res.end(writeFailures.failure.body ?? "");
      return;
    }

    const method = req.method ?? "";
    const postFavorite = /^\/favorites(?:\/(\d+))?\.json$/.exec(url.pathname);
    const postVote = /^\/posts\/(\d+)\/votes\.json$/.exec(url.pathname);

    if (postFavorite && method === "POST") {
      const id = Number(form.post_id);

      if (!dataset.some((post) => post.id === id)) {
        json(res, 404, { success: false });
      } else if (favorites.has(id)) {
        json(res, 422, { success: false, error: "Favorite already exists" });
      } else {
        favorites.add(id);
        json(res, 200, { id });
      }
      return;
    }

    if (postFavorite?.[1] && method === "DELETE") {
      const id = Number(postFavorite[1]);

      if (favorites.delete(id)) {
        json(res, 200, { id });
      } else {
        json(res, 404, { success: false });
      }
      return;
    }

    if (postVote && method === "POST") {
      const id = Number(postVote[1]);
      const score = Number(form.score);

      if (votes.has(id)) {
        json(res, 422, { success: false, error: "You have already voted for this post" });
      } else if (score === 1 || score === -1) {
        votes.set(id, score);
        json(res, 200, { id, score });
      } else {
        json(res, 422, { success: false });
      }
      return;
    }

    if (postVote && method === "DELETE") {
      if (votes.delete(Number(postVote[1]))) {
        json(res, 200, {});
      } else {
        json(res, 404, { success: false });
      }
      return;
    }

    if (url.pathname === "/comments.json" && method === "POST") {
      const body = form["comment[body]"] ?? "";

      if (body.toLowerCase().includes("spam")) {
        json(res, 422, { success: false, error: "Body is not allowed" });
        return;
      }

      const comment = {
        id: comments.length + 1,
        post_id: Number(form["comment[post_id]"]),
        body,
        score: 1,
        created_at: new Date().toISOString(),
        creator: { name: FAKE_DANBOORU_KEY.user },
      };

      comments.push(comment);
      json(res, 201, comment);
      return;
    }

    json(res, 404, { success: false });
  };

  const addPost: FakeDanbooru["addPost"] = ({ tags, rating = "g", score = 5 }) => {
    const template = dataset.find(
      (post) => !post.tag_string.includes(GIF_TAG) && post.rating === "g" && !VIDEO_EXTENSIONS.has(String(post.file_ext))
    );

    if (!template) {
      throw new Error("fixtures are empty");
    }

    const id = Math.max(...dataset.map((post) => post.id)) + 1;
    const md5 = id.toString(16).padStart(32, "a");
    const text = JSON.stringify({ ...template, id, rating, score, created_at: new Date().toISOString(), tag_string: tags, tag_string_general: tags, tag_string_artist: "", tag_string_character: "", tag_string_copyright: "", tag_string_meta: "" }).replaceAll(
      template.md5,
      md5
    );

    dataset.unshift(rawPostSchema.parse(JSON.parse(text)));
    added.push(id);

    return id;
  };

  const handleApi = (req: IncomingMessage, url: URL, res: ServerResponse) => {
    if (failures && failures.remaining > 0) {
      failures.remaining -= 1;
      res.writeHead(failures.failure.status, failures.failure.headers);
      res.end(failures.failure.body ?? "");
      return;
    }

    const limit = Number(url.searchParams.get("limit") ?? 20);

    if (url.pathname === "/comments.json") {
      const postId = Number(url.searchParams.get("search[post_id]"));

      json(res, 200, comments.filter((comment) => comment.post_id === postId));
      return;
    }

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

      let matches = dataset.filter(
        (post) =>
          (!ratings || ratings.includes(post.rating)) &&
          (!post.tag_string.includes(GIF_TAG) || terms.includes(GIF_TAG))
      );
      // The signed-in user's own history, as `ordfav:`, `upvote:` and `downvote:` search it. Anyone else sees none of it.
      const own = searched.find((term) => /^(ordfav|upvote|downvote):/.test(term));

      if (own) {
        const mine = signedIn(req) === "valid" && own.endsWith(`:${FAKE_DANBOORU_KEY.user}`);

        matches = matches.filter((post) =>
          !mine
            ? false
            : own.startsWith("ordfav:")
              ? favorites.has(post.id)
              : votes.get(post.id) === (own.startsWith("upvote:") ? 1 : -1)
        );
      }

      const conditions = searched.filter((term) => term !== own).map((term) => {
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

    if (url.pathname === "/pools.json") {
      const contains = (url.searchParams.get("search[name_contains]") ?? "").toLowerCase();
      const rows = pools.filter(
        (pool) =>
          !(url.searchParams.get("search[is_deleted]") === "false" && pool.is_deleted) &&
          pool.name.includes(contains.replaceAll(" ", "_"))
      );
      const page = Number(url.searchParams.get("page") ?? 1);

      json(res, 200, rows.slice((page - 1) * limit, page * limit));
      return;
    }

    const pool = /^\/pools\/(\d+)\.json$/.exec(url.pathname);

    if (pool) {
      const found = pools.find((candidate) => String(candidate.id) === pool[1]);

      if (found) {
        json(res, 200, found);
      } else {
        json(res, 404, { success: false, error: "ActiveRecord::RecordNotFound" });
      }
      return;
    }

    if (url.pathname === "/notes.json") {
      json(res, 200, notes.filter((note) => String(note.post_id) === url.searchParams.get("search[post_id]")));
      return;
    }

    if (url.pathname === "/iqdb_queries.json") {
      const wanted = url.searchParams.get("search[post_id]");

      json(
        res,
        200,
        wanted === "12607104"
          ? [
              { post_id: 12607104, score: 100, post: dataset.find((post) => post.id === 12607104) },
              { post_id: 12606686, score: 91.5, post: dataset.find((post) => post.id === 12606686) },
              { post_id: 12606674, score: 73.2, post: dataset.find((post) => post.id === 12606674) },
              { post_id: 1, score: 50, post: { id: 1, broken: true } },
            ]
          : []
      );
      return;
    }

    const relation = /^\/tag_(aliases|implications)\.json$/.exec(url.pathname);

    if (relation) {
      const table = relation[1] === "aliases" ? aliases : implications;
      const asked = url.searchParams.get("search[antecedent_name_comma]");
      const before = /^<(\d+)$/.exec(url.searchParams.get("search[id]") ?? "")?.[1];
      const rows = table
        .map((edge, index) => ({ edge, id: index + 1 }))
        .filter(
          ({ edge, id }) =>
            (asked === null || asked.split(",").includes(edge.antecedent)) &&
            (before === undefined || id < Number(before))
        )
        .toReversed()
        .slice(0, limit)
        .map(({ edge, id }) => ({
          id,
          antecedent_name: edge.antecedent,
          consequent_name: edge.consequent,
          status: "active",
          created_at: edge.created_at ?? "2020-01-01T00:00:00.000Z",
        }));

      json(res, 200, rows);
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
      const asked = url.searchParams.get("search[name_comma]");

      if (asked === null) {
        // The catalog scan: newest id first, bounded by an id cursor and an update time, like the real site.
        const before = /^<(\d+)$/.exec(url.searchParams.get("search[id]") ?? "")?.[1];
        const after = /^>(.+)$/.exec(url.searchParams.get("search[updated_at]") ?? "")?.[1];
        const hideEmpty = url.searchParams.get("search[hide_empty]") === "true";
        const page = catalog
          .filter(
            (tag) =>
              (before === undefined || tag.id < Number(before)) &&
              (after === undefined || Date.parse(tag.updated_at) > Date.parse(after)) &&
              (!hideEmpty || tag.post_count > 0)
          )
          .toSorted((a, b) => b.id - a.id)
          .slice(0, Math.min(limit, 1000));

        json(res, 200, page);
        return;
      }

      if (refuseLookups) {
        json(res, 500, { success: false, error: "tag lookups are refused" });
        return;
      }

      const names = asked.split(",");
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

  /** Serves the clip or the gif like a CDN: Content-Length, Accept-Ranges and single byte ranges. */
  const handleFile = (
    req: IncomingMessage,
    url: URL,
    res: ServerResponse,
    file: { bytes: Buffer; type: string }
  ) => {
    const range = req.headers.range ?? null;

    media.push({ path: url.pathname, method: req.method ?? "GET", range, headers: req.headers });
    const size = file.bytes.length;
    const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
    const base = { "content-type": file.type, "accept-ranges": "bytes" };

    if (!match) {
      res.writeHead(200, { ...base, "content-length": size });
      res.end(req.method === "HEAD" ? undefined : file.bytes);
      return;
    }

    const [, first = "", last = ""] = match;
    const start = first === "" ? size - Number(last) : Number(first);
    const end = first === "" || last === "" ? size - 1 : Math.min(Number(last), size - 1);

    if (start >= size || end < start) {
      res.writeHead(416, { ...base, "content-range": `bytes */${size}` });
      res.end();
      return;
    }

    res.writeHead(206, {
      ...base,
      "content-range": `bytes ${start}-${end}/${size}`,
      "content-length": end - start + 1,
    });
    res.end(req.method === "HEAD" ? undefined : file.bytes.subarray(start, end + 1));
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

    const bytes = png(width, height, Number.parseInt((md5 ?? "0").slice(0, 4), 16));

    // A real CDN states the length; imagor reads a body of unknown length twice before it keeps it.
    res.writeHead(200, { "content-type": "image/png", "content-length": bytes.length });
    res.end(bytes);
  };

  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://fake");

    if (url.pathname === "/__fake/add-post") {
      const id = addPost({
        tags: url.searchParams.get("tags") ?? "",
        ...(url.searchParams.has("rating") ? { rating: url.searchParams.get("rating") ?? "g" } : {}),
      });

      json(res, 200, { id });
    } else if (url.pathname === "/__fake/state") {
      json(res, 200, { ...state(), writes });
    } else if (url.pathname === "/__fake/fail-writes") {
      writeFailures = {
        failure: { status: Number(url.searchParams.get("status") ?? 503) },
        remaining: Number(url.searchParams.get("times") ?? 1),
      };
      json(res, 200, {});
    } else if (url.pathname === "/__fake/reset-writes") {
      writeFailures = null;
      writes.length = 0;
      favorites.clear();
      votes.clear();
      comments.splice(1);
      json(res, 200, {});
    } else if (req.method === "POST" || req.method === "DELETE") {
      const chunks: Buffer[] = [];

      req.on("data", (part: Buffer) => chunks.push(part));
      req.on("end", () =>
        handleWrite(req, url, Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString())), res)
      );
    } else if (url.pathname.endsWith(".json")) {
      if (signedIn(req) === "invalid") {
        json(res, 401, { success: false, error: "Authentication failed" });
        return;
      }

      requests.push(`${url.pathname}${url.search}`);
      userAgents.push(req.headers["user-agent"] ?? null);
      handleApi(req, url, res);
    } else if (/\/original\/.*\.webm$/.test(url.pathname)) {
      handleFile(req, url, res, { bytes: clip, type: "video/webm" });
    } else if (/\/original\/.*\.gif$/.test(url.pathname)) {
      handleFile(req, url, res, { bytes: animatedGif, type: "image/gif" });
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

  if (options.cdnOrigin === "self") {
    cdnOrigin = `http://127.0.0.1:${port}`;
  }

  return {
    writes,
    get state() {
      return state();
    },
    failWrites(failure, times = 1) {
      writeFailures = { failure, remaining: times };
    },
    setHistory(history) {
      favorites.clear();
      votes.clear();

      for (const id of history.favorites) {
        favorites.add(id);
      }

      for (const [id, value] of Object.entries(history.votes ?? {})) {
        votes.set(Number(id), value);
      }
    },
    setCatalog(tags) {
      catalog = tags;
    },
    setRelations(relations) {
      aliases = relations.aliases ?? [];
      implications = relations.implications ?? [];
    },
    refuseTagLookups(on) {
      refuseLookups = on;
    },
    url: `http://127.0.0.1:${port}`,
    requests,
    userAgents,
    media,
    fail(failure, times = 1) {
      failures = { failure, remaining: times };
    },
    addPost,
    deletePost(id) {
      const index = dataset.findIndex((post) => post.id === id);

      if (index >= 0) {
        dataset.splice(index, 1);
      }
    },
    reset() {
      failures = null;
      writeFailures = null;
      writes.length = 0;
      favorites.clear();
      votes.clear();
      comments.splice(1);
      requests.length = 0;
      userAgents.length = 0;
      media.length = 0;
      catalog = defaultCatalog();
      aliases = defaultAliases();
      implications = defaultImplications();
      refuseLookups = false;

      for (const id of added.splice(0)) {
        dataset.splice(dataset.findIndex((post) => post.id === id), 1);
      }
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
