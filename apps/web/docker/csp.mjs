// Writes the Content-Security-Policy header for the built SPA. React Router's index.html carries inline scripts
// (the theme applied before first paint, the router context and the boot import), so each is allowed by its hash
// and `script-src` never needs 'unsafe-inline'. Usage: node csp.mjs <index.html> <out.conf>
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [indexPath, outPath] = process.argv.slice(2);
const html = readFileSync(indexPath, "utf8");
const hashes = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
  .map((match) => match[1])
  .filter((body) => body.trim() !== "")
  .map((body) => `'sha256-${createHash("sha256").update(body).digest("base64")}'`);

if (hashes.length === 0) {
  throw new Error(`${indexPath} has no inline script; the CSP generator is out of date`);
}

const policy = [
  "default-src 'none'",
  `script-src 'self' ${[...new Set(hashes)].join(" ")}`,
  // No 'unsafe-inline': the shell has no style attribute or <style>, and styles React sets through the CSSOM (grid
  // offsets, avatar colours, view-transition names) are not governed by CSP. scripts/csp-check.mjs proves it.
  "style-src 'self'",
  // Renditions come from /img on this origin; data: and blob: cover placeholders and downloads.
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join("; ");

writeFileSync(outPath, `add_header Content-Security-Policy "${policy}" always;\n`);
