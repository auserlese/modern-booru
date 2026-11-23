import type { Term } from "./ast";

/** Golden cases: one per syntax form. `canonical` is what `serialize` gives back, and must parse to the same terms. */
export type Golden = { name: string; input: string; terms: readonly Term[]; canonical: string };

const tag = (name: string, mode: "and" | "not" | "or" = "and"): Term => ({
  kind: "tag",
  mode,
  name,
});

export const golden: readonly Golden[] = [
  { name: "empty", input: "", terms: [], canonical: "" },
  { name: "blank", input: "   \t ", terms: [], canonical: "" },
  { name: "one tag", input: "scenery", terms: [tag("scenery")], canonical: "scenery" },
  {
    name: "and with extra whitespace",
    input: "  scenery   moss ",
    terms: [tag("scenery"), tag("moss")],
    canonical: "scenery moss",
  },
  { name: "exclusion", input: "-moss", terms: [tag("moss", "not")], canonical: "-moss" },
  {
    name: "or group",
    input: "~cat ~dog",
    terms: [tag("cat", "or"), tag("dog", "or")],
    canonical: "~cat ~dog",
  },
  {
    name: "mixed modes keep their order",
    input: "1girl ~cat -dog ~bird",
    terms: [tag("1girl"), tag("cat", "or"), tag("dog", "not"), tag("bird", "or")],
    canonical: "1girl ~cat -dog ~bird",
  },
  {
    name: "lowercases tags",
    input: "Hatsune_Miku",
    terms: [tag("hatsune_miku")],
    canonical: "hatsune_miku",
  },
  { name: "wildcard suffix", input: "blue_*", terms: [tag("blue_*")], canonical: "blue_*" },
  { name: "wildcard inside", input: "*_eyes", terms: [tag("*_eyes")], canonical: "*_eyes" },
  {
    name: "excluded wildcard",
    input: "-*_hair",
    terms: [tag("*_hair", "not")],
    canonical: "-*_hair",
  },
  {
    name: "underscore multi word",
    input: "long_hair",
    terms: [tag("long_hair")],
    canonical: "long_hair",
  },
  {
    name: "quoted multi word",
    input: '"long hair"',
    terms: [tag("long_hair")],
    canonical: "long_hair",
  },
  {
    name: "excluded quoted multi word",
    input: '-"long  hair" cat',
    terms: [tag("long_hair", "not"), tag("cat")],
    canonical: "-long_hair cat",
  },
  {
    name: "tag with parentheses and slash",
    input: "hatsune_miku_(vocaloid) fate/grand_order",
    terms: [tag("hatsune_miku_(vocaloid)"), tag("fate/grand_order")],
    canonical: "hatsune_miku_(vocaloid) fate/grand_order",
  },
  { name: "emoticon tag with a colon", input: ":d", terms: [tag(":d")], canonical: ":d" },
  {
    name: "unknown prefix is a tag",
    input: "re:zero",
    terms: [tag("re:zero")],
    canonical: "re:zero",
  },
  {
    name: "quoted metatag text stays a tag",
    input: '"score:5"',
    terms: [tag("score:5")],
    canonical: '"score:5"',
  },
  {
    name: "score greater than",
    input: "score:>50",
    terms: [
      { kind: "numeric", mode: "and", key: "score", test: { kind: "cmp", op: ">", value: 50 } },
    ],
    canonical: "score:>50",
  },
  {
    name: "score exact",
    input: "score:50",
    terms: [
      { kind: "numeric", mode: "and", key: "score", test: { kind: "cmp", op: "=", value: 50 } },
    ],
    canonical: "score:50",
  },
  {
    name: "explicit equals normalizes",
    input: "score:=50",
    terms: [
      { kind: "numeric", mode: "and", key: "score", test: { kind: "cmp", op: "=", value: 50 } },
    ],
    canonical: "score:50",
  },
  {
    name: "negative score and at most",
    input: "score:<=-3",
    terms: [
      { kind: "numeric", mode: "and", key: "score", test: { kind: "cmp", op: "<=", value: -3 } },
    ],
    canonical: "score:<=-3",
  },
  {
    name: "favs at least, spelled favcount",
    input: "favcount:>=100",
    terms: [
      { kind: "numeric", mode: "and", key: "favs", test: { kind: "cmp", op: ">=", value: 100 } },
    ],
    canonical: "favs:>=100",
  },
  {
    name: "closed range",
    input: "width:1920..4000",
    terms: [
      { kind: "numeric", mode: "and", key: "width", test: { kind: "range", min: 1920, max: 4000 } },
    ],
    canonical: "width:1920..4000",
  },
  {
    name: "open ended ranges",
    input: "height:1080.. id:..500",
    terms: [
      {
        kind: "numeric",
        mode: "and",
        key: "height",
        test: { kind: "range", min: 1080, max: null },
      },
      { kind: "numeric", mode: "and", key: "id", test: { kind: "range", min: null, max: 500 } },
    ],
    canonical: "height:1080.. id:..500",
  },
  {
    name: "excluded metatag",
    input: "-comments:>0",
    terms: [
      { kind: "numeric", mode: "not", key: "comments", test: { kind: "cmp", op: ">", value: 0 } },
    ],
    canonical: "-comments:>0",
  },
  {
    name: "or metatag",
    input: "~score:>100 ~favs:>50",
    terms: [
      { kind: "numeric", mode: "or", key: "score", test: { kind: "cmp", op: ">", value: 100 } },
      { kind: "numeric", mode: "or", key: "favs", test: { kind: "cmp", op: ">", value: 50 } },
    ],
    canonical: "~score:>100 ~favs:>50",
  },
  {
    name: "pool",
    input: "pool:1234",
    terms: [
      { kind: "numeric", mode: "and", key: "pool", test: { kind: "cmp", op: "=", value: 1234 } },
    ],
    canonical: "pool:1234",
  },
  {
    name: "rating list is sorted and deduplicated",
    input: "rating:s,g,s",
    terms: [{ kind: "set", mode: "and", key: "rating", values: ["g", "s"] }],
    canonical: "rating:g,s",
  },
  {
    name: "rating by word, excluded",
    input: "-rating:explicit",
    terms: [{ kind: "set", mode: "not", key: "rating", values: ["e"] }],
    canonical: "-rating:e",
  },
  {
    name: "file type",
    input: "type:png,jpg filetype:webm",
    terms: [
      { kind: "set", mode: "and", key: "type", values: ["jpg", "png"] },
      { kind: "set", mode: "and", key: "type", values: ["webm"] },
    ],
    canonical: "type:jpg,png type:webm",
  },
  {
    name: "order defaults to descending",
    input: "order:score",
    terms: [{ kind: "order", field: "score", dir: "desc" }],
    canonical: "order:score",
  },
  {
    name: "order ascending",
    input: "order:score_asc",
    terms: [{ kind: "order", field: "score", dir: "asc" }],
    canonical: "order:score_asc",
  },
  {
    name: "order id is ascending unless asked",
    input: "order:id order:id_desc",
    terms: [
      { kind: "order", field: "id", dir: "asc" },
      { kind: "order", field: "id", dir: "desc" },
    ],
    canonical: "order:id order:id_desc",
  },
  {
    name: "order alias",
    input: "order:favcount_asc",
    terms: [{ kind: "order", field: "favs", dir: "asc" }],
    canonical: "order:favs_asc",
  },
  {
    name: "a realistic search",
    input: 'scenery -"long hair" ~cat ~dog score:>=50 rating:g order:favs',
    terms: [
      tag("scenery"),
      tag("long_hair", "not"),
      tag("cat", "or"),
      tag("dog", "or"),
      { kind: "numeric", mode: "and", key: "score", test: { kind: "cmp", op: ">=", value: 50 } },
      { kind: "set", mode: "and", key: "rating", values: ["g"] },
      { kind: "order", field: "favs", dir: "desc" },
    ],
    canonical: "scenery -long_hair ~cat ~dog score:>=50 rating:g order:favs",
  },
];

