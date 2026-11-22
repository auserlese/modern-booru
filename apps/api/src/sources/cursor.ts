import type { z } from "zod";

import { SourceError } from "./errors";

/**
 * Cursors are opaque to clients: base64url JSON the adapter that issued them can read back.
 * The adapter's own cursor shape is validated on the way in, because the client controls the string.
 */
export function encodeCursor(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function decodeCursor<TSchema extends z.ZodType>(
  raw: string,
  schema: TSchema
): z.output<TSchema> {
  try {
    const parsed = schema.safeParse(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")));

    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // fall through: not base64url JSON
  }

  throw new SourceError("invalid_cursor", "The cursor is not valid for this Source.");
}
