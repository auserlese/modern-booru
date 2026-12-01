import type { SourceId } from "~/shared/api";

import { isSourceId } from "./routes";

const NAME = "unibooru_source";
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/** Mirrors the remembered Source into a cookie, because the server decides where `/` goes before any script runs. */
export function rememberSourceCookie(source: SourceId): void {
  // oxlint-disable-next-line unicorn/no-document-cookie -- the one cookie the app sets itself; the server reads it
  document.cookie = `${NAME}=${source}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
}

/** The Source the visitor last browsed, from the request's cookie header. */
export function readSourceCookie(cookieHeader: string | null): SourceId | null {
  const match = cookieHeader?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${NAME}=`));
  const value = match?.slice(NAME.length + 1);

  return isSourceId(value) ? value : null;
}
