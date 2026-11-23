import { describe, expect, it } from "vitest";

import { resolveRange } from "./range";

const SIZE = 1000;

describe("resolveRange", () => {
  it("serves the whole file without a Range header", () => {
    expect(resolveRange(undefined, SIZE)).toEqual({ kind: "full" });
  });

  it("resolves start-end, inclusive", () => {
    expect(resolveRange("bytes=0-99", SIZE)).toEqual({ kind: "partial", start: 0, end: 99 });
  });

  it("resolves an open end to the last byte", () => {
    expect(resolveRange("bytes=500-", SIZE)).toEqual({ kind: "partial", start: 500, end: 999 });
  });

  it("clamps an end past the file", () => {
    expect(resolveRange("bytes=900-5000", SIZE)).toEqual({ kind: "partial", start: 900, end: 999 });
  });

  it("resolves a suffix to the last N bytes, and all of it when N exceeds the file", () => {
    expect(resolveRange("bytes=-100", SIZE)).toEqual({ kind: "partial", start: 900, end: 999 });
    expect(resolveRange("bytes=-5000", SIZE)).toEqual({ kind: "partial", start: 0, end: 999 });
  });

  it("serves the last byte on a range that starts there", () => {
    expect(resolveRange("bytes=999-999", SIZE)).toEqual({ kind: "partial", start: 999, end: 999 });
  });

  it.each([
    ["starts at the end of the file", "bytes=1000-"],
    ["starts past the end", "bytes=2000-3000"],
    ["ends before it starts", "bytes=50-10"],
    ["is an empty suffix", "bytes=-0"],
    ["has neither end", "bytes=-"],
    ["is not numeric", "bytes=a-b"],
    ["has no dash", "bytes=5"],
    ["is negative", "bytes=-5-10"],
  ])("is unsatisfiable when it %s", (_name, header) => {
    expect(resolveRange(header, SIZE)).toEqual({ kind: "unsatisfiable" });
  });

  it("ignores a range in another unit and serves the whole file", () => {
    expect(resolveRange("items=0-5", SIZE)).toEqual({ kind: "full" });
  });

  it("ignores several ranges and serves the whole file, which RFC 9110 allows", () => {
    expect(resolveRange("bytes=0-1,5-6", SIZE)).toEqual({ kind: "full" });
  });

  it("tolerates spaces and an upper-case unit", () => {
    expect(resolveRange("Bytes= 10 - 19", SIZE)).toEqual({ kind: "partial", start: 10, end: 19 });
  });
});
