/**
 * Names of upstream cache entries, in one place so a write can drop what it made untrue.
 * `upstream` is the Source plus a hash of its base URL (`danbooru@1a2b3c4d`) and `scope` is `shared` or one reader's
 * Credential hash, so entries never cross upstreams or credentials.
 */
export const cacheKeys = {
  post: (upstream: string, scope: string, nativeId: string) => `post:${upstream}:${scope}:${nativeId}`,
  comments: (upstream: string, scope: string, nativeId: string) => `comments:${upstream}:${scope}:${nativeId}`,
};
