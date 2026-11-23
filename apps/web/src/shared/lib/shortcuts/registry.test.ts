import { describe, expect, it } from "vitest";

import { matches, shortcutFor, shortcuts } from "./registry";

const key = (name: string, extra: Partial<KeyboardEvent> = {}) => ({
  key: name,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...extra,
});

describe("shortcuts table", () => {
  it("has one entry per id and no key claimed twice in one scope", () => {
    expect(new Set(shortcuts.map((shortcut) => shortcut.id)).size).toBe(shortcuts.length);

    const seen = new Set<string>();

    for (const shortcut of shortcuts) {
      for (const combo of shortcut.combos) {
        const id = `${shortcut.scope}:${combo.mod ? "mod+" : ""}${combo.key.toLowerCase()}`;

        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
    }
  });

  it("describes and displays every combo", () => {
    for (const shortcut of shortcuts) {
      expect(shortcut.display).toHaveLength(shortcut.combos.length);
      expect(shortcut.description()).not.toBe("");
    }
  });
});

describe("matches", () => {
  it("compares letters without case", () => {
    expect(matches(key("N"), { key: "n" })).toBe(true);
  });

  it("needs Ctrl or Cmd exactly when the combo says so", () => {
    expect(matches(key("\\", { ctrlKey: true }), { key: "\\", mod: true })).toBe(true);
    expect(matches(key("\\", { metaKey: true }), { key: "\\", mod: true })).toBe(true);
    expect(matches(key("\\"), { key: "\\", mod: true })).toBe(false);
    expect(matches(key("n", { ctrlKey: true }), { key: "n" })).toBe(false);
  });

  it("ignores Alt chords", () => {
    expect(matches(key("n", { altKey: true }), { key: "n" })).toBe(false);
  });
});

describe("shortcutFor", () => {
  it("answers only among the ids asked for", () => {
    expect(shortcutFor(key("n"), ["notes", "favorite"])).toBe("notes");
    expect(shortcutFor(key("n"), ["favorite"])).toBeNull();
    expect(shortcutFor(key("?"), ["help"])).toBe("help");
  });
});
