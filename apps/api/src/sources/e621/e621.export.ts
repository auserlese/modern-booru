import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

import { inMilliseconds, TIME_UNIT } from "../../platform/duration";
import type { CatalogTag } from "../adapter";
import { SourceError } from "../errors";
import type { UpstreamClient } from "../upstream-client";
import { e621ExportCategory, e621ExportListSchema } from "./e621.schemas";

/** The tags export is about 35 MB gzipped; the budget covers a slow CDN, not a stuck one. */
const DOWNLOAD_TIMEOUT_MS = inMilliseconds(10, TIME_UNIT.MINUTE);
const PAGE = 5000;

/** One CSV record into fields. Tag names hold no newline, so a record is always one line; `""` is an escaped quote. */
function fields(line: string): string[] {
  const out: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];

    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      out.push(field);
      field = "";
    } else {
      field += char;
    }
  }

  out.push(field);

  return out;
}

const unavailable = (message: string, cause?: unknown) =>
  new SourceError("upstream_unavailable", message, cause === undefined ? {} : { cause });

/** The client types slow-down and 5xx answers itself; any other status (a 403 for the User-Agent) is e621 refusing. */
const refused = (error: unknown): never => {
  throw error instanceof SourceError ? error : unavailable("e621 refused the export request.", error);
};

/**
 * Every tag of e621's daily export, in pages. The file is saved to disk while its SHA-256 is computed and only read
 * once it matches the manifest, so a corrupted or tampered export is never half written into the catalog; then it is
 * decompressed and parsed line by line, never held in memory.
 */
export async function* scanE621Export(client: UpstreamClient): AsyncGenerator<CatalogTag[]> {
  const listing = e621ExportListSchema.safeParse(
    await client.getJson("/db_exports.json", {}).catch(refused)
  );
  const entry = listing.success ? listing.data.find((row) => row.name === "tags") : undefined;

  if (!entry) {
    throw unavailable("e621 lists no tags export.");
  }

  const directory = await mkdtemp(join(tmpdir(), "unibooru-e621-"));

  try {
    const file = join(directory, "tags.csv.gz");
    const hash = createHash("sha256");
    const response = await client
      .download(entry.url, { timeoutMs: DOWNLOAD_TIMEOUT_MS })
      .catch(refused);

    if (!response.body) {
      throw unavailable("e621 sent an empty tags export.");
    }

    try {
      await pipeline(
        Readable.fromWeb(response.body),
        async function* (chunks: AsyncIterable<Buffer>) {
          for await (const chunk of chunks) {
            hash.update(chunk);
            yield chunk;
          }
        },
        createWriteStream(file)
      );
    } catch (error) {
      throw unavailable("The e621 tags export could not be downloaded.", error);
    }

    if (hash.digest("hex") !== entry.checksum.toLowerCase()) {
      throw unavailable("The e621 tags export does not match its checksum.");
    }

    const lines = createInterface({
      input: createReadStream(file).pipe(createGunzip()),
      crlfDelay: Infinity,
    });
    let columns: { name: number; category: number; count: number } | null = null;
    let page: CatalogTag[] = [];

    try {
      for await (const line of lines) {
        if (line === "") {
          continue;
        }

        const row = fields(line);

        if (!columns) {
          columns = {
            name: row.indexOf("name"),
            category: row.indexOf("category"),
            count: row.indexOf("post_count"),
          };

          if (Object.values(columns).includes(-1)) {
            throw unavailable("The e621 tags export has unexpected columns.");
          }

          continue;
        }

        const name = row[columns.name];
        const code = Number(row[columns.category]);
        const postCount = Number(row[columns.count]);
        const category = Number.isInteger(code) ? e621ExportCategory(code) : null;

        // One odd row must not stop the whole refresh. Tags with no Posts are not stored, so they are not paged.
        if (!name || !category || !Number.isInteger(postCount) || postCount <= 0) {
          continue;
        }

        page.push({ name, category, postCount, sourceCategory: String(code) });

        if (page.length === PAGE) {
          yield page;
          page = [];
        }
      }
    } catch (error) {
      throw error instanceof SourceError ? error : unavailable("The e621 tags export could not be read.", error);
    }

    if (page.length > 0) {
      yield page;
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
