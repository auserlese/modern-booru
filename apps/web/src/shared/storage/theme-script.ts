import { zPreferencesDto } from "@nocturne/api-client";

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
 * Runs inline in <head>, before the body paints, so a stored theme is on the root element for the first
 * frame. It reads the same key `localPreferencesStore` writes.
 */
export const themeBootstrapScript = `(${applyStoredTheme.toString()})(${JSON.stringify(LOCAL_PREFERENCES_KEY)},${JSON.stringify(THEMES)},${JSON.stringify(DEFAULT_THEME)},function(k){return localStorage.getItem(k)},document.documentElement)`;

/** Puts a theme on the root element, replacing whichever `theme-*` class was there. */
export function applyTheme(
  theme: Theme,
  root: { className: string } = document.documentElement
): void {
  root.className = themeClass(theme);
}
