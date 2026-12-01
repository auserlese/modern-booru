import { m } from "~/shared/i18n";

/** The tab title: the page first, then the app, as in "Browse | Unibooru". Without a page it is the app's name alone. */
export function pageTitle(...parts: (string | null | undefined | false)[]): string {
  return [...parts.filter((part): part is string => Boolean(part)), m.app_name()].join(" | ");
}
