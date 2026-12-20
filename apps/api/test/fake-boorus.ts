import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

/**
 * Offline stand-ins for the Sources that are not Danbooru. One synthetic dataset, rendered in each API's own
 * response shape (Gelbooru DAPI, Gelbooru 0.2 as Safebooru runs it, e621 with `v1=true`, Moebooru) and searched
 * with each site's own spelling of ratings, orders and metatags. Shapes follow the official API help pages and
 * the sites' open source (docs/sources.md says which is which); nothing here was recorded from a live site.
 */
export type FakeKind = "gelbooru" | "safebooru" | "e621" | "yandere" | "konachan";

type TagKind = "general" | "artist" | "copyright" | "character" | "meta" | "species" | "lore";
type Rating = "g" | "s" | "q" | "e";

type FakePost = {
  id: number;
  md5: string;
  createdAt: number;
  rating: Rating;
  score: number;
  favs: number;
  width: number;
  height: number;
  ext: "jpg" | "gif" | "webm";
  size: number;
  duration: number | null;
  tags: { name: string; kind: TagKind }[];
  source: string;
};

const VIDEO_SIZE = 2048;

function buildDataset(): FakePost[] {
  return Array.from({ length: 16 }, (_, i) => {
    const id = 5000 - i;
    const tags: FakePost["tags"] = [
      { name: "scenery", kind: "general" },
      { name: i % 2 === 0 ? "artist_one" : "artist_two", kind: "artist" },
      { name: "series_x", kind: "copyright" },
      { name: "highres", kind: "meta" },
    ];

    if (i % 2 === 1) {tags.push({ name: "tree", kind: "general" });}
    if (i % 3 === 0) {tags.push({ name: "sky", kind: "general" }, { name: "char_a", kind: "character" });}
    if (i % 4 === 0) {tags.push({ name: "moss", kind: "general" });}
    if (i % 5 === 0) {tags.push({ name: "blue_eyes", kind: "general" });}
    if (i % 4 === 1) {tags.push({ name: "felid", kind: "species" });}
    if (i === 2) {tags.push({ name: "lore_note", kind: "lore" });}

    const rating: Rating = i === 3 || i === 10 ? "e" : i === 5 || i === 12 ? "q" : i % 2 === 0 ? "g" : "s";
    const ext = i === 15 ? "webm" : i === 14 ? "gif" : "jpg";

    return {
      id,
      md5: createHash("md5").update(String(id)).digest("hex"),
      createdAt: 1_790_000_000 - i * 3600,
      rating,
      score: (i * 37) % 90,
      favs: i * 3 + 1,
      width: 1200 + i * 10,
      height: 900 + i * 5,
      ext,
      size: ext === "webm" ? VIDEO_SIZE : 100_000 + i,
      duration: ext === "webm" ? 4 : null,
      tags,
      source: i % 2 === 0 ? `https://www.pixiv.net/artworks/${1000 + i}` : "",
    };
  });
}

/** The one Pool each fake serves, in Pool order, and the notes of one Post (post 4990 is 1300 by 950 pixels). */
export const FAKE_POOL = { id: 31, name: "cat_adventures", postIds: [4996, 4990, 4998, 4991, 4999, 4777] };
export const FAKE_NOTES_POST_ID = 4990;
const fakeNotes = [
  { id: 71, post_id: 4990, x: 130, y: 95, width: 260, height: 190, version: 3, is_active: true, body: "First <b>note</b><br>second line" },
  { id: 72, post_id: 4990, x: 650, y: 475, width: 130, height: 95, version: 1, is_active: true, body: "<script>alert(1)</script>safe" },
  { id: 73, post_id: 4990, x: 0, y: 0, width: 10, height: 10, version: 1, is_active: false, body: "removed" },
];

type Order = { field: "id" | "score" | "favs" | "width" | "height"; desc: boolean };

const ORDERS: Record<string, Order> = {
  id: { field: "id", desc: false },
  "id:asc": { field: "id", desc: false },
  id_desc: { field: "id", desc: true },
  "id:desc": { field: "id", desc: true },
  score: { field: "score", desc: true },
  score_asc: { field: "score", desc: false },
  "score:desc": { field: "score", desc: true },
  "score:asc": { field: "score", desc: false },
  favcount: { field: "favs", desc: true },
  "width:desc": { field: "width", desc: true },
  "height:desc": { field: "height", desc: true },
};

const NUMERIC = /^(score|width|height|id|favcount):(>=|<=|>|<|=)?(-?\d+)(?:\.\.(-?\d+))?$/;

function ratingWord(kind: FakeKind, rating: Rating): string {
  if (kind === "gelbooru") {return { g: "general", s: "sensitive", q: "questionable", e: "explicit" }[rating];}
  if (kind === "safebooru") {
    return { g: "general", s: "general", q: "questionable", e: "explicit" }[rating];
  }

  if (kind === "yandere" || kind === "konachan") {
    return { g: "safe", s: "safe", q: "questionable", e: "explicit" }[rating];
  }

  return rating === "g" ? "s" : rating;
}

