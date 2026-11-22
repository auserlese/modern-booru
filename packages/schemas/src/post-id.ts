import { z } from "zod";

import { type SourceId, sourceIdSchema } from "./source";

/** Composite id, `<source>:<native id>`, such as `danbooru:123`. Branded so a bare native id cannot be passed by mistake. */
export const postIdSchema = z
  .string()
  .regex(/^[a-z0-9]+:[A-Za-z0-9_-]+$/)
  .brand<"PostId">();
export type PostId = z.infer<typeof postIdSchema>;

export function makePostId(source: SourceId, nativeId: string | number): PostId {
  return postIdSchema.parse(`${source}:${nativeId}`);
}

export type ParsedPostId = { source: SourceId; nativeId: string };

/** Splits a composite id, or returns null when it is malformed or names an unknown Source. */
export function parsePostId(value: string): ParsedPostId | null {
  const id = postIdSchema.safeParse(value);

  if (!id.success) {
    return null;
  }

  const [source, nativeId] = id.data.split(":");
  const parsedSource = sourceIdSchema.safeParse(source);

  if (!parsedSource.success || nativeId === undefined) {
    return null;
  }

  return { source: parsedSource.data, nativeId };
}
