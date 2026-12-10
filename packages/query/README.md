# @unibooru/query

The Query language (ADR 0006): a parser, a canonical serializer, a per-Source compiler and a local filter. Pure TypeScript with no dependencies, no Node and no DOM, so the web app and the API run the same code.

## Syntax

| Form | Meaning |
| ---- | ------- |
| `cat dog` | Required tags (and). Tags are lowercased. |
| `-cat` | Excluded tag. |
| `~cat ~dog` | Any-of group: at least one of the `~` terms must match. A lone `~cat` is just `cat`. |
| `blue_*`, `*_eyes` | Wildcards inside a tag. A bare `*` is invalid. |
| `long_hair`, `"long hair"` | Multi-word tags. Quotes (also after `-` or `~`) turn spaces into underscores. |
| `score:>50` `favs:>=10` `width:1000..2000` `id:..500` | Number metatags: `score`, `favs` (`favcount`), `comments`, `width`, `height`, `id`, `pool`. Operators `= > >= < <=`, ranges `a..b`, `a..`, `..b`. `pool` takes only an exact id. |
| `rating:g,s` `type:png,jpg` | Set metatags. Ratings also accept `general`, `sensitive`, `questionable`, `explicit`. |
| `order:score` `order:score_asc` | `id`, `score`, `favs`, `comments`, `width`, `height`, `random`. Descending by default, except `id`, which is ascending (`order:id_desc` reverses it). The last `order:` wins. |

A word with a colon that is not one of these metatags is a plain tag (`re:zero`, `:d`). Source-only metatags such as `user:` are therefore sent as tags; use raw mode for them.

## API

```ts
const { query, spans, issues } = parse("scenery -moss score:>50"); // never throws
serialize(query);                                                   // canonical text
const result = compile(query, danbooruQuery, { tagCounts });       // { ok, plan } or { ok: false, error }
plan.upstreamText;                                                  // what the Source is asked
plan.local;                                                         // terms applied to fetched Posts
matches(post, plan.local);                                          // the local filter
applyRelations(query, { aliases, implications });                   // aliases and implications from the Source
```

`parse` is total. Text that is not a term becomes an `invalid` term with a typed `reason` and a span (`spans[i]` for `query.terms[i]`, `issues` lists the invalid ones), and `serialize` gives its text back untouched. `serialize(parse(x))` is stable, and `parse(serialize(ast))` returns the AST.

## Compiling

`compile` reads a `QueryCapabilities` table per Source (`targets/danbooru.ts`), so the algorithm is the same for every Source. Every term ends up in exactly one place.

- **Upstream** if the Source can evaluate it and a slot is free. Danbooru allows two tags without Gold, and `rating:`, `type:` and `order:` are free.
- **Local** if the Source cannot express it and a fetched Post carries the data to decide it: tags with wildcards, `~` groups, `favs`, `id`, a rating the Source has no word for. The Source returns a superset in the same order, so dropping the Posts that fail gives the exact result of the full Query.
- **Typed error** otherwise, naming the terms: a term the Source lacks and a Post cannot decide, or one only the Source can decide that does not fit a guessed limit. Silently ignoring them would show Posts that do not match.

`overLimit` says who handles terms past `tagLimit`. Danbooru and e621 enforce their own limits (`"source"`): Danbooru's depends on the account level and exempts some metatags, so every term is sent, the Source decides, and its refusal comes back as `tag_limit_exceeded`. Nothing is filtered around it: that would hand a reader what Danbooru keeps for Gold, which its terms forbid, and cost it several pages per page shown. The plan sets `overLimit` when it sends more than `tagLimit` allows a reader without a key, so callers can look up relations that shorten it first. Gelbooru, Safebooru and Moebooru document no limit, so theirs is our guess (`"local"`): terms past it are filtered here, and a wrong guess costs requests, not searches. For every Source, `tagLimit` is also the budget for searches we write ourselves (For You, similar Posts).

When a guessed limit forces a choice, terms only the Source can decide get slots first, then the rarest tags (pass `tagCounts`; without them, the order written), then metatags, then `~` groups, then exclusions. A `~` group moves as one: half a group is a different Query.

`applyRelations` renames aliased tags to the name Posts carry and drops required tags that another required tag implies (and excluded tags whose implied tag is excluded too), which saves slots without changing results.

## Tests

`pnpm --filter @unibooru/query test` runs the golden fixtures (`src/fixtures.ts`, one per syntax form plus invalid input with positions), seeded round-trip property tests, and a corpus test proving that upstream evaluation plus the local filter equals evaluating the whole Query, and that a limit the Source enforces never moves terms local, for fixed and generated queries under several tag limits.