function ratingMatches(kind: FakeKind, post: FakePost, wanted: string): boolean {
  const word = ratingWord(kind, post.rating);

  return wanted === word || (kind !== "gelbooru" && kind !== "safebooru" && wanted === word[0]);
}

function numeric(post: FakePost, key: string): number {
  return { score: post.score, width: post.width, height: post.height, id: post.id, favcount: post.favs }[key] ?? 0;
}

/** Whether `post` satisfies one search token in this site's spelling. Returns null for tokens that are not conditions. */
function condition(kind: FakeKind, token: string): ((post: FakePost) => boolean) | null {
  const rating = /^rating:(.+)$/.exec(token);

  if (rating) {return (post) => ratingMatches(kind, post, rating[1] ?? "");}

  // `id:1,2,3`, how a Pool page asks for its Posts.
  const idList = /^id:(\d+(?:,\d+)+)$/.exec(token);

  if (idList) {
    const ids = new Set((idList[1] ?? "").split(",").map(Number));

    return (post) => ids.has(post.id);
  }

  const test = NUMERIC.exec(token);

  if (test) {
    const [, key = "", op = "=", first = "0", second] = test;

    if (second !== undefined) {
      return (post) => numeric(post, key) >= Number(first) && numeric(post, key) <= Number(second);
    }

    return (post) => {
      const value = numeric(post, key);
      const operand = Number(first);

      return op === ">" ? value > operand : op === ">=" ? value >= operand : op === "<" ? value < operand : op === "<=" ? value <= operand : value === operand;
    };
  }

  const pattern = new RegExp(`^${token.replace(/[.+?^${}()|[\]\\]/g, String.raw`\$&`).replaceAll("*", ".*")}$`);

  return (post) => post.tags.some((tag) => pattern.test(tag.name));
}

export type Search = { posts: FakePost[]; tooManyTags: boolean };

/** Everything this site's search would return for the text, newest first unless an order says otherwise. */
export function search(kind: FakeKind, dataset: FakePost[], text: string): Search {
  const tokens = text.split(/\s+/).filter(Boolean);
  const orderToken = tokens.findLast((token) => /^(order|sort):/.test(token));
  const order = orderToken ? ORDERS[orderToken.replace(/^(order|sort):/, "")] : undefined;
  const terms = tokens.filter((token) => !/^(order|sort):/.test(token));
  const checks = terms.flatMap((token) => {
    const mode = token.startsWith("-") ? "not" : token.startsWith("~") && kind === "e621" ? "or" : "and";
    const test = condition(kind, mode === "and" ? token : token.slice(1));

    return test ? [{ mode, test }] : [];
  });
  const ors = checks.filter((check) => check.mode === "or");
  let posts = dataset.filter(
    (post) =>
      checks.every((check) => check.mode === "or" || (check.mode === "and" ? check.test(post) : !check.test(post))) &&
      (ors.length === 0 || ors.some((check) => check.test(post)))
  );

  posts = posts.toSorted((a, b) => {
    const field = order?.field ?? "id";
    const desc = order?.desc ?? true;
    const left = field === "id" ? a.id : numeric(a, field === "favs" ? "favcount" : field);
    const right = field === "id" ? b.id : numeric(b, field === "favs" ? "favcount" : field);

    return (desc ? right - left : left - right) || b.id - a.id;
  });

  return { posts, tooManyTags: kind === "e621" && terms.length > 40 };
}

/** `path` limits the failure to requests whose path starts with it. */
export type Failure = { status: number; headers?: Record<string, string>; body?: string; path?: string };

export type FakeBooru = {
  /** Origin to hand to the adapter as the Source's base URL. */
  url: string;
  /** Every API request received, as `path?query`. */
  requests: string[];
  /** The headers of each API request, in the same order. */
  headers: IncomingMessage["headers"][];
  fail(failure: Failure, times?: number): void;
  /** e621 only: the next tags export is listed with a checksum that does not match the file. Cleared by `reset`. */
  corruptExport(): void;
  /** e621 only: replaces the active aliases and implications. Cleared by `reset`. */
  setRelations(relations: { aliases?: FakeE621Relation[]; implications?: FakeE621Relation[] }): void;
  reset(): void;
  close(): Promise<void>;
};

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const tableOf = (dataset: FakePost[]) => {
  const names = new Map<string, { kind: TagKind; count: number }>();

  for (const post of dataset) {
    for (const tag of post.tags) {
      const known = names.get(tag.name);

      names.set(tag.name, { kind: tag.kind, count: (known?.count ?? 0) + 1 });
    }
  }

  return [...names].map(([name, value], index) => ({ id: index + 1, name, kind: value.kind, count: value.count }));
};

