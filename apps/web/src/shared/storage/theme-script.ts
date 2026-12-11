import { zPreferencesDto } from "@unibooru/api-client";

import { DEFAULT_GRID_STYLE, GRID_STYLE_KEY } from "./grid-style";
import { LOCAL_PREFERENCES_KEY } from "./local-preferences";

export const THEMES = zPreferencesDto.shape.theme.unwrap().unwrap().options;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = "dark";

export const themeClass = (theme: Theme) => `theme-${theme}`;

/**
 * Sets the root element's theme class from the stored Preferences. It is serialized into the inline script
 * below, so it must stay self-contained: plain syntax, no imports, nothing from the surrounding module.
 * Anything unexpected (nothing stored, junk, an unknown theme, blocked storage) leaves the default.
 */
export function applyStoredTheme(
  key: string,
  themes: readonly string[],
  fallback: string,
  read: (key: string) => string | null,
  root: { className: string }
): void {
  let theme = fallback;

  if (/(^| )theme-/.test(root.className)) {
    return;
  }

  try {
    const stored: unknown = JSON.parse(read(key) ?? "null");
    const value: unknown =
      stored &&
      typeof stored === "object" &&
      "preferences" in stored &&
      stored.preferences &&
      typeof stored.preferences === "object" &&
      "theme" in stored.preferences
        ? stored.preferences.theme
        : undefined;

    if (typeof value === "string" && themes.indexOf(value) > -1) {
      theme = value;
    }
  } catch {
    theme = fallback;
  }

  root.className = `theme-${theme}`;
}

/**
 * The grid style kept in this browser, or the default when it has none, goes on the root as `data-grid`, so the
 * server's grid (uniform) can step aside for a masonry one before it paints. Stays plain syntax: it is inlined
 * into the script below.
 */
const gridBootstrap = `try{if((JSON.parse(localStorage.getItem(${JSON.stringify(GRID_STYLE_KEY)})||"null")||${JSON.stringify(DEFAULT_GRID_STYLE)})==="masonry")document.documentElement.setAttribute("data-grid","masonry")}catch(e){}`;

/**
 * The page's Content-Security-Policy forbids `eval`. Zod probes for it with `new Function` when it builds its first
 * object schema, and the browser logs that probe as a violation even though zod catches it. `jitless` skips the
 * probe, but zod reads it from this shared object while its own module is being evaluated, before any module of the
 * app could set it, so the page sets it first. Plain syntax: it is inlined.
 */
const zodBootstrap = `(globalThis.__zod_globalConfig=globalThis.__zod_globalConfig||{}).jitless=true`;

/** Font stylesheets wait for the page's load event, so the first screen's bytes go to what is on it. */
const deferredStylesheets = `addEventListener("load",function(){var m=document.querySelectorAll('meta[name="deferred-stylesheet"]');for(var i=0;i<m.length;i++){var l=document.createElement("link");l.rel="stylesheet";l.href=m[i].content;document.head.appendChild(l)}})`;

/**
 * Runs inline in <head>, before the body paints, so a stored theme is on the root element for the first
 * frame. It reads the same key `localPreferencesStore` writes.
 */
export const themeBootstrapScript = `(${applyStoredTheme.toString()})(${JSON.stringify(LOCAL_PREFERENCES_KEY)},${JSON.stringify(THEMES)},${JSON.stringify(DEFAULT_THEME)},function(k){return localStorage.getItem(k)},document.documentElement);${gridBootstrap};${zodBootstrap};${deferredStylesheets}`;

/** Puts a theme on the root element, replacing whichever `theme-*` class was there. */
export function applyTheme(
  theme: Theme,
  root: { className: string } = document.documentElement
): void {
  root.className = themeClass(theme);
}
