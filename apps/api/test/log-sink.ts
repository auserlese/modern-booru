import { Writable } from "node:stream";

import { z } from "zod";

const line = z.record(z.string(), z.unknown());

/** A log destination a test can read: one parsed object per line pino wrote. */
export class LogSink extends Writable {
  private readonly chunks: string[] = [];

  override _write(chunk: Buffer | string, _encoding: BufferEncoding, done: (error?: Error | null) => void) {
    this.chunks.push(String(chunk));
    done();
  }

  reset() {
    this.chunks.length = 0;
  }

  get text(): string {
    return this.chunks.join("");
  }

  get lines(): Record<string, unknown>[] {
    return this.text
      .split("\n")
      .filter(Boolean)
      .map((text) => line.parse(JSON.parse(text)));
  }
}
