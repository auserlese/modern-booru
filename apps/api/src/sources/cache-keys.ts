/**
 * Names of upstream cache entries, in one place so a write can drop what it made untrue.
 * `upstream` is the Source plus a hash of its base URL (`danbooru@1a2b3c4d`) and `scope` is `shared` or one reader's
 * Credential hash, so entries never cross upstreams or credentials.
 */
export const cacheKeys = {
  post: (upstream: string, scope: string, nativeId: string) => `post:${upstream}:${scope}:${nativeId}`,
  comments: (upstream: string, scope: string, nativeId: string) => `comments:${upstream}:${scope}:${nativeId}`,
};

const sharedTag = (kind: "tag" | "autocomplete" | "knowledge") => (upstream: string, scope: string, rest: string) => ({
  data: `${kind}:${upstream}:${rest}`,
  failure: `failure:${kind}:${upstream}:${scope}:${rest}`,
});

/**
 * Tag reads are the same for every reader (names, categories, counts, aliases), so `data` has no scope and every
 * Account shares it. `failure` keeps the scope: a remembered miss or an in-flight error made without a Credential is
 * never served to a reader who has one (Gelbooru answers 401 anonymously).
 */
export const tagCacheKeys = {
  tag: sharedTag("tag"),
  autocomplete: sharedTag("autocomplete"),
  knowledge: sharedTag("knowledge"),
};
