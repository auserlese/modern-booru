import { getLocale } from "~/shared/i18n";

export function formatCount(value: number): string {
  return new Intl.NumberFormat(getLocale()).format(value);
}

export function formatCompact(value: number): string {
  return new Intl.NumberFormat(getLocale(), {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatMonth(iso: string): string {
  return new Intl.DateTimeFormat(getLocale(), { month: "long", year: "numeric" }).format(new Date(iso));
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(iso)
  );
}

/** Tags keep underscores on the wire; people read spaces. */
export function tagLabel(name: string): string {
  return name.replaceAll("_", " ");
}

/** A clip length as people read it on a player: `0:07`, `3:25`, `1:02:09`. Fractions round down. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");

  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

const AGO_UNITS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 86_400],
  ["month", 30 * 86_400],
  ["week", 7 * 86_400],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

/** How long ago, as people say it: "3 days ago", "yesterday". Under a minute it is "now". */
export function formatAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  const [unit, span] = AGO_UNITS.find(([, length]) => Math.abs(seconds) >= length) ?? ["second", 1];
  const formatter = new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" });

  return Math.abs(seconds) < 60
    ? formatter.format(0, "second")
    : formatter.format(Math.round(seconds / span), unit);
}
