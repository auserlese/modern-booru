const MASK = "[redacted]";

/** Secrets as they show up in text: query parameters, headers, cookies and JSON fields. Order matters little; each rule is independent. */
const RULES: [pattern: RegExp, replacement: string][] = [
  [/\b(api_?key|password_?hash|password|passwd|secret|token)=[^&\s"')]*/gi, `$1=${MASK}`],
  [/\b(Basic|Bearer)\s+[A-Za-z0-9+/=._~-]{6,}/g, `$1 ${MASK}`],
  [/((?:set-)?cookie["']?\s*[:=]\s*["']?)[^\n]*/gi, `$1${MASK}`],
  [/\bnocturne_cred=[^;\s"']*/g, `nocturne_cred=${MASK}`],
  [
    /("(?:key|api_?key|password_?hash|password|secret|token)"\s*:\s*)"(?:[^"\\]|\\.)*"/gi,
    `$1"${MASK}"`,
  ],
];

/** Masks anything that looks like an API key, a password, an Authorization value or our Credential cookie. */
export function redact(text: string): string {
  return RULES.reduce((current, [pattern, replacement]) => current.replace(pattern, replacement), text);
}
