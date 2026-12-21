import { afterEach, describe, expect, it } from "vitest";

import { installTranslateGuard } from "~/shared/lib/translate-guard";

let uninstall: (() => void) | undefined;

// The guard patches the real Node.prototype; put it back so no other test runs with it.
afterEach(() => {
  uninstall?.();
  uninstall = undefined;
});

/** What Google Translate does to a text node: swap it for <font><font>text</font></font>. */
function translate(text: Text) {
  const outer = document.createElement("font");
  const inner = document.createElement("font");
  inner.textContent = text.nodeValue;
  outer.append(inner);
  text.parentNode?.replaceChild(outer, text);
}

describe("installTranslateGuard", () => {
  it("the browser throws on a text node translation swapped, until the guard is installed", () => {
    const parent = document.createElement("p");
    const text = document.createTextNode("+");
    parent.append(text);
    translate(text);

    expect(() => parent.removeChild(text)).toThrow(/not a child of this node/);
    expect(() => parent.insertBefore(document.createElement("b"), text)).toThrow(
      /not a child of this node/
    );

    uninstall = installTranslateGuard();

    expect(() => parent.removeChild(text)).not.toThrow();
    const inserted = document.createElement("b");
    parent.insertBefore(inserted, text);
    expect(parent.lastChild).toBe(inserted);
  });

  it("leaves a normal remove and insert as the browser does them", () => {
    uninstall = installTranslateGuard();
    const parent = document.createElement("div");
    const a = document.createElement("a");
    const b = document.createElement("b");
    parent.append(a);
    parent.insertBefore(b, a);
    expect([...parent.children]).toEqual([b, a]);
    expect(parent.removeChild(b)).toBe(b);
    expect([...parent.children]).toEqual([a]);
  });
});
