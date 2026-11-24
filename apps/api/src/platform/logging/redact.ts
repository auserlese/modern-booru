const MASK = "[redacted]";

/** Secrets as they show up in text: query parameters, headers, cookies and JSON fields. Order matters little; each rule is independent. */
const RULES: [pattern: RegExp, replacement: string][] = [
  // What a failed SQL statement was run with (an email, a token, a password hash).
  [/\bparams:[^\n]*/gi, `params: ${MASK}`],
  [/(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s@/]+@/gi, `$1${MASK}@`],
  [/\b(api_?key|login|password_?hash|password|passwd|secret|token)=[^&\s"')]*/gi, `$1=${MASK}`],
  [/\b(Basic|Bearer)\s+[A-Za-z0-9+/=._~-]{6,}/g, `$1 ${MASK}`],
  [/((?:set-)?cookie["']?\s*[:=]\s*["']?)[^\n]*/gi, `$1${MASK}`],
  [/\bnocturne_cred=[^;\s"']*/g, `nocturne_cred=${MASK}`],
  [
    /("(?:key|api_?key|login|password_?hash|password|secret|token)"\s*:\s*)"(?:[^"\\]|\\.)*"/gi,
    `$1"${MASK}"`,
  ],
];

/** Masks anything that looks like an API key, a password, an Authorization value or our Credential cookie. */
export function redact(text: string): string {
  return RULES.reduce((current, [pattern, replacement]) => current.replace(pattern, replacement), text);
}

const SECRET_FIELDS = ["authorization", "cookie", "set-cookie", "nocturne_cred", "password", "passwordHash", "api_key", "apiKey", "secret", "token", "login"];

/** Object paths pino blanks out before it serializes: a secret field at the top of a log object or one or two levels down (`headers.cookie`, `req.headers.authorization`). */
export const REDACT_PATHS = SECRET_FIELDS.flatMap((field) => [`["${field}"]`, `*["${field}"]`, `*.*["${field}"]`]);
