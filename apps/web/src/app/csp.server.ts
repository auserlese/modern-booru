import { createHash, randomBytes } from "node:crypto";

import { themeBootstrapScript } from "~/shared/storage";

import { posthogConfig } from "./lib/posthog-config.server";

const sha256 = (source: string) =>
  `'sha256-${createHash("sha256").update(source).digest("base64")}'`;

// The one inline script the app writes itself is static, so it is allowed by hash. React Router's own inline
// scripts (the router state, the streamed chunks) change on every request and carry the nonce instead.
const THEME_SCRIPT_HASH = sha256(themeBootstrapScript);

export const createNonce = () => randomBytes(16).toString("base64");

/** The origins the PostHog browser SDK talks to and loads its scripts from, empty when it is not configured. */
function posthogSources(): { ingestion: string; assets: string } {
  if (!posthogConfig) {
    return { ingestion: "", assets: "" };
  }

  try {
    const assetsUrl = new URL(posthogConfig.host);
    assetsUrl.hostname = assetsUrl.hostname.replace(".i.", "-assets.i.");

    return { ingestion: new URL(posthogConfig.host).origin, assets: assetsUrl.origin };
  } catch {
    return { ingestion: "", assets: "" };
  }
}

/**
 * The Content-Security-Policy of one document response. `script-src` never needs 'unsafe-inline'. Inline style
 * attributes are allowed because the server renders the grid's tile offsets and avatar colours into the markup;
 * `<style>` elements and stylesheets still have to come from this origin.
 */
export function contentSecurityPolicy(nonce: string): string {
  const { ingestion: posthogIngestionSource, assets: posthogAssetsSource } = posthogSources();

  return [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}' ${THEME_SCRIPT_HASH}${posthogAssetsSource ? ` ${posthogAssetsSource}` : ""}`,
    "style-src 'self'",
    "style-src-attr 'unsafe-inline'",
    // Renditions come from /img on this origin; data: and blob: cover placeholders and downloads.
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self'",
    `connect-src 'self'${posthogIngestionSource ? ` ${posthogIngestionSource}` : ""}${posthogAssetsSource ? ` ${posthogAssetsSource}` : ""}`,
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join("; ");
}
