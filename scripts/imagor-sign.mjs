// Usage: node --env-file=.env scripts/imagor-sign.mjs "fit-in/200x200/<image url>"
// Prints the signed path (`<hash>/<path>`) to append to the imagor base URL.
import { createHmac } from "node:crypto";
import { pathToFileURL } from "node:url";

// Matches imagor with IMAGOR_SIGNER_TYPE=sha256 and no truncation: HMAC-SHA256 over the path, url-safe base64 WITH padding (`=`), which imagor rejects without.
export function signImagorPath(path, secret) {
  const hash = createHmac("sha256", secret).update(path).digest("base64").replaceAll("+", "-").replaceAll("/", "_");
  return `${hash}/${path}`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const secret = process.env.IMAGOR_SECRET;
  const path = process.argv[2];
  if (!secret || !path) {
    console.error('usage: node --env-file=.env scripts/imagor-sign.mjs "<imagor path>"');
    process.exit(1);
  }
  console.log(signImagorPath(path.replace(/^\//, ""), secret));
}
