import type { SourceId } from "@unibooru/schemas";

import { SourceError } from "../sources/errors";
import type { SourceCredential } from "../sources/credentials";
import { konachanCredential } from "../sources/konachan/konachan.adapter";
import { yandereCredential } from "../sources/yandere/yandere.adapter";

/** Turns what the visitor typed into the shape the Source's adapter signs with. Moebooru passwords are hashed here and never kept. */
export function credentialOf(source: SourceId, user: string, key: string): SourceCredential {
  if (source === "gelbooru" || source === "safebooru") {
    return { kind: "gelbooru", userId: user, apiKey: key };
  }

  if (source === "danbooru") {
    return { kind: "danbooru", login: user, apiKey: key };
  }

  if (source === "e621") {
    return { kind: "e621", login: user, apiKey: key };
  }

  if (source === "yandere") {
    return yandereCredential(user, key);
  }

  if (source === "konachan") {
    return konachanCredential(user, key);
  }

  throw new SourceError("credentials_unsupported", "This Source does not use an API key.");
}