const send = (res: ServerResponse, status: number, body: unknown, type = "application/json") => {
  res.writeHead(status, { "content-type": type });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
};

const thumbSize = (post: FakePost) => ({ width: 200, height: Math.max(1, Math.round((post.height * 200) / post.width)) });

const sampleSize = (post: FakePost) => ({ width: 850, height: Math.max(1, Math.round((post.height * 850) / post.width)) });

const dateText = (post: FakePost) => new Date(post.createdAt * 1000).toUTCString().replace(/^(\w+), (\d+) (\w+) (\d+) ([\d:]+) GMT$/, "$1 $3 $2 $5 +0000 $4");

const tagString = (post: FakePost) => post.tags.map((tag) => tag.name).join(" ");

const code = (tagKind: TagKind) => ({ general: 0, artist: 1, copyright: 3, character: 4, meta: 5, species: 5, lore: 0 }[tagKind]);

export type FakeKey = { user: string; secret: string; passwordHash?: string };

export type FakeBooruOptions = {
  port?: number;
  /**
   * A key this fake knows. With it set, a request that signs in with anything else is refused (401, or 403 on
   * Moebooru), Gelbooru refuses unsigned requests too, and a request signed in with it also sees one extra post
   * (`KEYED_POST_ID`), so a test can tell a keyed answer from an anonymous one.
   */
  key?: FakeKey | FakeKey[];
  /** Origin the file URLs point at, for a browser that cannot reach 127.0.0.1. */
  cdnOrigin?: string;
};

/** e621 category codes the tags export carries beyond the dataset's own: a contributor, an invalid tag, a tag with no Posts. */
export const E621_EXPORT_EXTRAS = [
  { id: 9001, name: "contrib_user", category: 2, count: 3 },
  { id: 9002, name: "invalid_tag", category: 6, count: 2 },
  { id: 9003, name: "unused_tag", category: 0, count: 0 },
];
/**
 * What a DAPI catalog sweep (`after_id`) finds beyond the dataset's own tags: two tags with no Posts, one tag in each
 * of the deprecated type codes 2 and 6, and filler enough to need three pages at Gelbooru's 100 rows a page.
 */
export const DAPI_CATALOG_EXTRAS = [
  { id: 900, name: "unused_tag", type: 0, count: 0 },
  { id: 901, name: "unused_artist", type: 1, count: 0 },
  { id: 902, name: "deprecated_two", type: 2, count: 4 },
  { id: 903, name: "deprecated_six", type: 6, count: 5 },
  ...Array.from({ length: 230 }, (_, i) => ({ id: 1000 + i, name: `filler_tag_${i}`, type: i % 5 === 0 ? 4 : 0, count: 1 + (i % 7) })),
];
export const E621_EXPORT_PATH = "/data/db_export/tags.csv.gz";

/** The post only a reader signed in with the fake's key sees. */
export const KEYED_POST_ID = 6000;

type Signing = "valid" | "absent" | "invalid";

/** An e621 alias or implication. An edge with no `created_at` is from 2020; ids follow the order given. */
export type FakeE621Relation = { antecedent: string; consequent: string; created_at?: string };

const defaultE621Aliases = (): FakeE621Relation[] => [{ antecedent: "landscape", consequent: "scenery" }];
const defaultE621Implications = (): FakeE621Relation[] => [
  { antecedent: "scenery", consequent: "outdoors" },
  { antecedent: "outdoors", consequent: "nature" },
];

