import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

import { LOCAL_PREFERENCES_KEY } from "./local-preferences";
import {
  applyStoredTheme,
  applyTheme,
  DEFAULT_THEME,
  THEMES,
  themeBootstrapScript,
} from "./theme-script";

function classAfter(read: (key: string) => string | null): string {
  const root = { className: "" };

  applyStoredTheme(LOCAL_PREFERENCES_KEY, THEMES, DEFAULT_THEME, read, root);

  return root.className;
}

const storing = (value: unknown) => () => JSON.stringify(value);

describe("applyStoredTheme", () => {
  it("applies the stored theme", () => {
    expect(classAfter(storing({ owner: "anonymous", preferences: { theme: "mocha" } }))).toBe(
      "theme-mocha"
    );
  });

  it("leaves a theme the server already put on the root element", () => {
    const root = { className: "theme-mocha" };

    applyStoredTheme(LOCAL_PREFERENCES_KEY, THEMES, DEFAULT_THEME, storing({ preferences: { theme: "light" } }), root);

    expect(root.className).toBe("theme-mocha");
  });

  it("falls back to dark for nothing, junk or an unknown theme", () => {
    expect(classAfter(() => null)).toBe("theme-dark");
    expect(classAfter(() => "{junk")).toBe("theme-dark");
    expect(classAfter(storing({ preferences: { theme: "neon" } }))).toBe("theme-dark");
    expect(classAfter(storing({ preferences: null }))).toBe("theme-dark");
  });

  it("falls back to dark when storage throws", () => {
    expect(
      classAfter(() => {
        throw new Error("blocked");
      })
    ).toBe("theme-dark");
  });
});

describe("themeBootstrapScript", () => {
  it("is one self-invoking call that carries the key, the themes and the function", () => {
    expect(themeBootstrapScript).toContain(JSON.stringify(LOCAL_PREFERENCES_KEY));
    expect(themeBootstrapScript).toContain('"mocha"');
    expect(themeBootstrapScript).toMatch(/^\(function/);
    expect(themeBootstrapScript).not.toMatch(/\bimport\b|\bexport\b/);
  });
});

describe("applyTheme", () => {
  it("replaces the previous theme class", () => {
    const root = { className: "theme-dark" };

    applyTheme("light", root);

    expect(root.className).toBe("theme-light");
  });
});

/** What the pre-paint script puts on the root as `data-grid` for a stored grid style. */
function gridAfter(stored: string | null): string | null {
  const grid = themeBootstrapScript.split(";").find((part) => part.includes("data-grid")) ?? "";
  const attributes: Record<string, string> = {};

  runInNewContext(grid, {
    localStorage: { getItem: () => stored },
    document: { documentElement: { setAttribute: (name: string, value: string) => (attributes[name] = value) } },
  });

  return attributes["data-grid"] ?? null;
}

describe("the grid bootstrap", () => {
  it("marks masonry before paint by default, and for a browser that chose it", () => {
    expect(gridAfter(null)).toBe("masonry");
    expect(gridAfter(JSON.stringify("masonry"))).toBe("masonry");
  });

  it("leaves the server's uniform grid for a browser that chose it", () => {
    expect(gridAfter(JSON.stringify("uniform"))).toBeNull();
  });
});
