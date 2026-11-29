import type { SourceId } from "@unibooru/schemas";

/** Base URLs for a registry in a test: the Sources under test point at their fake, every other one at a closed port. */
export function baseUrls(fakes: Partial<Record<SourceId, string>>): Record<SourceId, string> {
  const unused = "http://127.0.0.1:9";

  return { danbooru: unused, gelbooru: unused, e621: unused, yandere: unused, konachan: unused, safebooru: unused, ...fakes };
}