/** Invalid input: the text is kept, the reason is typed and the span says where. */
export type GoldenInvalid = {
  name: string;
  input: string;
  issues: readonly { reason: string; text: string; start: number; end: number }[];
};

export const goldenInvalid: readonly GoldenInvalid[] = [
  {
    name: "lone minus",
    input: "cat - dog",
    issues: [{ reason: "empty_term", text: "-", start: 4, end: 5 }],
  },
  {
    name: "lone tilde",
    input: "~",
    issues: [{ reason: "empty_term", text: "~", start: 0, end: 1 }],
  },
  {
    name: "unterminated quote runs to the end",
    input: 'cat "long hair',
    issues: [{ reason: "unterminated_quote", text: '"long hair', start: 4, end: 14 }],
  },
  {
    name: "text glued to a quote",
    input: '"long"hair cat',
    issues: [{ reason: "stray_quote", text: '"long"hair', start: 0, end: 10 }],
  },
  {
    name: "empty quotes",
    input: '"" cat',
    issues: [{ reason: "empty_term", text: '""', start: 0, end: 2 }],
  },
  {
    name: "double prefix",
    input: "--cat",
    issues: [{ reason: "bad_prefix", text: "--cat", start: 0, end: 5 }],
  },
  {
    name: "bare wildcard",
    input: "cat *",
    issues: [{ reason: "bare_wildcard", text: "*", start: 4, end: 5 }],
  },
  {
    name: "not a number",
    input: "score:high",
    issues: [{ reason: "bad_number", text: "score:high", start: 0, end: 10 }],
  },
  {
    name: "decimal",
    input: "width:1.5",
    issues: [{ reason: "bad_number", text: "width:1.5", start: 0, end: 9 }],
  },
  {
    name: "backwards range",
    input: "id:9..3",
    issues: [{ reason: "bad_range", text: "id:9..3", start: 0, end: 7 }],
  },
  {
    name: "empty range",
    input: "id:..",
    issues: [{ reason: "bad_range", text: "id:..", start: 0, end: 5 }],
  },
  {
    name: "missing value",
    input: "score:",
    issues: [{ reason: "empty_value", text: "score:", start: 0, end: 6 }],
  },
  {
    name: "pool with a comparison",
    input: "pool:>3",
    issues: [{ reason: "bad_operator", text: "pool:>3", start: 0, end: 7 }],
  },
  {
    name: "unknown rating",
    input: "rating:x",
    issues: [{ reason: "unknown_value", text: "rating:x", start: 0, end: 8 }],
  },
  {
    name: "unknown order",
    input: "order:fun",
    issues: [{ reason: "unknown_value", text: "order:fun", start: 0, end: 9 }],
  },
  {
    name: "random has no direction",
    input: "order:random_asc",
    issues: [{ reason: "unknown_value", text: "order:random_asc", start: 0, end: 16 }],
  },
  {
    name: "negated order",
    input: "-order:score",
    issues: [{ reason: "negated_order", text: "-order:score", start: 0, end: 12 }],
  },
  {
    name: "wildcard in a metatag",
    input: "rating:*",
    issues: [{ reason: "wildcard_in_metatag", text: "rating:*", start: 0, end: 8 }],
  },
  {
    name: "several problems, valid terms between them",
    input: "-  cat score:x dog",
    issues: [
      { reason: "empty_term", text: "-", start: 0, end: 1 },
      { reason: "bad_number", text: "score:x", start: 7, end: 14 },
    ],
  },
];