export async function startFakeBooru(kind: FakeKind, options: FakeBooruOptions = {}): Promise<FakeBooru> {
  const dataset = buildDataset();
  const tags = tableOf(dataset);
  const requests: string[] = [];
  const headers: IncomingMessage["headers"][] = [];
  let failures: { failure: Failure; remaining: number } | null = null;
  let corruptExport = false;
  let e621Aliases = defaultE621Aliases();
  let e621Implications = defaultE621Implications();
  let origin = "";
  const moebooru = kind === "yandere" || kind === "konachan";
  const [template] = dataset;

  if (!template) {
    throw new Error("the fake dataset is empty");
  }

  const keyedPost: FakePost = {
    ...template,
    id: KEYED_POST_ID,
    md5: createHash("md5").update(String(KEYED_POST_ID)).digest("hex"),
    rating: "g",
    ext: "jpg",
    size: 100_000,
    duration: null,
    tags: [...template.tags, { name: "keyed_only", kind: "general" }],
  };
  const withKeyed = [keyedPost, ...dataset];

  const signing = (url: URL, req: IncomingMessage): Signing => {
    const expected = options.key === undefined ? [] : [options.key].flat();

    if (expected.length === 0) {
      return "absent";
    }

    const q = url.searchParams;
    let given: { user: string; secret: string } | null = null;

    if (kind === "gelbooru") {
      given = q.has("api_key") ? { user: q.get("user_id") ?? "", secret: q.get("api_key") ?? "" } : null;
    } else if (kind === "e621") {
      const [scheme, encoded] = (req.headers.authorization ?? "").split(" ");
      const [user = "", ...rest] = Buffer.from(encoded ?? "", "base64").toString().split(":");

      given = scheme === "Basic" ? { user, secret: rest.join(":") } : null;
    } else if (moebooru) {
      given = q.has("password_hash")
        ? { user: q.get("login") ?? "", secret: q.get("password_hash") ?? "" }
        : null;
    }

    if (!given) {
      return "absent";
    }

    const { user, secret } = given;

    return expected.some(
      (known) => known.user === user && (moebooru ? known.passwordHash : known.secret) === secret
    )
      ? "valid"
      : "invalid";
  };


  const base = () => options.cdnOrigin ?? origin;

  const file = (post: FakePost, folder: "images" | "samples" | "thumbnails") => {
    const stem = folder === "images" ? post.md5 : `${folder === "samples" ? "sample" : "thumbnail"}_${post.md5}`;
    const ext = folder === "images" ? post.ext : "jpg";
    const dir = `${post.md5.slice(0, 2)}/${post.md5.slice(2, 4)}`;

    return `${base()}/${folder}/${dir}/${stem}.${ext}`;
  };


  const dapiPost = (post: FakePost) => ({
    id: post.id,
    created_at: dateText(post),
    score: post.score,
    width: post.width,
    height: post.height,
    md5: post.md5,
    directory: `${post.md5.slice(0, 2)}/${post.md5.slice(2, 4)}`,
    image: `${post.md5}.${post.ext}`,
    rating: ratingWord(kind, post.rating),
    source: post.source,
    change: post.createdAt,
    owner: "uploader",
    creator_id: 1,
    parent_id: 0,
    sample: post.ext === "jpg" ? 1 : 0,
    preview_height: thumbSize(post).height,
    preview_width: thumbSize(post).width,
    tags: tagString(post),
    title: "",
    has_notes: "false",
    has_comments: "false",
    file_url: file(post, "images"),
    preview_url: file(post, "thumbnails"),
    sample_url: file(post, "samples"),
    sample_height: sampleSize(post).height,
    sample_width: sampleSize(post).width,
    status: "active",
    post_locked: 0,
    has_children: "false",
  });

  // Gelbooru 0.2.5 as Safebooru answers it (read from one live answer): URLs are present, `directory` is a number,
  // files are named by a sha1-like image name while `hash` is the md5, scores can be null and there is no created_at.
  const safebooruPost = (post: FakePost) => {
    const image = createHash("sha1").update(String(post.id)).digest("hex");
    const directory = Number.parseInt(post.md5.slice(0, 4), 16) % 9000;

    return {
      preview_url: `${base()}/thumbnails/${directory}/thumbnail_${image}.jpg`,
      sample_url: `${base()}/samples/${directory}/sample_${image}.jpg`,
      file_url: `${base()}/images/${directory}/${image}.${post.ext}`,
      directory,
      hash: post.md5,
      height: post.height,
      width: post.width,
      id: post.id,
      image: `${image}.${post.ext}`,
      change: post.createdAt,
      owner: "uploader",
      parent_id: 0,
      rating: ratingWord(kind, post.rating),
      sample: post.ext === "jpg",
      sample_height: sampleSize(post).height,
      sample_width: sampleSize(post).width,
      score: post.score === 0 ? null : post.score,
      tags: tagString(post),
      source: post.source,
      status: "active",
      has_notes: false,
      comment_count: 0,
    };
  };

  const e621Post = (post: FakePost) => {
    const grouped = Object.fromEntries(
      ["general", "artist", "contributor", "copyright", "character", "species", "invalid", "meta", "lore"].map((group) => [
        group,
        post.tags.filter((tag) => tag.kind === group).map((tag) => tag.name),
      ])
    );

    return {
      id: post.id,
      created_at: new Date(post.createdAt * 1000).toISOString().replace("Z", "-05:00"),
      updated_at: new Date(post.createdAt * 1000).toISOString(),
      file: { width: post.width, height: post.height, ext: post.ext, size: post.size, md5: post.md5, url: file(post, "images") },
      preview: { width: thumbSize(post).width, height: thumbSize(post).height, url: file(post, "thumbnails") },
      sample: post.ext === "jpg"
        ? { has: true, height: sampleSize(post).height, width: sampleSize(post).width, url: file(post, "samples"), alternates: {} }
        : { has: false, height: null, width: null, url: null, alternates: {} },
      score: { up: post.score + 2, down: -2, total: post.score },
      tags: grouped,
      locked_tags: [],
      change_seq: 1,
      flags: { pending: false, flagged: false, note_locked: false, status_locked: false, rating_locked: false, deleted: false },
      rating: post.rating === "g" ? "s" : post.rating,
      fav_count: post.favs,
      sources: post.source ? [post.source, "https://example.com/other"] : [],
      pools: [],
      relationships: { parent_id: null, has_children: false, has_active_children: false, children: [] },
      approver_id: null,
      uploader_id: 1,
      description: "",
      comment_count: 0,
      is_favorited: false,
      has_notes: false,
      duration: post.duration,
      uploader_name: "uploader",
    };
  };

  const moebooruPost = (post: FakePost) => {
    const thumb = thumbSize(post);
    const sample = sampleSize(post);
    const site = kind === "yandere" ? "yande.re" : "konachan.net";

    return {
      id: post.id,
      tags: tagString(post),
      created_at: post.createdAt,
      updated_at: post.createdAt,
      creator_id: 1,
      approver_id: null,
      author: "uploader",
      change: 1,
      source: post.source,
      score: post.score,
      md5: post.md5,
      file_size: post.size,
      file_ext: post.ext,
      file_url: `${origin}/image/${post.md5}/${site}%20${post.id}.${post.ext}`,
      is_shown_in_index: true,
      preview_url: file(post, "thumbnails"),
      preview_width: thumb.width / 2,
      preview_height: thumb.height / 2,
      actual_preview_width: thumb.width,
      actual_preview_height: thumb.height,
      sample_url: file(post, "samples"),
      sample_width: post.ext === "jpg" ? sample.width : post.width,
      sample_height: post.ext === "jpg" ? sample.height : post.height,
      sample_file_size: 0,
      jpeg_url: `${origin}/jpeg/${post.md5}/${site}%20${post.id}.jpg`,
      jpeg_width: post.width,
      jpeg_height: post.height,
      jpeg_file_size: 0,
      rating: post.rating === "g" ? "s" : post.rating,
      is_rating_locked: false,
      has_children: false,
      parent_id: null,
      status: "active",
      is_pending: false,
      width: post.width,
      height: post.height,
      is_held: false,
      frames_pending_string: "",
      frames_pending: [],
      frames_string: "",
      frames: [],
      is_note_locked: false,
      last_noted_at: 0,
      last_commented_at: 0,
    };
  };

  const exportFile = gzipSync(
    [
      "id,name,category,post_count,is_locked,created_at,updated_at",
      ...[
        ...tags.map((tag) => ({
          id: tag.id,
          name: tag.name,
          category: { general: 0, artist: 1, copyright: 3, character: 4, species: 5, meta: 7, lore: 8 }[tag.kind],
          count: tag.count,
        })),
        ...E621_EXPORT_EXTRAS,
      ].map((tag) => `${tag.id},${tag.name},${tag.category},${tag.count},f,2020-01-01 00:00:00.000000,2020-01-01 00:00:00.000000`),
      "",
    ].join("\n")
  );

  const render = (post: FakePost) =>
    kind === "gelbooru" ? dapiPost(post) : kind === "safebooru" ? safebooruPost(post) : kind === "e621" ? e621Post(post) : moebooruPost(post);

  const tagRow = (tag: (typeof tags)[number]) => {
    if (kind === "e621") {
      const category = { general: 0, artist: 1, copyright: 3, character: 4, species: 5, meta: 7, lore: 8 }[tag.kind];

      return { id: tag.id, name: tag.name, post_count: tag.count, related_tags: "", related_tags_updated_at: null, category, is_locked: false, created_at: "2020-01-01T00:00:00.000-05:00", updated_at: "2020-01-01T00:00:00.000-05:00" };
    }

    if (moebooru) {return { id: tag.id, name: tag.name, count: tag.count, type: code(tag.kind), ambiguous: false };}

    return { id: tag.id, name: tag.name, count: tag.count, type: code(tag.kind), ambiguous: 0 };
  };

  const handleApi = (url: URL, req: IncomingMessage, res: ServerResponse) => {
    const q = url.searchParams;
    const who = signing(url, req);

    if (options.key && (who === "invalid" || (who === "absent" && kind === "gelbooru"))) {
      send(res, moebooru ? 403 : 401, { success: false, reason: "Access Denied" });
      return;
    }

    const visible = who === "valid" ? withKeyed : dataset;

    if (failures && failures.remaining > 0 && (!failures.failure.path || url.pathname.startsWith(failures.failure.path))) {
      failures.remaining -= 1;
      res.writeHead(failures.failure.status, failures.failure.headers);
      res.end(failures.failure.body ?? "");
      return;
    }

    if (kind === "e621" && !(req.headers["user-agent"] ?? "").trim()) {
      send(res, 403, { success: false, reason: "Access Denied" });
      return;
    }

    const limit = Math.min(Number(q.get("limit") ?? 100), kind === "e621" ? 320 : 100);

    if (kind === "gelbooru" || kind === "safebooru") {
      if (url.pathname !== "/index.php" || q.get("page") !== "dapi" || q.get("q") !== "index") {
        send(res, 404, "");
        return;
      }

      const wanted = q.get("s");

      if (wanted === "post") {
        const id = q.get("id");
        const tagsText = q.get("tags") ?? "";
        let found = search(kind, visible, tagsText).posts;

        if (id) {found = found.filter((post) => String(post.id) === id);}

        const pid = Number(q.get("pid") ?? 0);
        const page = found.slice(pid * limit, (pid + 1) * limit).map(render);

        if (kind === "safebooru") {
          send(res, 200, page.length > 0 ? page : "");
        } else {
          send(res, 200, { "@attributes": { limit, offset: pid * limit, count: found.length }, ...(page.length > 0 ? { post: page } : {}) });
        }

        return;
      }

      if (wanted === "comment") {
        const row = { id: "1", post_id: q.get("post_id") ?? "0", body: "Great detail.", creator: "dapi_reader", creator_id: "9", created_at: "2026-02-01 12:00:00" };

        if (kind === "safebooru") {
          send(res, 200, `<?xml version="1.0" encoding="UTF-8"?><comments type="array"><comment created_at="${row.created_at}" post_id="${row.post_id}" body="${row.body}" creator="${row.creator}" id="${row.id}" creator_id="${row.creator_id}"/></comments>`, "text/xml");
        } else {
          send(res, 200, { "@attributes": { limit: 100, offset: 0, count: 1 }, comment: [row] });
        }

        return;
      }

      if (wanted === "tag" && q.has("after_id")) {
        // A sweep: ids ascending past the cursor, at most 100 a page whatever `limit` asks (Gelbooru's JSON caps there).
        const after = Number(q.get("after_id"));
        const matching = [...tags.map((tag) => ({ id: tag.id, name: tag.name, type: code(tag.kind), count: tag.count })), ...DAPI_CATALOG_EXTRAS]
          .filter((tag) => tag.id > after)
          .toSorted((a, b) => a.id - b.id);
        const page = matching.slice(0, kind === "safebooru" ? limit : Math.min(limit, 100));

        if (kind === "safebooru") {
          const body = page.map((tag) => `<tag type="${tag.type}" count="${tag.count}" name="${tag.name}" ambiguous="false" id="${tag.id}"/>`).join("");

          send(res, 200, `<?xml version="1.0" encoding="UTF-8"?><tags type="array">${body}</tags>`, "text/xml");
        } else {
          send(res, 200, { "@attributes": { limit: page.length, offset: 0, count: matching.length }, ...(page.length > 0 ? { tag: page.map((tag) => Object.assign({ ambiguous: 0 }, tag)) } : {}) });
        }

        return;
      }

      if (wanted === "tag") {
        // Gelbooru 0.2 (Safebooru) ignores `names`, as its live answer showed; only `name` filters there.
        const names = [...(kind === "safebooru" ? [] : (q.get("names")?.split(/\s+/) ?? [])), ...(q.get("name") ? [q.get("name") ?? ""] : [])].filter(Boolean);
        const pattern = q.get("name_pattern");
        const like = pattern ? new RegExp(`^${pattern.replace(/%/g, ".*").replace(/_/g, ".")}$`) : null;
        const rows = tags
          .filter((tag) => (names.length === 0 && !like) || names.includes(tag.name) || like?.test(tag.name))
          .toSorted((a, b) => b.count - a.count)
          .slice(0, limit);

        if (kind === "safebooru") {
          const body = rows.map((tag) => `<tag type="${code(tag.kind)}" count="${tag.count}" name="${tag.name}" ambiguous="false" id="${tag.id}"/>`).join("");

          send(res, 200, `<?xml version="1.0" encoding="UTF-8"?><tags type="array">${body}</tags>`, "text/xml");
        } else {
          send(res, 200, { "@attributes": { limit, offset: 0, count: rows.length }, ...(rows.length > 0 ? { tag: rows.map(tagRow) } : {}) });
        }

        return;
      }

      send(res, 404, "");
      return;
    }

    if (kind === "e621") {
      if (url.pathname === "/db_exports.json") {
        send(res, 200, [
          { name: "posts", file_name: "posts.csv.gz", file_size: 1, checksum: "0".repeat(64), url: `${origin}/data/db_export/posts.csv.gz` },
          {
            name: "tags",
            file_name: "tags.csv.gz",
            file_size: exportFile.length,
            checksum: corruptExport ? "f".repeat(64) : createHash("sha256").update(exportFile).digest("hex"),
            url: `${origin}${E621_EXPORT_PATH}`,
          },
        ]);
        return;
      }

      const single = /^\/posts\/(\d+)\.json$/.exec(url.pathname);

      if (url.pathname === "/posts.json") {
        const { posts, tooManyTags } = search(kind, visible, q.get("tags") ?? "");

        if (tooManyTags) {
          send(res, 422, { success: false, message: "You cannot search for more than 40 tags at a time" });
          return;
        }

        const page = q.get("page") ?? "1";
        let found = posts;

        if (page.startsWith("b")) {found = found.filter((post) => post.id < Number(page.slice(1)));}
        else if (page.startsWith("a")) {found = found.filter((post) => post.id > Number(page.slice(1)));}
        else {found = found.slice((Number(page) - 1) * limit);}

        send(res, 200, { posts: found.slice(0, limit).map(render) });
        return;
      }

      if (url.pathname === "/pools.json") {
        const contains = (q.get("search[name_matches]") ?? "").replaceAll("*", "");
        const rows = [
          {
            id: FAKE_POOL.id,
            name: FAKE_POOL.name,
            description: "Cats, [i]mostly[/i]",
            category: "series",
            post_ids: FAKE_POOL.postIds,
            post_count: FAKE_POOL.postIds.length,
            creator_name: "pool_curator",
            is_active: true,
            created_at: "2025-01-01T00:00:00.000-05:00",
            updated_at: "2026-01-01T00:00:00.000-05:00",
          },
        ].filter((row) => row.name.includes(contains.replaceAll(" ", "_")));

        send(res, 200, Number(q.get("page") ?? 1) === 1 ? rows : []);
        return;
      }

      const poolRoute = /^\/pools\/(\d+)\.json$/.exec(url.pathname);

      if (poolRoute) {
        if (Number(poolRoute[1]) === FAKE_POOL.id) {
          send(res, 200, {
            id: FAKE_POOL.id,
            name: FAKE_POOL.name,
            description: "Cats, [i]mostly[/i]",
            category: "series",
            post_ids: FAKE_POOL.postIds,
            post_count: FAKE_POOL.postIds.length,
            creator_name: "pool_curator",
            is_active: true,
            updated_at: "2026-01-01T00:00:00.000-05:00",
          });
        } else {
          send(res, 404, { success: false, reason: "not found" });
        }

        return;
      }

      if (url.pathname === "/notes.json") {
        const rows = fakeNotes.filter((note) => String(note.post_id) === q.get("search[post_id]"));

        // e621 answers an empty search with an object, a non-empty one with the list.
        send(res, 200, rows.length > 0 ? rows : { notes: [] });
        return;
      }

      if (single) {
        const post = visible.find((candidate) => String(candidate.id) === single[1]);

        if (post) {send(res, 200, { post: render(post) });}
        else {send(res, 404, { success: false, reason: "not found" });}
        return;
      }

      const relation = /^\/tag_(aliases|implications)\.json$/.exec(url.pathname);

      if (relation) {
        // e621ng splits `search[antecedent_name]` at a space or a comma, lists only rows of the asked status, newest
        // id first, and `page=b<id>` keeps the ids below it.
        const asked = q.get("search[antecedent_name]");
        const names = new Set((asked ?? "").split(/[ ,]/).filter(Boolean));
        const before = /^b(\d+)$/.exec(q.get("page") ?? "")?.[1];
        const table = relation[1] === "aliases" ? e621Aliases : e621Implications;

        send(
          res,
          200,
          q.get("search[status]") === "active"
            ? table
                .map((edge, index) => ({ edge, id: index + 1 }))
                .filter(
                  ({ edge, id }) =>
                    (asked === null || names.has(edge.antecedent)) && (before === undefined || id < Number(before))
                )
                .toReversed()
                .slice(0, limit)
                .map(({ edge, id }) => ({
                  id,
                  antecedent_name: edge.antecedent,
                  consequent_name: edge.consequent,
                  status: "active",
                  created_at: edge.created_at ?? "2020-01-01T00:00:00.000-05:00",
                }))
            : []
        );
        return;
      }

      if (url.pathname === "/tags.json" && q.has("search[name_matches]")) {
        // A wildcard name search, the way e621 answers a prefix the autocomplete endpoint refuses.
        const pattern = q.get("search[name_matches]") ?? "";

        send(
          res,
          pattern.endsWith("*") ? 200 : 400,
          tags
            .filter((tag) => tag.name.startsWith(pattern.slice(0, -1)))
            .toSorted((a, b) => b.count - a.count)
            .slice(0, Number(q.get("limit") ?? 75))
            .map(tagRow)
        );
        return;
      }

      if (url.pathname === "/tags.json") {
        const names = new Set((q.get("search[name]") ?? "").split(",").filter(Boolean));

        send(res, 200, tags.filter((tag) => names.has(tag.name)).map(tagRow));
        return;
      }

      if (url.pathname === "/tags/autocomplete.json") {
        const prefix = q.get("search[name_matches]") ?? "";

        // Like the real endpoint: under three characters it answers 400 {"error":"bad request"}.
        if (prefix.length < 3) {
          send(res, 400, { error: "bad request" });
          return;
        }

        send(
          res,
          200,
          tags
            .filter((tag) => tag.name.startsWith(prefix))
            .toSorted((a, b) => b.count - a.count)
            .slice(0, 10)
            .map((tag) => Object.assign(tagRow(tag), { antecedent_name: null }))
        );
        return;
      }

      send(res, 404, { success: false });
      return;
    }

    // Moebooru
    if (url.pathname === "/pool.json") {
      const query = (q.get("query") ?? "").replaceAll(" ", "_");
      const rows = FAKE_POOL.name.includes(query)
        ? [{ id: FAKE_POOL.id, name: FAKE_POOL.name, created_at: "2025-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z", user_id: 5, is_public: true, post_count: FAKE_POOL.postIds.length, description: "Cats, mostly" }]
        : [];

      send(res, 200, Number(q.get("page") ?? 1) === 1 ? rows : []);
      return;
    }

    if (url.pathname === "/pool/show.json") {
      // yande.re answers a Pool it no longer shows with an array, not the object.
      if (q.get("id") === "99441") {
        send(res, 200, []);
        return;
      }

      if (Number(q.get("id")) !== FAKE_POOL.id) {
        send(res, 404, { success: false });
        return;
      }

      // The site pages three Posts at a time and hides the ones the reader cannot see.
      const page = Math.max(1, Number(q.get("page") ?? 1));
      const inPool = FAKE_POOL.postIds.flatMap((id) => visible.find((post) => post.id === id) ?? []);

      send(res, 200, {
        id: FAKE_POOL.id,
        name: FAKE_POOL.name,
        created_at: "2025-01-01T00:00:00.000Z",
        updated_at: 1_767_225_600,
        user_id: 5,
        is_public: true,
        post_count: inPool.length,
        description: "Cats, mostly",
        posts: inPool.slice((page - 1) * 3, page * 3).map(render),
      });
      return;
    }

    if (url.pathname === "/note.json") {
      send(res, 200, fakeNotes.filter((note) => String(note.post_id) === q.get("post_id")).map((note) => Object.assign({}, note, { created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z" })));
      return;
    }

    if (url.pathname === "/post.json") {
      const { posts } = search(kind, visible, q.get("tags") ?? "");
      const page = Math.max(1, Number(q.get("page") ?? 1));

      send(res, 200, posts.slice((page - 1) * limit, page * limit).map(render));
      return;
    }

    if (url.pathname === "/tag.json") {
      const name = q.get("name") ?? "";
      const like = new RegExp(`^${(name.includes("*") ? name : `*${name}*`).replace(/[.+?^${}()|[\]\\]/g, String.raw`\$&`).replaceAll("*", ".*")}$`);
      const rows = tags
        .filter((tag) => like.test(tag.name))
        .toSorted((a, b) => (q.get("order") === "count" ? b.count - a.count : a.name.localeCompare(b.name)))
        // Moebooru reads `limit=0` as no limit at all.
        .slice(0, q.get("limit") === "0" ? undefined : limit || 50);

      send(res, 200, rows.map(tagRow));
      return;
    }

    if (url.pathname === "/tag/summary.json") {
      const data = tags.map((tag) => `${code(tag.kind)}\`${tag.name}\``).join(" ");

      send(res, 200, { version: 1, data: `${data} ` });
      return;
    }

    send(res, 404, "");
  };

  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://fake");
    const isApi = url.pathname === "/index.php" || url.pathname.endsWith(".json");

    if (isApi) {
      requests.push(`${url.pathname}${url.search}`);
      headers.push(req.headers);
      handleApi(url, req, res);
    } else if (kind === "e621" && url.pathname === E621_EXPORT_PATH) {
      requests.push(url.pathname);
      headers.push(req.headers);
      res.writeHead(200, { "content-type": "application/gzip", "content-length": exportFile.length });
      res.end(exportFile);
    } else if (url.pathname.endsWith(".webm")) {
      res.writeHead(200, { "content-type": "video/webm", "content-length": VIDEO_SIZE });
      res.end(req.method === "HEAD" ? undefined : Buffer.alloc(VIDEO_SIZE));
    } else {
      res.writeHead(200, { "content-type": "image/png", "content-length": PIXEL.length });
      res.end(PIXEL);
    }
  });

  await new Promise<void>((resolve) => server.listen(options.port ?? 0, "0.0.0.0", resolve));
  const address = server.address();

  if (typeof address !== "object" || address === null) {
    throw new Error("fake upstream is not listening on a port");
  }

  origin = `http://127.0.0.1:${address.port}`;

  return {
    url: origin,
    requests,
    headers,
    fail(failure, times = 1) {
      failures = { failure, remaining: times };
    },
    corruptExport() {
      corruptExport = true;
    },
    setRelations(relations) {
      e621Aliases = relations.aliases ?? [];
      e621Implications = relations.implications ?? [];
    },
    reset() {
      failures = null;
      corruptExport = false;
      e621Aliases = defaultE621Aliases();
      e621Implications = defaultE621Implications();
      requests.length = 0;
      headers.length = 0;
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
