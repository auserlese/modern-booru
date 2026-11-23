import { describe, expect, it } from "vitest";

import { noteText, toPercentNotes, upstreamNotesOf } from "./notes";

const note = (overrides: Partial<Parameters<typeof toPercentNotes>[0][number]> = {}) => ({
  id: "1",
  x: 100,
  y: 50,
  width: 200,
  height: 100,
  body: "Hello",
  version: 1,
  updatedAt: null,
  ...overrides,
});

describe("toPercentNotes", () => {
  it("converts pixels of the original image to percent of its width and height", () => {
    const [converted] = toPercentNotes([note()], { width: 1000, height: 500 });

    expect(converted).toMatchObject({ x: 10, y: 10, width: 20, height: 20, body: "Hello", version: 1 });
  });

  it("cuts a box that sticks out of the image at the edge", () => {
    const [converted] = toPercentNotes([note({ x: 900, y: 450, width: 300, height: 300 })], { width: 1000, height: 500 });

    expect(converted).toMatchObject({ x: 90, y: 90, width: 10, height: 10 });
  });

  it("drops notes without text or area, and every note of an image with no size", () => {
    expect(toPercentNotes([note({ body: "<br>" }), note({ width: 0 })], { width: 10, height: 10 })).toEqual([]);
    expect(toPercentNotes([note()], { width: 0, height: 10 })).toEqual([]);
  });

  it("uses a note's own time as ISO, whichever way the Source spells it", () => {
    const [converted] = toPercentNotes([note({ updatedAt: "2026-01-02T00:00:00Z" })], { width: 1000, height: 500 });

    expect(converted?.updatedAt).toBe("2026-01-02T00:00:00.000Z");
  });
});

describe("noteText", () => {
  it("keeps words and line breaks only", () => {
    expect(noteText("First <b>note</b><br>second&nbsp;line [b]x[/b]")).toBe("First note\nsecond line x");
  });

  it.each([
    ["<script>alert(1)</script>safe", "safe"],
    ["<img src=x onerror=alert(1)>ok", "ok"],
    ["<<b>script>alert(1)<</b>/script>", ""],
    ["&lt;script&gt;alert(1)&lt;/script&gt;after", "after"],
    ["&lt;img src=x onerror=alert(1)&gt;after", "after"],
    ["<svg onload=alert(1)><circle/></svg>text", "text"],
    ["<a href=\"javascript:alert(1)\">link</a>", "link"],
    ["<iframe src=//evil></iframe>x", "x"],
    ["<style>body{display:none}</style>y", "y"],
  ])("never lets markup through: %s", (input, expected) => {
    const out = noteText(input);

    expect(out).toBe(expected);
    expect(out).not.toMatch(/<[a-z!/]/i);
  });

  it("limits the length and strips control characters", () => {
    expect(noteText(`a\u0000b${"x".repeat(5000)}`)).toHaveLength(2000);
    expect(noteText("a\u0000b")).toBe("ab");
  });
});

describe("upstreamNotesOf", () => {
  it("drops inactive and malformed rows and reads times in any spelling", () => {
    const rows = upstreamNotesOf([
      { id: 1, x: 1, y: 2, width: 3, height: 4, body: "a", version: 2, is_active: true, updated_at: 1_700_000_000 },
      { id: 2, x: 1, y: 2, width: 3, height: 4, body: "gone", is_active: false },
      { nope: true },
    ]);

    expect(rows).toEqual([{ id: "1", x: 1, y: 2, width: 3, height: 4, body: "a", version: 2, updatedAt: "2023-11-14T22:13:20.000Z" }]);
    expect(upstreamNotesOf({ notes: [] })).toEqual([]);
  });
});
