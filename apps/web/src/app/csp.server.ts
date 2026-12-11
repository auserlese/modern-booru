import { createHash, randomBytes } from "node:crypto";

import { sourceMedia } from "@unibooru/schemas";

// Sonner writes its stylesheet into a <style> element the first time it loads. That element has no nonce, so the
// policy allows it by the hash of its text, read out of the package at build time so an upgrade keeps matching.
import sonnerSource from "../../node_modules/sonner/dist/index.mjs?raw";

const sha256 = (source: string) =>
  `'sha256-${createHash("sha256").update(source).digest("base64")}'`;

function sonnerStyleHash(): string | null {
  const literal = /__insertCSS\("((?:[^"\\]|\\.)*)"\)/.exec(sonnerSource)?.[1];

  if (literal === undefined) {
    return null;
  }

  const css: unknown = JSON.parse(`"${literal}"`);

  return typeof css === "string" ? sha256(css) : null;
}

const SONNER_STYLE_HASH = sonnerStyleHash();
// Sonner appends its <style> element empty and fills it afterwards; the browser checks the empty element first.
const EMPTY_STYLE_HASH = sha256("");

/** The media hosts of every Source whose CDN serves browsers: images and video load straight from them. A relayed Source loads from 'self'. */
const MEDIA_HOSTS = [
  ...[...new Set(Object.values(sourceMedia).flatMap((media) => (media.relay ? [] : media.hosts)))].map((host) => `https://${host}`),
  // The smoke test's fake CDN, plain http; the API refuses this variable in production unless a fake upstream is allowed.
  ...(process.env.MEDIA_EXTRA_HOSTS ?? "").split(",").map((host) => host.trim()).filter(Boolean).map((host) => `http://${host}`),
].join(" ");

export const createNonce = () => randomBytes(16).toString("base64");

/**
 * The Content-Security-Policy of one document response, the nonce-based strict policy from
 * https://web.dev/articles/strict-csp. Every inline script carries the nonce, and 'strict-dynamic' lets those
 * scripts load the ones they need (the app's modules, PostHog's SDK) without an allowlist. `https:` and
 * 'unsafe-inline' are only the fallback for browsers that predate 'strict-dynamic'; the others ignore them.
 * Inline style attributes are allowed because the server renders the grid's tile offsets and avatar colours into
 * the markup; `<style>` elements and stylesheets still have to come from this origin.
 */
export function contentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline' https:`,
    `style-src 'self' ${EMPTY_STYLE_HASH}${SONNER_STYLE_HASH ? ` ${SONNER_STYLE_HASH}` : ""}`,
    "style-src-attr 'unsafe-inline'",
    // Renditions are the Sources' own files, loaded from their CDNs; 'self' serves storyboard sprites (/img).
    `img-src 'self' data: blob: ${MEDIA_HOSTS}`,
    `media-src 'self' blob: ${MEDIA_HOSTS}`,
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join("; ");
}
