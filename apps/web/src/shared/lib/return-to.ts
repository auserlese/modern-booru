/** The query param that carries the page a visitor left to reach an auth step, so "back" can return to it. */
const PARAM = "from";

/** A path is safe to return to when it stays on this origin and is not itself an auth step. */
function isReturnable(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && !/^\/(login|register|auth)(\/|\?|#|$)/.test(path);
}

/** `to` with the current location attached as the page to come back to. Auth pages attach nothing. */
export function withReturnTo(to: string, from: { pathname: string; search: string }): string {
  const path = `${from.pathname}${from.search}`;

  return isReturnable(path) ? `${to}?${PARAM}=${path}` : to;
}

/** The page to go back to from an auth step, or `/` when none was carried or it is not a safe in-app path. */
export function readReturnTo(search: string): string {
  const path = new URLSearchParams(search).get(PARAM);

  return path !== null && isReturnable(path) ? path : "/";
}

/** The `?from=` suffix to keep on links between auth steps, empty when there is none. */
export function keepReturnTo(search: string): string {
  const path = readReturnTo(search);

  return path === "/" ? "" : `?${PARAM}=${path}`;
}
