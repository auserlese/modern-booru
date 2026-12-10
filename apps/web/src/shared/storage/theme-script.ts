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

/**
 * Starts what `entry.server` held back: the app's module script and its preloads, and the monospace font's
 * stylesheet (named by a `deferred-stylesheet` meta tag). The page is readable and its links work without them, so
 * once the page has loaded only the downloads begin; the app's code runs at the visitor's first touch, scroll, key
 * press or pointer movement, or after ten seconds, whichever comes first. It looks again until the module script
 * has arrived, since a streamed page may still be coming in. Plain syntax: it is inlined.
 */
const hydrationBootstrap = `(function(){var prepared=false,started=false,events=["pointerdown","pointermove","touchstart","keydown","wheel","scroll","focusin"];function prepare(){if(prepared)return;prepared=true;var f=document.querySelectorAll('meta[name="deferred-stylesheet"]');for(var j=0;j<f.length;j++){var k=document.createElement("link");k.setAttribute("rel","stylesheet");k.href=f[j].content;document.head.appendChild(k)}var l=document.querySelectorAll('link[rel="x-defer-modulepreload"]');for(var i=0;i<l.length;i++)l[i].setAttribute("rel","modulepreload")}function start(){if(started)return;var s=document.querySelector('script[type="text/x-defer-module"]');if(!s){if(document.readyState!=="complete")setTimeout(start,200);return}started=true;for(var i=0;i<events.length;i++)removeEventListener(events[i],start,true);prepare();var n=document.createElement("script");n.type="module";n.async=true;n.nonce=s.nonce;n.textContent=s.textContent;s.parentNode.replaceChild(n,s)}for(var i=0;i<events.length;i++)addEventListener(events[i],start,{capture:true,passive:true});function loaded(){setTimeout(prepare);setTimeout(start,10000)}if(document.readyState==="complete")loaded();else addEventListener("load",loaded)})()`;

/**
 * Runs inline in <head>, before the body paints, so a stored theme is on the root element for the first
 * frame. It reads the same key `localPreferencesStore` writes.
 */
export const themeBootstrapScript = `(${applyStoredTheme.toString()})(${JSON.stringify(LOCAL_PREFERENCES_KEY)},${JSON.stringify(THEMES)},${JSON.stringify(DEFAULT_THEME)},function(k){return localStorage.getItem(k)},document.documentElement);${gridBootstrap};${zodBootstrap};${hydrationBootstrap}`;

/** Puts a theme on the root element, replacing whichever `theme-*` class was there. */
export function applyTheme(
  theme: Theme,
  root: { className: string } = document.documentElement
): void {
  root.className = themeClass(theme);
}
